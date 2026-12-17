import { z } from "zod";
import {
  defineCarrier,
  InvalidConfigError,
  postcodeSchema,
  trackEach,
  type FetchResult,
  type ProviderContext,
} from "../../provider/api.js";
import { CARRIER_ID, TRACKING_HOST } from "./shared.js";
import { isPlausible, lookUp, trackingSnapshot } from "./tracking.js";

/** Paack only answers for a code together with its delivery postcode. */
const configSchema = z.looseObject({
  /** Postcode used for every code that has no entry in `postalCodes`. */
  postalCode: postcodeSchema({ pattern: /^[\s\S]+$/ })
    .optional()
    .meta({ title: "Postcode" }),
  /** Postcode per tracking code. */
  postalCodes: z
    .record(z.string(), z.string().trim().min(1))
    .optional()
    .meta({ title: "Postcode per tracking number" }),
});
type Config = z.infer<typeof configSchema>;

const secretSchema = z.null();
type Secret = z.infer<typeof secretSchema>;

/** Codes are checked against their postcode before; every one left is sent as given. */
const EVERY_CODE = /^/u;

async function track(
  context: ProviderContext<Config, Secret>,
  barcodes: readonly string[],
): Promise<FetchResult> {
  const report = (code: string): void => {
    context.reportUnknown("status_code", code);
  };
  // Per code, else the connection's, else Home's (Settings) for parcels delivered home.
  const postcodeOf = (barcode: string): string | undefined =>
    context.config.postalCodes?.[barcode] ?? context.config.postalCode ?? context.home?.postcode;
  const askable = barcodes.filter((barcode) => {
    const postalCode = postcodeOf(barcode);
    return postalCode !== undefined && isPlausible(barcode, postalCode);
  });
  if (barcodes.length > 0 && askable.length === 0) {
    // Nothing could be asked: a settings problem the connection shows, not "not found" for all.
    throw new InvalidConfigError(
      "Paack needs the delivery postcode: set one for the source, or per tracking code.",
    );
  }
  // One code at a time through the kit (AU-3-1): a code whose own answer fails is skipped and
  // keeps its lookup state; an error about the connection, or several failures in a row, stops.
  const result = await trackEach(askable, EVERY_CODE, async (barcode) => {
    const postalCode = postcodeOf(barcode) ?? "";
    const raw = await lookUp(context.http, barcode, postalCode);
    return raw === null ? null : trackingSnapshot(raw, barcode, postalCode, report);
  });
  // Codes without a usable postcode were not asked, so they never read "not found".
  return { snapshots: result.snapshots, complete: true, asked: result.asked ?? askable };
}

export const paack = defineCarrier<Config, Secret>({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 6_000, burst: 1 },
      "*": { intervalMs: 10_000, burst: 1 },
    },
  },
  track,
});
