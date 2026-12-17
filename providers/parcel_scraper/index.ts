import { z } from "zod";
import {
  defineCarrier,
  isObject,
  isoTime,
  newestFirst,
  objects,
  readJson,
  RecheckLog,
  sessionObject,
  snapshot,
  text,
  trackEach,
  TransientError,
  unknownReporter,
  type FetchResult,
  type Json,
  type ParcelSnapshot,
  type ParcelStatus,
  type ProviderContext,
  type SnapshotEvent,
} from "../../provider/api.js";

const CARRIER_ID = "parcel_scraper";

/** A code is asked again at most this often, however often the connection runs. */
const RECHECK_MS = 3 * 60 * 60 * 1000;
/** At most this many codes per run; the rest wait for the next run. */
const PER_RUN = 20;
/** The scraper takes any number: every code is sent as given. */
const EVERY_CODE = /^/u;
/** The scraper may start a browser for some carriers: give it time, but not forever. */
const BUDGET_MS = 45_000;

const configSchema = z.object({
  url: z
    .url({ protocol: /^https?$/ })
    .describe(
      "Address of your Universal Parcel Scraper server (parcel-scraper serve), for example http://192.168.1.10:8080",
    )
    .meta({ title: "Address" }),
  allow_private_network: z
    .boolean()
    .default(false)
    .describe(
      "On: the address may be on your own network (a LAN address). Off, such an address is refused.",
    )
    .meta({ title: "Allow an address on your own network" }),
});
const secretSchema = z.object({
  token: z
    .string()
    .min(1)
    .describe("The server's SCRAPER_TOKEN, sent as a bearer token with every request.")
    .meta({ title: "Token" }),
});
type Config = z.infer<typeof configSchema>;
type Secret = z.infer<typeof secretSchema>;

/**
 * The scraper's stages (its catalog's `STAGES`) and statuses. `pending` and `unknown` say it
 * knows nothing yet, so they map to null on purpose.
 */
const STAGES: Readonly<Record<string, ParcelStatus | null>> = {
  unknown: null,
  pending: null,
  registered: "registered",
  accepted: "in_transit",
  in_transit: "in_transit",
  customs: "in_transit",
  out_for_delivery: "out_for_delivery",
  ready_for_pickup: "at_pickup_point",
  delivered: "delivered",
  failed_attempt: "problem",
  exception: "problem",
  returned: "returning",
};

function statusOf(raw: string | null, report: (key: string) => void): ParcelStatus | null {
  if (raw === null) return null;
  const key = raw.toLowerCase();
  if (!Object.hasOwn(STAGES, key)) {
    report(key);
    return null;
  }
  return STAGES[key] ?? null;
}

function history(result: Json, report: (key: string) => void): SnapshotEvent[] {
  const events: SnapshotEvent[] = [];
  for (const event of objects(result["events"])) {
    // `instant` is the scan's moment with its offset; `time` may be a local clock.
    const at = isoTime(text(event["instant"]) ?? event["time"], { naive: "utc" });
    const rawStatus = text(event["description"]);
    if (at === null || rawStatus === null) continue;
    events.push({
      at,
      rawStatus,
      status: statusOf(text(event["stage"]), report),
      location: text(event["location"]),
    });
  }
  return newestFirst(events);
}

/** The scraper's answer for one code as a snapshot, or null when it found nothing. */
function toSnapshot(
  payload: unknown,
  code: string,
  report: (key: string) => void,
): ParcelSnapshot | null {
  if (!isObject(payload) || !isObject(payload["result"])) return null;
  const result = payload["result"];
  const events = history(result, report);
  const stage = text(result["current_stage"]) ?? text(result["status"]);
  if (events.length === 0 && stage === null) return null;
  const status = statusOf(stage, report) ?? events[0]?.status ?? null;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: text(result["last_status_text"]) ?? events[0]?.rawStatus ?? null,
    deliveredAt: status === "delivered" ? (events[0]?.at ?? null) : null,
    expectedFrom: isoTime(result["expected_delivery"], { naive: "utc" }),
    history: events,
  });
}

function trackUrl(base: string): URL {
  const root = base.endsWith("/") ? base : `${base}/`;
  return new URL("v1/track", root);
}

/** One `POST /v1/track`; the scraper finds the carrier itself. */
function ask(context: ProviderContext<Config, Secret>, input: Record<string, unknown>) {
  return context.http.request(trackUrl(context.config.url), {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Bearer ${context.secret.token}`,
    },
    body: JSON.stringify({ ...input, budgetMs: BUDGET_MS }),
    timeoutMs: BUDGET_MS + 15_000,
  });
}

/** Whether a 400 names the postcode as the input the carrier needs. */
function needsPostcode(response: { readonly body: string }): boolean {
  try {
    const payload: unknown = JSON.parse(response.body);
    return isObject(payload) && text(payload["field"]) === "postcode";
  } catch {
    return false;
  }
}

async function track(
  context: ProviderContext<Config, Secret>,
  trackingNumbers: readonly string[],
): Promise<FetchResult> {
  const now = context.clock.now().getTime();
  const state = sessionObject(context.session);
  const log = RecheckLog.from(state["checked"]);
  const due = log.due(trackingNumbers, now, RECHECK_MS, context.forced).slice(0, PER_RUN);
  const report = unknownReporter(context, "stage");
  /** A refused token concerns every code: once seen, no other code is sent. */
  let refused: TransientError | null = null;
  // One code at a time through the kit (AU-3-1): a code whose own answer fails is skipped and
  // stays due; an error about the connection, or several failures in a row, stops the run.
  const result = await trackEach(due, EVERY_CODE, async (code) => {
    if (refused !== null) throw refused;
    let response = await ask(context, { number: code });
    // A carrier that needs the recipient's postcode names it (400, field `postcode`): ask once
    // more with Home's, never before, so the postcode goes only where it is needed.
    if (response.status === 400 && context.home && needsPostcode(response)) {
      response = await ask(context, {
        number: code,
        postcode: context.home.postcode,
        postcodeCountry: context.home.country,
      });
    }
    // 404: every source says it does not know the code; 502: no source answered for it (the
    // scraper has none for this number, or they all failed); 400: it needs an input we lack.
    // None is a broken server: the code is asked again at its next recheck. (A 429 is the core's:
    // it pauses the host and ends the run.)
    if (response.status === 404 || response.status === 502 || response.status === 400) return null;
    if (response.status === 401) {
      refused = new TransientError("The Universal Parcel Scraper refused the token (HTTP 401).");
      throw refused;
    }
    if (response.status !== 200) {
      throw new TransientError(`The Universal Parcel Scraper answered HTTP ${response.status}.`);
    }
    return toSnapshot(readJson(response, "parcel-scraper"), code, report);
  });
  const asked = result.asked ?? due;
  log.record(asked, now, trackingNumbers);
  await context.session.save({ ...state, checked: log.toJSON() });
  return { snapshots: result.snapshots, complete: false, asked };
}

/**
 * A Universal Parcel Scraper server the user runs (github.com/plhery/universal-parcel-scraper,
 * the engine behind Peek): it finds the carrier and reads its own tracking page. A fallback: it
 * is asked only for parcels no built-in carrier can follow or finds, once the user adds the
 * connection with the server's address and token.
 */
export const parcelScraper = defineCarrier<Config, Secret>({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "api_key" },
  // The scraper may drive a browser per code: one at a time, unhurried.
  http: { limits: { "*": { intervalMs: 5_000, burst: 1 } } },
  track,
});
