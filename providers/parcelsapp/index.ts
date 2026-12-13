import { z } from "zod";
import {
  defineCarrier,
  emptyAnswer,
  isObject,
  isoTime,
  newestFirst,
  objects,
  readJson,
  RecheckLog,
  sessionObject,
  snapshot,
  text,
  TransientError,
  unknownReporter,
  type FetchResult,
  type Json,
  type ParcelSnapshot,
  type ParcelStatus,
  type ProviderContext,
  type SnapshotEvent,
} from "../../provider/api.js";

const CARRIER_ID = "parcelsapp";
const API = "https://parcelsapp.com/api/v5/trackings";

/**
 * The Parcels API counts quota per unique number per 30 days, so asking again costs nothing;
 * its docs ask for 2–4 hours between re-submissions of a parcel in transit.
 */
const RECHECK_MS = 3 * 60 * 60 * 1000;
/** At most this many codes per run, in one request (the docs advise batches of 50 or fewer). */
const PER_RUN = 20;
/**
 * A request still processing is read again at the next run; the API keeps it for about
 * 30 minutes after its last update, so an older one is dropped.
 */
const PENDING_MS = 25 * 60 * 1000;
/** A request still processing is read again this soon. */
const PENDING_AGAIN_MS = 2 * 60 * 1000;

const configSchema = z.object({
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/u)
    .optional()
    .describe(
      "Destination country (two letters, such as DE) for numbers that need one; empty: Home's country.",
    )
    .meta({ title: "Destination country" }),
});
const secretSchema = z.object({
  apiKey: z
    .string()
    .min(1)
    .describe("Your API key from parcelsapp.com (Parcels API), sent as a bearer token.")
    .meta({ title: "API key" }),
});
type Config = z.infer<typeof configSchema>;
type Secret = z.infer<typeof secretSchema>;

/** The Parcels API's shipment statuses (v5 `Shipment.status`). */
const STATUSES: Readonly<Record<string, ParcelStatus | null>> = {
  transit: "in_transit",
  arrived: "in_transit",
  pickup: "at_pickup_point",
  delivered: "delivered",
  returned: "returning",
  cancelled: "problem",
  archive: null,
};

function statusOf(raw: string | null, report: (key: string) => void): ParcelStatus | null {
  if (raw === null) return null;
  const key = raw.toLowerCase();
  if (!Object.hasOwn(STATUSES, key)) {
    report(key);
    return null;
  }
  return STATUSES[key] ?? null;
}

/** An event's moment: its local clock with `utcOffset` when the API knows it. */
function eventTime(event: Json): string | null {
  const local = text(event["date"]);
  if (local === null) return null;
  const offset = text(event["utcOffset"]);
  return isoTime(offset === null ? local : `${local}${offset}`, { naive: "utc" });
}

/**
 * A state that asks for more input ("Enter the recipient's postal code to track with GLS") carries
 * `require_fields`: Parcels' own placeholder, never a scan.
 */
function asksForInput(state: Json): boolean {
  return Array.isArray(state["require_fields"]) && state["require_fields"].length > 0;
}

function history(shipment: Json): SnapshotEvent[] {
  const events: SnapshotEvent[] = [];
  for (const event of objects(shipment["states"])) {
    if (asksForInput(event)) continue;
    const at = eventTime(event);
    const rawStatus = text(event["status"]);
    if (at === null || rawStatus === null) continue;
    events.push({ at, rawStatus, status: null, location: text(event["location"]) });
  }
  return newestFirst(events);
}

function toSnapshot(
  shipment: Json,
  code: string,
  report: (key: string) => void,
): ParcelSnapshot | null {
  const events = history(shipment);
  // Only a request for more input: Parcels knows the number but has nothing to say.
  if (events.length === 0 && objects(shipment["states"]).some(asksForInput)) {
    return emptyAnswer(CARRIER_ID, code);
  }
  const status = statusOf(text(shipment["status"]), report);
  if (events.length === 0 && status === null) return null;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: events[0]?.rawStatus ?? null,
    deliveredAt: status === "delivered" ? (events[0]?.at ?? null) : null,
    history: events,
  });
}

type Results = Map<string, Json>;

/** The finished results of one answer, by tracking number; null while it is still processing. */
function readResults(payload: unknown, into: Results): boolean {
  if (!isObject(payload)) return true;
  for (const result of objects(payload["results"])) {
    const code = text(result["tracking_number"]);
    if (code !== null && text(result["state"]) === "completed" && isObject(result["shipment"])) {
      into.set(code, result["shipment"]);
    }
  }
  return payload["done"] === true;
}

