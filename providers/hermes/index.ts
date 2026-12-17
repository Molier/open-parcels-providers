import { z } from "zod";
import {
  defineCarrier,
  NetworkError,
  type ProviderHttp,
  SignInRejectedError,
  TransientError,
  type ParcelSnapshot,
  type ProviderContext,
  type ProviderLogger,
  trackEach,
} from "../../provider/api.js";
import { accountSnapshot } from "./account-parcels.js";
import { HermesAccount, readInbox } from "./account.js";
import { HERMES_EMAIL_RULES } from "./email-rules.js";
import { ACCOUNT_HOST, CARRIER_ID, TRACKING_HOST } from "./shared.js";
import {
  BARCODE_PATTERN,
  isPlausibleBarcode,
  lookUp,
  readForecast,
  trackingSnapshot,
} from "./tracking.js";
import { checkTrackingNumber } from "./check-digits.js";

/** Public lookups run at most this many at a time while an account run adds forecasts. */
const FORECAST_CONCURRENCY = 2;
/** At most this many forecast lookups per account run, newest parcels first in Hermes' order. */
const FORECAST_LIMIT = 20;

const configSchema = z.looseObject({
  /** Look account parcels up on the public tracking too, for the delivery window. Default on. */
  publicForecast: z.boolean().optional().meta({ title: "Delivery window from public tracking" }),
});
type Config = z.infer<typeof configSchema>;

/**
 * Tracking connections need nothing; account connections store the username and password, encrypted. An
 * account imported with only a token pair has no password: it runs on the tokens in its session
 * store until Hermes refuses them, then needs a sign-in.
 */
const secretSchema = z
  .object({
    username: z.string().min(1).meta({ title: "Username" }),
    password: z.string().min(1).optional().meta({ title: "Password" }),
  })
  .nullable();
type Secret = z.infer<typeof secretSchema>;

/**
 * The account never returns a delivery window; the public tracking does. Lookups run with a
 * small concurrency cap; a failed one leaves its parcel as it was, and an error that concerns the
 * whole host (see the worker) stops the rest. A forecast never fails the account run.
 */
async function addForecasts(
  http: ProviderHttp,
  logger: ProviderLogger,
  snapshots: ParcelSnapshot[],
): Promise<ParcelSnapshot[]> {
  const result = [...snapshots];
  const todo = result
    .map((parcel, index) => ({ parcel, index }))
    .filter(({ parcel }) => !parcel.delivered && isPlausibleBarcode(parcel.trackingNumber))
    .slice(0, FORECAST_LIMIT);
  let stopped = false;
  const worker = async (): Promise<void> => {
    for (let next = todo.shift(); next !== undefined && !stopped; next = todo.shift()) {
      try {
        const raw = await lookUp(http, next.parcel.trackingNumber);
        if (raw !== null) {
          result[next.index] = { ...next.parcel, ...readForecast(raw) };
        }
      } catch (error) {
        // Only one parcel's own odd answer lets the others go on; a rate limit, a captcha, a
        // block, a refusal or no answer at all stops every lookup still to go (AU-3-5).
        stopped ||= !(error instanceof TransientError) || error instanceof NetworkError;
        logger.debug(
          { error: error instanceof Error ? error.name : "unknown" },
          "Hermes forecast lookup failed.",
        );
      }
    }
  };
  await Promise.all(Array.from({ length: FORECAST_CONCURRENCY }, worker));
  return result;
}

async function fetchAccount(context: ProviderContext<Config, Secret>) {
  if (context.secret === null) {
    throw new SignInRejectedError("The Hermes account needs a username and password.");
  }
  const client = new HermesAccount(context.http, context.logger);
  const raws = await readInbox(client, context.session, context.secret);
  const report = (code: string): void => {
    context.reportUnknown("status_code", code);
  };
  const snapshots = raws
    .map((raw) => accountSnapshot(raw, report))
    .filter((parcel) => parcel !== null);
  const withForecast =
    context.config.publicForecast === false
      ? snapshots
      : await addForecasts(context.http, context.logger, snapshots);
  return { snapshots: withForecast, complete: true };
}

function track(context: ProviderContext<Config, Secret>, barcodes: readonly string[]) {
  const report = (code: string): void => {
    context.reportUnknown("status_code", code);
  };
  // One at a time: the host limiter paces them, and an error stops the run before more go out.
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}

export const hermes = defineCarrier<Config, Secret>({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  emailRules: HERMES_EMAIL_RULES,
  signIn: [
    { type: "credentials", kinds: ["account"] },
    // Public tracking needs no sign-in.
    { type: "none", kinds: ["tracking"] },
  ],
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 4_000, burst: 2 },
      [ACCOUNT_HOST]: { intervalMs: 10_000, burst: 2 },
      "*": { intervalMs: 10_000, burst: 1 },
    },
  },
  fetchAccount,
  track,
});
