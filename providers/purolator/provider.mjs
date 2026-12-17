// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/purolator/index.ts
var purolator_exports = {};
__export(purolator_exports, {
  purolator: () => purolator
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
var CaptchaError2 = server.CaptchaError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var num = server.num;
var parseJsonBody2 = server.parseJsonBody;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/purolator/check-digits.ts
var FORMATS = [
  // Purolator (12)
  {
    pattern: /^(?<SerialNumber>[0-5]([0-9]){10})(?<CheckDigit>[0-9])$/u,
    checksum: { name: "luhn" }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/purolator/index.ts
var CARRIER_ID = "purolator";
var HOST = "public-tracking.purolator.com";
var PLAUSIBLE = carrierPattern2(CARRIER_ID);
var HISTORY_LIMIT = 20;
var configSchema = z2.looseObject({});
var PROVINCE_ZONES = {
  NL: "America/St_Johns",
  NS: "America/Halifax",
  NB: "America/Halifax",
  PE: "America/Halifax",
  QC: "America/Toronto",
  ON: "America/Toronto",
  MB: "America/Winnipeg",
  SK: "America/Regina",
  AB: "America/Edmonton",
  BC: "America/Vancouver",
  YT: "America/Whitehorse",
  NT: "America/Yellowknife",
  NU: "America/Iqaluit"
};
var DEFAULT_ZONE = "America/Toronto";
function zoneOf(event) {
  const province = text(asObject2(event["location"])["provinceState"])?.toUpperCase();
  return province === void 0 ? null : PROVINCE_ZONES[province] ?? null;
}
var localTime = (value, zone) => isoTime2(value, { naive: { zone } });
async function lookUp(http, code) {
  const response = await http.request(new URL(`https://${HOST}/tracking/data`), {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "x-api-key": carrierKey2(CARRIER_ID, "website_key")
    },
    body: JSON.stringify({
      search: [{ trackingId: code, sequenceId: 1, eventSortOrder: "d" }],
      language: "en"
    })
  });
  const waf = (response.headers.get("x-amzn-waf-action") ?? "").toLowerCase();
  if ((response.status === 202 || response.status === 405) && /captcha|challenge/.test(waf)) {
    throw new CaptchaError2("Purolator's edge put a bot challenge in front of the lookup.");
  }
  if (response.status === 404 || response.status === 410) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`Purolator answered HTTP ${response.status}.`);
  }
  const payload = parseJsonBody2(response.body);
  if (!isObject2(payload)) {
    throw new UnexpectedResponseError("Purolator answered without a JSON object.");
  }
  const searchStatus = text(asObject2(asArray2(payload["searchResult"])[0])["status"]);
  if (searchStatus === "NOT FOUND") {
    return null;
  }
  if (searchStatus !== "FOUND") {
    throw new UnexpectedResponseError("Purolator answered an unexpected search result.");
  }
  return asArray2(payload["shipment"]).length === 0 ? null : payload;
}
function pick(list, index) {
  const at = typeof index === "number" && Number.isInteger(index) && index >= 0 ? index : 0;
  return asObject2(asArray2(list)[at]);
}
function readWeight(shipment) {
  const weight = asObject2(asObject2(shipment["details"])["weight"]);
  const value = num(weight["value"], { strings: false });
  if (shipment["pieceTotalCount"] !== 1 || weight["unit"] !== "LB" || value === null) {
    return null;
  }
  return weightKg(value, "lb", { digits: 3, positive: false });
}
function toSnapshot(raw, code, report) {
  const result = asObject2(asArray2(raw["searchResult"])[0]);
  const shipment = pick(raw["shipment"], result["shipmentIndex"]);
  const pkg = pick(shipment["package"], result["packageIndex"]);
  const events = asArray2(pkg["events"]).filter(isObject2);
  const last = events[0] ?? asObject2(pkg["lastEvent"]);
  const fallbackZone = events.map(zoneOf).find((zone2) => zone2 !== null) ?? DEFAULT_ZONE;
  const zone = zoneOf(last) ?? fallbackZone;
  const delivered = text(asObject2(pkg["status"])["code"]) === "DEL" || text(asObject2(shipment["status"])["code"]) === "DEL";
  const eventCode = text(last["code"]);
  const status = delivered ? "delivered" : ruleStatus2(CARRIER_ID, eventCode, report);
  const history = newestFirst2(
    events.flatMap((event) => {
      const at = localTime(event["dateTime"], zoneOf(event) ?? fallbackZone);
      const rawStatus = text(event["description"]) ?? text(event["code"]);
      return at === null || rawStatus === null ? [] : [{ at, rawStatus, status: ruleStatus2(CARRIER_ID, text(event["code"])), location: null }];
    })
  ).slice(0, HISTORY_LIMIT);
  const barcode = text(raw["trackingNumber"]) ?? text(pkg["pin"]) ?? code;
  const deliveryAt = asObject2(asObject2(pkg["details"])["deliveryDetails"])["deliveryDateTime"];
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(last["description"]) ?? text(asObject2(pkg["status"])["description"]) ?? eventCode,
    delivered,
    deliveredAt: delivered ? localTime(deliveryAt ?? last["dateTime"], zone) : null,
    expectedFrom: delivered ? null : localTime(pkg["estimatedDeliveryDate"], zone),
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    weightKg: readWeight(shipment),
    history,
    raw
  });
}
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, code, report);
  });
}
var purolator = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 1e4, burst: 1 }, "*": { intervalMs: 1e4, burst: 1 } },
    userAgent: {
      value: carrierKey2(CARRIER_ID, "browser_user_agent"),
      reason: "Purolator's CDN refuses requests that do not carry a browser User-Agent."
    }
  },
  track
});

// purolator.entry.ts
var values = Object.values(purolator_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/purolator/index.ts must export one provider");
}
var purolator_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  purolator_entry_default as default
};
