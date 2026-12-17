// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/ecoscooting/index.ts
var ecoscooting_exports = {};
__export(ecoscooting_exports, {
  ecoscooting: () => ecoscooting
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
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var epochIso2 = server.epochIso;
var expectStatus2 = server.expectStatus;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var num = server.num;
var objects2 = server.objects;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/ecoscooting/index.ts
var CARRIER_ID = "ecoscooting";
var HOST = "de-link.cainiao.com";
var NOT_FOUND = "P-011-0201-00-00-502";
var HOUR_MS = 36e5;
var PLAUSIBLE = carrierPattern2("ecoscooting");
function statusOf(code) {
  const key = code?.toUpperCase() ?? null;
  return ruleStatus2(CARRIER_ID, key);
}
async function lookUp(http, code) {
  const body = new URLSearchParams({
    logistics_interface: JSON.stringify({ mailNo: code, locale: "en_US", role: "endUser" }),
    msg_type: "CN_OVERSEA_LOGISTICS_INQUIRY_TRACKING",
    logistic_provider_id: carrierKey2(CARRIER_ID, "logistic_provider_id"),
    data_digest: "x",
    to_code: "CNL_EU"
  });
  const response = await http.request(new URL(`https://${HOST}/gateway/link.do`), {
    method: "POST",
    headers: { accept: "application/json" },
    body
  });
  expectStatus2(response, "Ecoscooting tracking");
  const payload = readObject(response, "Ecoscooting tracking");
  if (payload["success"] === "true" || payload["success"] === true) {
    const reported = text(asObject2(payload["packageParam"])["trackingNumber"]);
    if (reported !== null && reported.toUpperCase() !== code) {
      throw new UnexpectedResponseError("Ecoscooting answered for a different reference.");
    }
    return payload;
  }
  if (payload["errorCode"] === NOT_FOUND) {
    return null;
  }
  throw new UnexpectedResponseError("Ecoscooting answered with an unknown error envelope.");
}
var eventTime = (event) => isoTime2(event["opTimestamp"], { naive: "reject", epoch: "auto", epochStrings: true });
function history(events) {
  const result = [];
  for (const event of events) {
    const at = eventTime(event);
    const code = text(event["actionCode"]);
    const rawStatus = text(event["statusName"]) ?? text(event["description"]) ?? code;
    if (at !== null && rawStatus !== null) {
      result.push({ at, rawStatus, status: statusOf(code), location: null });
    }
  }
  return newestFirst2(result);
}
function endOfDeliveryDay(event) {
  const at = eventTime(event);
  const offset = num(event["timezone"]);
  if (at === null || offset === null || !Number.isInteger(offset)) {
    return null;
  }
  const local = new Date(Date.parse(at) + offset * HOUR_MS);
  local.setUTCHours(23, 59, 59, 0);
  return epochIso2(local.getTime() - offset * HOUR_MS, "auto");
}
function pickupPoint(raw) {
  const station = asObject2(raw["popStationParam"]);
  const parts = [station["stationName"], station["detailAddress"]].flatMap((value) => (text(value) ?? "").split(",")).map((part) => part.trim()).filter((part) => part !== "" && part.toUpperCase() !== "NAN");
  return parts.length === 0 ? null : parts.join(", ");
}
function readWeight(raw) {
  const weight = asObject2(asObject2(raw["packageParam"])["dimWeight"]);
  const grams = num(weight["weight"]);
  return grams !== null && text(weight["weightUnit"])?.toLowerCase() === "g" ? weightKg(Math.round(grams), "g", { positive: false }) : null;
}
function toSnapshot(raw, barcode, report) {
  const events = objects2(raw["statuses"]);
  const newest = events[0] ?? {};
  const code = text(newest["actionCode"]);
  let status = statusOf(code);
  if (code !== null && status === null) {
    report(code);
  }
  status ??= events.map((event) => statusOf(text(event["actionCode"]))).find((s) => s !== null) ?? null;
  const first = (wanted) => events.find((event) => statusOf(text(event["actionCode"])) === wanted);
  const departed = status === "out_for_delivery" ? first("out_for_delivery") : void 0;
  const signed = status === "delivered" ? first("delivered") : void 0;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(newest["statusName"]) ?? text(newest["description"]) ?? code,
    deliveredAt: signed === void 0 ? null : eventTime(signed),
    expectedFrom: departed === void 0 ? null : eventTime(departed),
    expectedTo: departed === void 0 ? null : endOfDeliveryDay(departed),
    pickup: status === "at_pickup_point",
    pickupPoint: pickupPoint(raw),
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    weightKg: readWeight(raw),
    history: history(events),
    raw
  });
}
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, tracked, report);
  });
}
var ecoscooting = defineCarrier2({
  id: CARRIER_ID,
  configSchema: z2.looseObject({}),
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// ecoscooting.entry.ts
var values = Object.values(ecoscooting_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/ecoscooting/index.ts must export one provider");
}
var ecoscooting_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  ecoscooting_entry_default as default
};
