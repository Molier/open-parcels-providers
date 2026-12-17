// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/better_trucks/index.ts
var better_trucks_exports = {};
__export(better_trucks_exports, {
  betterTrucks: () => betterTrucks
});
import { z } from "zod";
import {
  carrierPattern,
  asArray,
  asObject,
  defineCarrier,
  isoTime,
  isTimeZone,
  newestFirst,
  readObject,
  ruleStatus,
  snapshot,
  text,
  trackEach,
  TransientError,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "better_trucks";
var HOST = "tracking.bettertrucks.com";
var PLAUSIBLE = carrierPattern("better_trucks");
var DEFAULT_ZONE = "UTC";
var stage = (code) => ruleStatus(CARRIER_ID, code);
async function lookUp(http, barcode) {
  const url = new URL(`https://${HOST}/api/tracking/${encodeURIComponent(barcode)}`);
  url.searchParams.set("isFromExternalTracking", "true");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError(`Better Trucks tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "Better Trucks tracking");
  const status = text(asObject(payload["tracking_status"])["status"]);
  return status === "UNKNOWN" || asArray(payload["tracking_history"]).length === 0 ? null : payload;
}
function betterTrucksSnapshot(raw, barcode, zone, report) {
  const current = asObject(raw["tracking_status"]);
  const code = text(current["status"]);
  const status = stage(code);
  const history = [];
  const unmapped = /* @__PURE__ */ new Set();
  for (const entry of asArray(raw["tracking_history"])) {
    const event = asObject(entry);
    const eventCode = text(event["status"]);
    const at = isoTime(event["object_created"], { naive: { zone } });
    if (eventCode !== null && stage(eventCode) === null) {
      unmapped.add(eventCode);
    }
    if (at !== null && eventCode !== null) {
      history.push({ at, rawStatus: eventCode, status: stage(eventCode), location: null });
    }
  }
  if (code !== null && status === null) {
    unmapped.add(code);
  }
  unmapped.forEach(report);
  const delivered = status === "delivered";
  const resolved = text(raw["tracking_number"]) ?? barcode;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: resolved,
    status,
    rawStatus: code,
    delivered,
    deliveredAt: delivered ? isoTime(current["object_created"], { naive: { zone } }) : null,
    // A point estimate; once delivered it is rewritten to the delivery time, so it is dropped.
    expectedFrom: delivered ? null : isoTime(raw["eta"], { naive: { zone } }),
    url: rulesTrackingUrl(CARRIER_ID, resolved),
    history: newestFirst(history),
    raw
  });
}
var configSchema = z.looseObject({
  timeZone: z.string().refine(isTimeZone, "Not a known time zone.").optional().describe("Time zone Better Trucks' offset-less times are read in. Defaults to UTC.").meta({ title: "Time zone" })
});
var secretSchema = z.null();
var betterTrucks = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track: (context, barcodes) => trackEach(barcodes, PLAUSIBLE, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : betterTrucksSnapshot(raw, barcode, context.config.timeZone ?? DEFAULT_ZONE, (code) => {
      context.reportUnknown("status_code", code);
    });
  })
});

// better_trucks.entry.ts
var values = Object.values(better_trucks_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/better_trucks/index.ts must export one provider");
}
var better_trucks_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  better_trucks_entry_default as default
};
