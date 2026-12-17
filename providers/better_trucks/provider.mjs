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
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var isTimeZone2 = server.isTimeZone;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/better_trucks/index.ts
var CARRIER_ID = "better_trucks";
var HOST = "tracking.bettertrucks.com";
var PLAUSIBLE = carrierPattern2("better_trucks");
var DEFAULT_ZONE = "UTC";
var stage = (code) => ruleStatus2(CARRIER_ID, code);
async function lookUp(http, barcode) {
  const url = new URL(`https://${HOST}/api/tracking/${encodeURIComponent(barcode)}`);
  url.searchParams.set("isFromExternalTracking", "true");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError(`Better Trucks tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "Better Trucks tracking");
  const status = text(asObject2(payload["tracking_status"])["status"]);
  return status === "UNKNOWN" || asArray2(payload["tracking_history"]).length === 0 ? null : payload;
}
function betterTrucksSnapshot(raw, barcode, zone, report) {
  const current = asObject2(raw["tracking_status"]);
  const code = text(current["status"]);
  const status = stage(code);
  const history = [];
  const unmapped = /* @__PURE__ */ new Set();
  for (const entry of asArray2(raw["tracking_history"])) {
    const event = asObject2(entry);
    const eventCode = text(event["status"]);
    const at = isoTime2(event["object_created"], { naive: { zone } });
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
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: resolved,
    status,
    rawStatus: code,
    delivered,
    deliveredAt: delivered ? isoTime2(current["object_created"], { naive: { zone } }) : null,
    // A point estimate; once delivered it is rewritten to the delivery time, so it is dropped.
    expectedFrom: delivered ? null : isoTime2(raw["eta"], { naive: { zone } }),
    url: rulesTrackingUrl2(CARRIER_ID, resolved),
    history: newestFirst2(history),
    raw
  });
}
var configSchema = z2.looseObject({
  timeZone: z2.string().refine(isTimeZone2, "Not a known time zone.").optional().describe("Time zone Better Trucks' offset-less times are read in. Defaults to UTC.").meta({ title: "Time zone" })
});
var secretSchema = z2.null();
var betterTrucks = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track: (context, barcodes) => trackEach2(barcodes, PLAUSIBLE, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : betterTrucksSnapshot(raw, barcode, context.config.timeZone ?? DEFAULT_ZONE, (code) => {
      context.reportUnknown("status_code", code);
    });
  })
});

// better_trucks.entry.ts
var values = Object.values(better_trucks_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/better_trucks/index.ts must export one provider");
}
var better_trucks_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  better_trucks_entry_default as default
};