async function call(
  context: ProviderContext<Config, Secret>,
  url: URL,
  body?: unknown,
): Promise<{ status: number; payload: unknown }> {
  const response = await context.http.request(url, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      accept: "application/json",
      authorization: `Bearer ${context.secret.apiKey}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    timeoutMs: 30_000,
  });
  if (response.status === 401 || response.status === 403) {
    throw new TransientError(`The Parcels API refused the key (HTTP ${response.status}).`);
  }
  // 402: the plan's quota is used up; passes with the next cycle. (429 is the core's: it pauses.)
  if (response.status === 402) {
    throw new TransientError(
      `The Parcels API is not taking requests now (HTTP ${response.status}).`,
    );
  }
  if (response.status === 404) return { status: 404, payload: null };
  if (response.status !== 200 && response.status !== 201 && response.status !== 202) {
    throw new TransientError(`The Parcels API answered HTTP ${response.status}.`);
  }
  return { status: response.status, payload: readJson(response, "Parcels API") };
}

function snapshotsOf(
  codes: readonly string[],
  results: Results,
  report: (key: string) => void,
): ParcelSnapshot[] {
  const snapshots: ParcelSnapshot[] = [];
  for (const code of codes) {
    const shipment = results.get(code);
    const found = shipment === undefined ? null : toSnapshot(shipment, code, report);
    if (found !== null) snapshots.push(found);
  }
  return snapshots;
}

/** A request the API was still processing at the end of a run. */
interface Pending {
  readonly id: string;
  readonly at: number;
  readonly codes: string[];
}

function pendingOf(value: unknown): Pending | null {
  if (!isObject(value)) return null;
  const id = text(value["id"]);
  const at = typeof value["at"] === "number" ? value["at"] : null;
  const codes = Array.isArray(value["codes"]) ? value["codes"] : [];
  if (id === null || at === null) return null;
  return { id, at, codes: codes.filter((code): code is string => typeof code === "string") };
}

async function track(
  context: ProviderContext<Config, Secret>,
  trackingNumbers: readonly string[],
): Promise<FetchResult> {
  const now = context.clock.now().getTime();
  const state = sessionObject(context.session);
  const log = RecheckLog.from(state["checked"]);
  const report = unknownReporter(context, "status");
  const snapshots: ParcelSnapshot[] = [];
  /** Codes answered for this run: the last run's unfinished ones and the ones asked now. */
  const answered: string[] = [];
  // First what the last run's request finished since.
  const pending = pendingOf(state["pending"]);
  if (pending !== null && now - pending.at < PENDING_MS) {
    const earlier = await call(context, new URL(`${API}/${encodeURIComponent(pending.id)}`));
    if (earlier.status !== 404) {
      const results: Results = new Map();
      readResults(earlier.payload, results);
      const wanted = pending.codes.filter((code) => trackingNumbers.includes(code));
      answered.push(...wanted);
      snapshots.push(...snapshotsOf(wanted, results, report));
    }
  }
  const asked = log.due(trackingNumbers, now, RECHECK_MS, context.forced).slice(0, PER_RUN);
  let next: Pending | null = null;
  if (asked.length > 0) {
    const country = context.config.country?.toUpperCase() ?? context.home?.country ?? null;
    const first = await call(context, new URL(API), {
      language: "en",
      shipments: asked.map((code) => ({
        tracking_number: code,
        ...(country === null ? {} : { destination_country: country }),
      })),
    });
    const results: Results = new Map();
    const done = readResults(first.payload, results);
    snapshots.push(...snapshotsOf(asked, results, report));
    const requestId = isObject(first.payload) ? text(first.payload["request_id"]) : null;
    if (!done && requestId !== null) {
      next = { id: requestId, at: now, codes: asked.filter((code) => !results.has(code)) };
    }
    log.record(asked, now, trackingNumbers);
  }
  await context.session.save({ ...state, checked: log.toJSON(), pending: next });
  return {
    snapshots,
    complete: false,
    asked: [...new Set([...answered, ...asked])],
    // A request still processing is read on the next run: soon, not on the usual schedule.
    ...(next === null ? {} : { askAgainInMs: PENDING_AGAIN_MS }),
  };
}

/**
 * The Parcels API (parcelsapp.com, v5) with the user's own API key: it detects the carrier and
 * reads it, for thousands of carriers. A fallback, asked only for parcels no carrier here follows.
 */
export const parcelsApp = defineCarrier<Config, Secret>({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "api_key" },
  http: { limits: { "parcelsapp.com": { intervalMs: 2_000, burst: 2 } } },
  track,
});
