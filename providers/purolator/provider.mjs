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
import { z } from "zod";
import {
  asArray as asList,
  asObject,
  CaptchaError,
  carrierKey,
  carrierPattern,
  defineCarrier,
  isObject,
  isoTime,
  newestFirst,
  num,
  parseJsonBody,
  ruleStatus,
  rulesTrackingUrl,
  snapshot,
  trackEach,
  TransientError,
  UnexpectedResponseError,
  unknownReporter,
  text,
  weightKg
} from "open-parcels/provider";

// providers/purolator/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // Purolator (12)
  {
    pattern: /^(?<SerialNumber>[0-5]([0-9]){10})(?<CheckDigit>[0-9])$/u,
    checksum: { name: "luhn" }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/purolator/index.ts
var CARRIER_ID = "purolator";
var HOST = "public-tracking.purolator.com";
var PLAUSIBLE = carrierPattern(CARRIER_ID);
var HISTORY_LIMIT = 20;
var configSchema = z.looseObject({});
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
  const province = text(asObject(event["location"])["provinceState"])?.toUpperCase();
  return province === void 0 ? null : PROVINCE_ZONES[province] ?? null;
}
var localTime = (value, zone) => isoTime(value, { naive: { zone } });
async function lookUp(http, code) {
  const response = await http.request(new URL(`https://${HOST}/tracking/data`), {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "x-api-key": carrierKey(CARRIER_ID, "website_key")
    },
    body: JSON.stringify({
      search: [{ trackingId: code, sequenceId: 1, eventSortOrder: "d" }],
      language: "en"
    })
  });
  const waf = (response.headers.get("x-amzn-waf-action") ?? "").toLowerCase();
  if ((response.status === 202 || response.status === 405) && /captcha|challenge/.test(waf)) {
    throw new CaptchaError("Purolator's edge put a bot challenge in front of the lookup.");
  }
  if (response.status === 404 || response.status === 410) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`Purolator answered HTTP ${response.status}.`);
  }
  const payload = parseJsonBody(response.body);
  if (!isObject(payload)) {
    throw new UnexpectedResponseError("Purolator answered without a JSON object.");
  }
  const searchStatus = text(asObject(asList(payload["searchResult"])[0])["status"]);
  if (searchStatus === "NOT FOUND") {
    return null;
  }
  if (searchStatus !== "FOUND") {
    throw new UnexpectedResponseError("Purolator answered an unexpected search result.");
  }
  return asList(payload["shipment"]).length === 0 ? null : payload;
}
function pick(list, index) {
  const at = typeof index === "number" && Number.isInteger(index) && index >= 0 ? index : 0;
  return asObject(asList(list)[at]);
}
function readWeight(shipment) {
  const weight = asObject(asObject(shipment["details"])["weight"]);
  const value = num(weight["value"], { strings: false });
  if (shipment["pieceTotalCount"] !== 1 || weight["unit"] !== "LB" || value === null) {
    return null;
  }
  return weightKg(value, "lb", { digits: 3, positive: false });
}
function toSnapshot(raw, code, report) {
  const result = asObject(asList(raw["searchResult"])[0]);
  const shipment = pick(raw["shipment"], result["shipmentIndex"]);
  const pkg = pick(shipment["package"], result["packageIndex"]);
  const events = asList(pkg["events"]).filter(isObject);
  const last = events[0] ?? asObject(pkg["lastEvent"]);
  const fallbackZone = events.map(zoneOf).find((zone2) => zone2 !== null) ?? DEFAULT_ZONE;
  const zone = zoneOf(last) ?? fallbackZone;
  const delivered = text(asObject(pkg["status"])["code"]) === "DEL" || text(asObject(shipment["status"])["code"]) === "DEL";
  const eventCode = text(last["code"]);
  const status = delivered ? "delivered" : ruleStatus(CARRIER_ID, eventCode, report);
  const history = newestFirst(
    events.flatMap((event) => {
      const at = localTime(event["dateTime"], zoneOf(event) ?? fallbackZone);
      const rawStatus = text(event["description"]) ?? text(event["code"]);
      return at === null || rawStatus === null ? [] : [{ at, rawStatus, status: ruleStatus(CARRIER_ID, text(event["code"])), location: null }];
    })
  ).slice(0, HISTORY_LIMIT);
  const barcode = text(raw["trackingNumber"]) ?? text(pkg["pin"]) ?? code;
  const deliveryAt = asObject(asObject(pkg["details"])["deliveryDetails"])["deliveryDateTime"];
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(last["description"]) ?? text(asObject(pkg["status"])["description"]) ?? eventCode,
    delivered,
    deliveredAt: delivered ? localTime(deliveryAt ?? last["dateTime"], zone) : null,
    expectedFrom: delivered ? null : localTime(pkg["estimatedDeliveryDate"], zone),
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    weightKg: readWeight(shipment),
    history,
    raw
  });
}
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code");
  return trackEach(barcodes, { plausible: PLAUSIBLE }, async (code) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, code, report);
  });
}
var purolator = defineCarrier({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema: z.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 1e4, burst: 1 }, "*": { intervalMs: 1e4, burst: 1 } },
    userAgent: {
      value: carrierKey(CARRIER_ID, "browser_user_agent"),
      reason: "Purolator's CDN refuses requests that do not carry a browser User-Agent."
    }
  },
  track
});

// purolator.entry.ts
var values = Object.values(purolator_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/purolator/index.ts must export one provider");
}
var purolator_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  purolator_entry_default as default
};
