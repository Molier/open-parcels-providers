// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/universal_lookup/index.ts
var universal_lookup_exports = {};
__export(universal_lookup_exports, {
  universalLookup: () => universalLookup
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
var CARRIER_ID = "universal_lookup";
var RECHECK_MS = 3 * 60 * 60 * 1e3;
var PER_RUN = 20;
var EVERY_CODE = /^/u;
var configSchema = z.object({
  url: z.url({ protocol: /^https?$/ }).describe("Address of the universal-lookup service, for example https://lookup.example.com").meta({ title: "Address" }),
  allow_private_network: z.boolean().default(false).describe(
    "On: the address may be on your own network (a LAN address). Off, such an address is refused."
  ).meta({ title: "Allow an address on your own network" })
});
var STATUSES = {
  unknown: null,
  notfound: null,
  // "Keine weiteren Details erforderlich" ("no further details needed"): a filler the service
  // puts next to real scans (seen 2026-12-16 on a FedEx parcel handed to DHL); no status.
  keineweiterendetailserforderlich: null,
  pending: "registered",
  inforeceived: "registered",
  registered: "registered",
  intransit: "in_transit",
  transit: "in_transit",
  outfordelivery: "out_for_delivery",
  availableforpickup: "at_pickup_point",
  pickup: "at_pickup_point",
  readyforpickup: "at_pickup_point",
  delivered: "delivered",
  exception: "problem",
  deliveryfailure: "problem",
  failedattempt: "problem",
  expired: "problem",
  returned: "returning",
  returning: "returning",
  returntosender: "returning"
};
function statusOf(raw, report) {
  if (raw === null) return null;
  const key = raw.toLowerCase().replace(/[\s_-]+/gu, "");
  if (!Object.hasOwn(STATUSES, key)) {
    report(key);
    return null;
  }
  return STATUSES[key] ?? null;
}
function history(response, report) {
  const events = [];
  for (const event of objects(response["events"])) {
    const at = isoTime(event["date"], { naive: "utc" });
    const rawStatus = text(event["description"]) ?? text(event["status"]);
    if (at === null || rawStatus === null) continue;
    events.push({
      at,
      rawStatus,
      status: statusOf(text(event["status"]), report),
      location: text(event["location"])
    });
  }
  return newestFirst(events);
}
function toSnapshot(payload, code, report) {
  if (!isObject(payload) || payload["success"] !== true || !isObject(payload["response"])) {
    return null;
  }
  const response = payload["response"];
  const events = history(response, report);
  if (events.length === 0 && text(response["status"]) === null) return null;
  const status = statusOf(text(response["status"]), report) ?? events[0]?.status ?? null;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: events[0]?.rawStatus ?? text(response["status_description"]),
    deliveredAt: status === "delivered" ? events[0]?.at ?? null : null,
    history: events
  });
}
function lookupUrl(base, code) {
  const root = base.endsWith("/") ? base : `${base}/`;
  return new URL(`api/parcel/${encodeURIComponent(code)}`, root);
}
async function track(context, trackingNumbers) {
  const now = context.clock.now().getTime();
  const state = sessionObject(context.session);
  const log = RecheckLog.from(state["checked"]);
  const due = log.due(trackingNumbers, now, RECHECK_MS, context.forced).slice(0, PER_RUN);
  const report = unknownReporter(context, "status");
  const result = await trackEach(due, EVERY_CODE, async (code) => {
    const response = await context.http.request(lookupUrl(context.config.url, code), {
      headers: { accept: "application/json" },
      timeoutMs: 6e4
    });
    if (response.status === 404) return null;
    if (response.status !== 200) {
      throw new TransientError(`The universal-lookup service answered HTTP ${response.status}.`);
    }
    return toSnapshot(readJson(response, "universal-lookup"), code, report);
  });
  const asked = result.asked ?? due;
  log.record(asked, now, trackingNumbers);
  await context.session.save({ ...state, checked: log.toJSON() });
  return { snapshots: result.snapshots, complete: false, asked };
}
var universalLookup = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema: z.null(),
  signIn: { type: "none" },
  // The service asks several sites per code and takes seconds: one code at a time, unhurried.
  http: { limits: { "*": { intervalMs: 5e3, burst: 1 } } },
  track
});

// universal_lookup.entry.ts
var values = Object.values(universal_lookup_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/universal_lookup/index.ts must export one provider");
}
var universal_lookup_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  universal_lookup_entry_default as default
};
