// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/parcel_scraper/index.ts
var parcel_scraper_exports = {};
__export(parcel_scraper_exports, {
  parcelScraper: () => parcelScraper
});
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
  unknownReporter
} from "open-parcels/provider";
var CARRIER_ID = "parcel_scraper";
var RECHECK_MS = 3 * 60 * 60 * 1e3;
var PER_RUN = 20;
var EVERY_CODE = /^/u;
var BUDGET_MS = 45e3;
var configSchema = z.object({
  url: z.url({ protocol: /^https?$/ }).describe(
    "Address of your Universal Parcel Scraper server (parcel-scraper serve), for example http://192.168.1.10:8080"
  ).meta({ title: "Address" }),
  allow_private_network: z.boolean().default(false).describe(
    "On: the address may be on your own network (a LAN address). Off, such an address is refused."
  ).meta({ title: "Allow an address on your own network" })
});
var secretSchema = z.object({
  token: z.string().min(1).describe("The server's SCRAPER_TOKEN, sent as a bearer token with every request.").meta({ title: "Token" })
});
var STAGES = {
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
  returned: "returning"
};
function statusOf(raw, report) {
  if (raw === null) return null;
  const key = raw.toLowerCase();
  if (!Object.hasOwn(STAGES, key)) {
    report(key);
    return null;
  }
  return STAGES[key] ?? null;
}
function history(result, report) {
  const events = [];
  for (const event of objects(result["events"])) {
    const at = isoTime(text(event["instant"]) ?? event["time"], { naive: "utc" });
    const rawStatus = text(event["description"]);
    if (at === null || rawStatus === null) continue;
    events.push({
      at,
      rawStatus,
      status: statusOf(text(event["stage"]), report),
      location: text(event["location"])
    });
  }
  return newestFirst(events);
}
function toSnapshot(payload, code, report) {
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
    deliveredAt: status === "delivered" ? events[0]?.at ?? null : null,
    expectedFrom: isoTime(result["expected_delivery"], { naive: "utc" }),
    history: events
  });
}
function trackUrl(base) {
  const root = base.endsWith("/") ? base : `${base}/`;
  return new URL("v1/track", root);
}
function ask(context, input) {
  return context.http.request(trackUrl(context.config.url), {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Bearer ${context.secret.token}`
    },
    body: JSON.stringify({ ...input, budgetMs: BUDGET_MS }),
    timeoutMs: BUDGET_MS + 15e3
  });
}
function needsPostcode(response) {
  try {
    const payload = JSON.parse(response.body);
    return isObject(payload) && text(payload["field"]) === "postcode";
  } catch {
    return false;
  }
}
async function track(context, trackingNumbers) {
  const now = context.clock.now().getTime();
  const state = sessionObject(context.session);
  const log = RecheckLog.from(state["checked"]);
  const due = log.due(trackingNumbers, now, RECHECK_MS, context.forced).slice(0, PER_RUN);
  const report = unknownReporter(context, "stage");
  let refused = null;
  const result = await trackEach(due, EVERY_CODE, async (code) => {
    if (refused !== null) throw refused;
    let response = await ask(context, { number: code });
    if (response.status === 400 && context.home && needsPostcode(response)) {
      response = await ask(context, {
        number: code,
        postcode: context.home.postcode,
        postcodeCountry: context.home.country
      });
    }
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
var parcelScraper = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "api_key" },
  // The scraper may drive a browser per code: one at a time, unhurried.
  http: { limits: { "*": { intervalMs: 5e3, burst: 1 } } },
  track
});

// parcel_scraper.entry.ts
var values = Object.values(parcel_scraper_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/parcel_scraper/index.ts must export one provider");
}
var parcel_scraper_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  parcel_scraper_entry_default as default
};
