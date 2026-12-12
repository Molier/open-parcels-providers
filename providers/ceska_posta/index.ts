import { z } from "zod";
import {
  carrierPattern,
  asArray,
  asObject,
  dayWindow,
  defineCarrier,
  isObject,
  joinParts,
  num,
  RateLimitedError,
  requestJson,
  ruleStatus,
  snapshot,
  text,
  UnexpectedResponseError,
  unknownReporter,
  weightKg,
  type Json,
  type ParcelSnapshot,
  type ProviderContext,
  type ProviderHttp,
  type ProviderLogger,
  rulesTrackingUrl,
  trackBatches,
} from "../../provider/api.js";
import {
  buildHistory,
  deriveStatus,
  lastStatusText,
  normalizeEvents,
  ZONE,
  type CpEvent,
} from "./events.js";
import { checkTrackingNumber } from "./check-digits.js";

const CARRIER_ID = "ceska_posta";
const HISTORY_HOST = "b2c.cpost.cz";
const PACKAGE_HOST = "www.balikovna.cz";
const PLAUSIBLE = carrierPattern("ceska_posta");
/** Codes per history request, as the endpoint expects. */
const BATCH_SIZE = 10;
const NOT_FOUND = new Set(["-3", "-4"]);

const sameCode = (a: string, b: string): boolean =>
  a.replace(/\s+/g, "").toUpperCase() === b.replace(/\s+/g, "").toUpperCase();

/**
 * One history request for up to ten codes. Each answer is matched to its code by the `id` it
 * carries, never by position, so a reordered or shortened list cannot hand one parcel another's
 * history. An answer without an id is only taken for a single-code request, where it cannot be
 * anyone else's; in a batch it stops the run.
 */
async function readHistory(
  http: ProviderHttp,
  codes: readonly string[],
): Promise<Map<string, Json>> {
  const url = new URL(`https://${HISTORY_HOST}/services/ParcelHistory/getDataAsJson`);
  url.searchParams.set("idParcel", codes.join(";"));
  url.searchParams.set("language", "en");
  const body = await requestJson(http, url, "Česká pošta history");
  if (!Array.isArray(body)) {
    throw new UnexpectedResponseError("Česká pošta history did not answer with a list.");
  }
  const found = new Map<string, Json>();
  for (const entry of body.filter(isObject)) {
    const id = text(entry["id"]);
    const [only] = codes;
    const code =
      id === null
        ? codes.length === 1
          ? only
          : undefined
        : codes.find((candidate) => sameCode(candidate, id));
    if (id === null && code === undefined) {
      throw new UnexpectedResponseError("Česká pošta history answered without parcel ids.");
    }
    if (code !== undefined) {
      found.set(code, entry);
    }
  }
  return found;
}

/** The Balíkovna page adds sender, pickup place and event times. Optional; a failure is logged. */
async function readPackage(
  http: ProviderHttp,
  logger: ProviderLogger,
  code: string,
): Promise<Json | null> {
  try {
    const url = new URL(`https://${PACKAGE_HOST}/o/cpb/package/${encodeURIComponent(code)}`);
    url.searchParams.set("lang", "en_US");
    const body = await requestJson(http, url, "Balíkovna package");
    return isObject(body) ? body : null;
  } catch (error) {
    if (error instanceof RateLimitedError) {
      throw error;
    }
    logger.debug(
      { error: error instanceof Error ? error.name : "unknown" },
      "Balíkovna lookup failed.",
    );
    return null;
  }
}

/** No events, or only the "no such consignment" sentinel. */
function isNotFound(backbone: Json): boolean {
  const states = asArray(asObject(backbone["states"])["state"]);
  return (
    states.length === 0 ||
    (states.length === 1 && NOT_FOUND.has(text(asObject(states[0])["id"]) ?? ""))
  );
}

function toSnapshot(
  code: string,
  backbone: Json,
  enrichment: Json | null,
  report: (c: string) => void,
): ParcelSnapshot {
  const events: CpEvent[] = normalizeEvents(backbone, enrichment);
  const status = deriveStatus(events, report);
  const delivered = status === "delivered";
  const history = buildHistory(events);
  const attributes = asObject(backbone["attributes"]);
  const extra = asObject(enrichment);
  const place = asObject(extra["pickupPlace"]);
  // The out-for-delivery event's day is the delivery day; no time of day is ever given.
  const outDay =
    status === "out_for_delivery"
      ? (events.findLast((e) => ruleStatus(CARRIER_ID, e.id) === "out_for_delivery")?.date ?? null)
      : null;
  const window = dayWindow(outDay, ZONE);
  const sender = text(extra["sender"]);
  const weight = num(attributes["weight"], { decimalComma: true });
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: lastStatusText(events) ?? text(extra["statusMessage"]),
    delivered,
    deliveredAt: delivered ? (history.find((e) => e.status === "delivered")?.at ?? null) : null,
    expectedFrom: delivered ? null : (window?.from ?? null),
    expectedTo: delivered ? null : (window?.to ?? null),
    pickup: status === "at_pickup_point",
    pickupPoint: joinParts(text(place["name"]), text(place["address"])),
    url: rulesTrackingUrl(CARRIER_ID, code),
    sender: sender === "-" ? null : sender,
    weightKg: weightKg(weight, "kg"),
    history,
    raw: { backbone, enrichment },
  });
}

const configSchema = z.looseObject({});
type Config = z.infer<typeof configSchema>;
const secretSchema = z.null();
type Secret = z.infer<typeof secretSchema>;

function track(context: ProviderContext<Config, Secret>, barcodes: readonly string[]) {
  const report = unknownReporter(context, "status_code", { once: false });
  // A code listed twice is asked for once.
  return trackBatches(barcodes, PLAUSIBLE, BATCH_SIZE, async (batch) => {
    const found = await readHistory(context.http, batch);
    const snapshots = new Map<string, ParcelSnapshot>();
    for (const code of batch) {
      const backbone = found.get(code) ?? null;
      if (backbone === null || isNotFound(backbone)) {
        continue;
      }
      const enrichment = await readPackage(context.http, context.logger, code);
      snapshots.set(code, toSnapshot(code, backbone, enrichment, report));
    }
    return snapshots;
  });
}

export const ceskaPosta = defineCarrier<Config, Secret>({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [HISTORY_HOST]: { intervalMs: 5_000, burst: 2 },
      [PACKAGE_HOST]: { intervalMs: 5_000, burst: 2 },
      "*": { intervalMs: 10_000, burst: 1 },
    },
  },
  track,
});
