// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/fan_courier/index.ts
var fan_courier_exports = {};
__export(fan_courier_exports, {
  fanCourier: () => fanCourier
});
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  snapshot,
  UnexpectedResponseError,
  weightKg,
  asObject,
  isObject,
  num,
  objects,
  readJson,
  text,
  epoch,
  isoTime,
  newestFirst,
  expectStatus,
  ruleStatus,
  rulesStatus,
  trackEach,
  unknownReporter,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "fan_courier";
var HOST = "www.fancourier.ro";
var ZONE = "Europe/Bucharest";
var mentionsLocker = (name) => rulesStatus(CARRIER_ID, { text: name, fields: { use: "locker" } }) !== null;
var PLAUSIBLE = carrierPattern("fan_courier");
async function lookUp(http, code) {
  const response = await http.request(new URL(`https://${HOST}/limit-tracking.php`), {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({ action: "get_awb", awb: code, lang: "romana" })
  });
  expectStatus(response, "FAN Courier tracking");
  let payload = readJson(response, "FAN Courier tracking");
  if (Array.isArray(payload)) {
    if (payload.length > 1 || payload.length === 1 && !isObject(payload[0])) {
      throw new UnexpectedResponseError("FAN Courier answered with an unexpected list.");
    }
    payload = payload[0];
  }
  if (payload === void 0 || payload === null || payload === false || payload === "") {
    return null;
  }
  if (!isObject(payload)) {
    throw new UnexpectedResponseError("FAN Courier answered with something that is not a parcel.");
  }
  if (payload["error"] || "message" in payload && !("events" in payload)) {
    return null;
  }
  if (!Array.isArray(payload["events"])) {
    throw new UnexpectedResponseError("FAN Courier's answer has no events.");
  }
  return payload;
}
function history(events) {
  const result = [];
  for (const event of events) {
    const at = isoTime(event["date"], { naive: { zone: ZONE }, epoch: "auto", epochStrings: true });
    const code = text(event["id"]);
    const rawStatus = text(event["name"]) ?? code;
    if (at !== null && rawStatus !== null) {
      result.push({
        at,
        rawStatus,
        status: ruleStatus(CARRIER_ID, code),
        location: text(event["location"])
      });
    }
  }
  return newestFirst(result);
}
function toSnapshot(raw, barcode, report) {
  const events = objects(raw["events"]);
  const entries = history(events);
  const when = (event) => epoch(isoTime(event["date"], { naive: { zone: ZONE }, epoch: "auto", epochStrings: true }));
  const newestRaw = [...events].sort((a, b) => when(b) - when(a))[0] ?? {};
  const code = text(newestRaw["id"]);
  let status = ruleStatus(CARRIER_ID, code);
  if (code !== null && status === null) {
    report(code);
  }
  const name = text(newestRaw["name"])?.toLowerCase() ?? "";
  if (status !== "delivered" && mentionsLocker(name)) {
    status = "at_pickup_point";
  }
  const deliveredEvent = events.find(
    (event) => ruleStatus(CARRIER_ID, text(event["id"])) === "delivered"
  );
  if (deliveredEvent !== void 0) {
    status = "delivered";
  } else if (text(raw["returnAwbNumber"]) !== null) {
    status = "returning";
  }
  const weight = num(raw["weight"]);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(newestRaw["name"]) ?? code,
    deliveredAt: deliveredEvent === void 0 ? null : isoTime(deliveredEvent["date"], {
      naive: { zone: ZONE },
      epoch: "auto",
      epochStrings: true
    }),
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" ? text(newestRaw["location"]) : null,
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    receiver: text(asObject(raw["confirmation"])["name"]),
    weightKg: weightKg(weight, "kg"),
    history: entries,
    raw
  });
}
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code");
  return trackEach(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, tracked, report);
  });
}
var fanCourier = defineCarrier({
  id: CARRIER_ID,
  configSchema: z.looseObject({}),
  secretSchema: z.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// fan_courier.entry.ts
var values = Object.values(fan_courier_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/fan_courier/index.ts must export one provider");
}
var fan_courier_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  fan_courier_entry_default as default
};
