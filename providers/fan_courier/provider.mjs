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
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:kit/units.ts
var KG_PER = {
  g: 1e-3,
  kg: 1,
  lb: 0.45359237,
  oz: 0.028349523125
};
function weightKg(value, unit, options = {}) {
  if (value === null || value === void 0 || !Number.isFinite(value)) {
    return null;
  }
  if (options.positive !== false && value <= 0) {
    return null;
  }
  const kg = unit === "g" ? value / 1e3 : unit === "kg" ? value : value * KG_PER[unit];
  if (options.digits === void 0) {
    return kg;
  }
  const scale = 10 ** options.digits;
  return Math.round(kg * scale) / scale;
}

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var epoch = server.epoch;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var num = server.num;
var objects2 = server.objects;
var readJson2 = server.readJson;
var ruleStatus2 = server.ruleStatus;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/fan_courier/index.ts
var CARRIER_ID = "fan_courier";
var HOST = "www.fancourier.ro";
var ZONE = "Europe/Bucharest";
var mentionsLocker = (name) => rulesStatus2(CARRIER_ID, { text: name, fields: { use: "locker" } }) !== null;
var PLAUSIBLE = carrierPattern2("fan_courier");
async function lookUp(http, code) {
  const response = await http.request(new URL(`https://${HOST}/limit-tracking.php`), {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({ action: "get_awb", awb: code, lang: "romana" })
  });
  expectStatus2(response, "FAN Courier tracking");
  let payload = readJson2(response, "FAN Courier tracking");
  if (Array.isArray(payload)) {
    if (payload.length > 1 || payload.length === 1 && !isObject2(payload[0])) {
      throw new UnexpectedResponseError("FAN Courier answered with an unexpected list.");
    }
    payload = payload[0];
  }
  if (payload === void 0 || payload === null || payload === false || payload === "") {
    return null;
  }
  if (!isObject2(payload)) {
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
    const at = isoTime2(event["date"], { naive: { zone: ZONE }, epoch: "auto", epochStrings: true });
    const code = text(event["id"]);
    const rawStatus = text(event["name"]) ?? code;
    if (at !== null && rawStatus !== null) {
      result.push({
        at,
        rawStatus,
        status: ruleStatus2(CARRIER_ID, code),
        location: text(event["location"])
      });
    }
  }
  return newestFirst2(result);
}
function toSnapshot(raw, barcode, report) {
  const events = objects2(raw["events"]);
  const entries = history(events);
  const when = (event) => epoch(isoTime2(event["date"], { naive: { zone: ZONE }, epoch: "auto", epochStrings: true }));
  const newestRaw = [...events].sort((a, b) => when(b) - when(a))[0] ?? {};
  const code = text(newestRaw["id"]);
  let status = ruleStatus2(CARRIER_ID, code);
  if (code !== null && status === null) {
    report(code);
  }
  const name = text(newestRaw["name"])?.toLowerCase() ?? "";
  if (status !== "delivered" && mentionsLocker(name)) {
    status = "at_pickup_point";
  }
  const deliveredEvent = events.find(
    (event) => ruleStatus2(CARRIER_ID, text(event["id"])) === "delivered"
  );
  if (deliveredEvent !== void 0) {
    status = "delivered";
  } else if (text(raw["returnAwbNumber"]) !== null) {
    status = "returning";
  }
  const weight = num(raw["weight"]);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(newestRaw["name"]) ?? code,
    deliveredAt: deliveredEvent === void 0 ? null : isoTime2(deliveredEvent["date"], {
      naive: { zone: ZONE },
      epoch: "auto",
      epochStrings: true
    }),
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" ? text(newestRaw["location"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    receiver: text(asObject2(raw["confirmation"])["name"]),
    weightKg: weightKg(weight, "kg"),
    history: entries,
    raw
  });
}
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, tracked, report);
  });
}
var fanCourier = defineCarrier2({
  id: CARRIER_ID,
  configSchema: z2.looseObject({}),
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// fan_courier.entry.ts
var values = Object.values(fan_courier_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/fan_courier/index.ts must export one provider");
}
var fan_courier_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  fan_courier_entry_default as default
};
