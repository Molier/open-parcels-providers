import {
  asObject,
  epoch,
  isObject,
  isoTime,
  num,
  objects,
  readObject,
  RateLimitedError,
  snapshot,
  text,
  textOf,
  trackBatches,
  TransientError,
  UnexpectedResponseError,
  type FetchResult,
  type Json,
  type ParcelSnapshot,
  type ParcelStatus,
  type ProviderContext,
  type SnapshotEvent,
} from "../../provider/api.js";
import { BATCH, LABEL, publicTrackingUrl, TRACKING_URL, type Language } from "./post-constants.js";
import { BERLIN, CARRIER_ID } from "./constants.js";
import { isDeutschePostCode, normalizeCode } from "./post-formats.js";
import { textStatus } from "./post-status.js";

type Deps = Pick<ProviderContext<unknown, unknown>, "http" | "reportUnknown">;

/** Keys in `raw` that could open a locker or show the courier near the address. */
const DROP_FROM_RAW = /abholcode(?!available)|pin$|liveTracking/i;

/**
 * The lookup for a batch of codes. Answers are matched on the code searched for, never on their
 * position; a code the lookup does not know comes back marked as not found and is left out.
 */
async function fetchBatch(
  deps: Deps,
  codes: readonly string[],
  language: Language,
): Promise<Map<string, Json>> {
  const url = new URL(TRACKING_URL);
  url.searchParams.set("piececode", codes.join(","));
  url.searchParams.set("language", language);
  url.searchParams.set("noRedirect", "true");
  const response = await deps.http.request(url, {
    headers: { accept: "application/json" },
    redirect: "manual",
  });
  if (response.status === 429) {
    throw new RateLimitedError(`${LABEL} answered HTTP 429.`, undefined);
  }
  if (response.status !== 200) {
    throw new TransientError(`${LABEL}'s tracking answered HTTP ${response.status}.`);
  }
  // Not a JSON object: most likely a bot check or a consent page; stop instead of guessing.
  const body = readObject(response, `${LABEL}'s tracking`);
  if (body["rateLimited"] === true) {
    throw new RateLimitedError(`${LABEL}'s tracking reported a rate limit.`, undefined);
  }
  if (!Array.isArray(body["sendungen"])) {
    throw new UnexpectedResponseError(`${LABEL}'s tracking answer has no shipment list.`);
  }
  const found = new Map<string, Json>();
  for (const element of objects(body["sendungen"])) {
    const searched =
      text(asObject(element["sendungsinfo"])["gesuchteSendungsnummer"]) ?? text(element["id"]);
    if (searched !== null && !notFound(element)) {
      found.set(normalizeCode(searched), element);
    }
  }
  return found;
}

function notFound(element: Json): boolean {
  return isObject(element["sendungNichtGefunden"]) || element["nichtAnzeigen"] === true;
}

function history(deps: Deps, events: readonly Json[]): SnapshotEvent[] {
  const entries: SnapshotEvent[] = [];
  for (const event of events) {
    const at = isoTime(event["datum"], { naive: { zone: BERLIN } });
    const html = text(event["status"]);
    if (at === null || html === null) {
      continue;
    }
    const sentence = textOf(html);
    const status = textStatus(sentence);
    if (status === null) {
      deps.reportUnknown("status_text", sentence);
    }
    entries.push({ at, status, rawStatus: sentence, location: text(event["ort"]) });
  }
  return entries.sort((a, b) => epoch(a.at) - epoch(b.at));
}

/** The 0..max ladder, only when nothing else says more: it never says "delivered" for a letter. */
function ladderStatus(verlauf: Json): ParcelStatus | null {
  const value = num(verlauf["fortschritt"], { strings: false });
  if (value === null) {
    return null;
  }
  return value === 0 ? "registered" : "in_transit";
}

function stripRaw(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripRaw);
  }
  if (!isObject(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, item]) => typeof item === "boolean" || !DROP_FROM_RAW.test(key))
      .map(([key, item]) => [key, stripRaw(item)]),
  );
}

/** One `sendungen` entry, filed under the code as sent (the kit files it under the code as tracked). */
function normalize(deps: Deps, code: string, element: Json, language: Language): ParcelSnapshot {
  const details = asObject(element["sendungsdetails"]);
  const verlauf = asObject(details["sendungsverlauf"]);
  const texts = history(deps, objects(verlauf["events"]));
  const currentHtml = text(verlauf["status"]) ?? text(verlauf["kurzStatus"]);
  const current = currentHtml === null ? null : textOf(currentHtml);

  const returning = details["retoure"] === true || details["ruecksendung"] === true;
  const flagged = details["istZugestellt"] === true;
  let status: ParcelStatus | null;
  if (returning) {
    // A returned letter that reached the sender is still the sender's, never "delivered".
    status = "returning";
  } else if (flagged) {
    status = "delivered";
  } else {
    status =
      texts.findLast((e) => e.status !== null)?.status ??
      (current === null ? null : textStatus(current)) ??
      ladderStatus(verlauf);
  }
  const delivered = status === "delivered";
  const deliveredAt = delivered
    ? (isoTime(verlauf["datumAktuellerStatus"], { naive: { zone: BERLIN } }) ??
      texts.findLast((e) => e.status === "delivered")?.at ??
      null)
    : null;
  const echoed = text(asObject(details["sendungsnummern"])["sendungsnummer"]);

  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: current ?? texts.at(-1)?.rawStatus ?? null,
    delivered,
    deliveredAt,
    pickup: status === "at_pickup_point",
    url: publicTrackingUrl(normalizeCode(code), language),
    history: texts,
    externalRef: echoed === null || normalizeCode(echoed) === normalizeCode(code) ? null : echoed,
    raw: stripRaw(element),
  });
}

/** Codes are checked by `isDeutschePostCode` first; every one left is sent. */
const EVERY_CODE = /^/u;

/**
 * Looks codes up in batches through the kit (AU-3-1). Codes in none of Deutsche Post's formats
 * are never sent. A batch whose own answer fails is skipped and its codes keep their lookup state;
 * an error about the connection, or several failures in a row, stops the run.
 */
export async function trackCodes(
  deps: Deps,
  barcodes: readonly string[],
  language: Language,
): Promise<FetchResult> {
  const letters = barcodes.filter((code) => isDeutschePostCode(normalizeCode(code)));
  return trackBatches(
    letters,
    { plausible: EVERY_CODE, normalize: normalizeCode },
    BATCH,
    async (keys) => {
      const found = await fetchBatch(deps, keys, language);
      return new Map(
        keys.map((key): [string, ParcelSnapshot | null] => {
          const element = found.get(key);
          return [key, element === undefined ? null : normalize(deps, key, element, language)];
        }),
      );
    },
  );
}
