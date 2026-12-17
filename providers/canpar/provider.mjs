// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/canpar/index.ts
var canpar_exports = {};
__export(canpar_exports, {
  canpar: () => canpar
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var dayWindow2 = server.dayWindow;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var isObject2 = server.isObject;
var joinParts2 = server.joinParts;
var newestFirst2 = server.newestFirst;
var parseLocal2 = server.parseLocal;
var requestJson2 = server.requestJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/canpar/index.ts
var CARRIER_ID = "canpar";
var HOST = "canship.canpar.com";
var PLAUSIBLE = carrierPattern2("canpar");
var ZONE = "America/Toronto";
function safeRaw(raw) {
  const keep = [
    "status",
    "status_description_en",
    "delivered",
    "shipping_date",
    "estimated_delivery_date"
  ];
  const events = asArray2(raw["events"]).map((entry) => {
    const event = asObject2(entry);
    return {
      code: event["code"],
      code_description_en: event["code_description_en"],
      local_date_time: event["local_date_time"]
    };
  });
  return {
    ...Object.fromEntries(keep.filter((key) => key in raw).map((key) => [key, raw[key]])),
    events
  };
}
async function lookUp(http, code) {
  const body = await requestJson2(
    http,
    new URL(`https://${HOST}/api/CanparAddons/trackByBarcodeV2`),
    "Canpar tracking",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ barcode: code, track_shipment: true })
    }
  );
  if (!isObject2(body) || body["error"] !== null && body["error"] !== void 0) {
    throw new UnexpectedResponseError("Canpar tracking refused the lookup.");
  }
  const result = asArray2(body["result"]);
  if (Array.isArray(body["result"]) && result.length === 0) {
    return null;
  }
  const [parcel] = result;
  if (result.length !== 1 || !isObject2(parcel)) {
    throw new UnexpectedResponseError("Canpar tracking answered with an unexpected envelope.");
  }
  return parcel;
}
function history(raw) {
  const events = [];
  for (const entry of asArray2(raw["events"])) {
    const event = asObject2(entry);
    const at = parseLocal2(event["local_date_time"], ZONE);
    const code = text(event["code"]);
    const rawStatus = text(event["code_description_en"]) ?? code;
    if (at !== null && rawStatus !== null) {
      events.push({ at, rawStatus, status: ruleStatus2(CARRIER_ID, code), location: null });
    }
  }
  return newestFirst2(events);
}
function toSnapshot(raw, code, report) {
  const newest = asObject2(asArray2(raw["events"])[0]);
  const eventCode = text(newest["code"]);
  const summary = text(raw["status"]);
  const status = eventCode !== null ? ruleStatus2(CARRIER_ID, eventCode, report) : ruleStatus2(CARRIER_ID, summary === null ? null : `summary:${summary}`, report);
  const delivered = raw["delivered"] === true && status === "delivered";
  const address = asObject2(newest["address"]);
  const window = delivered || status === "returning" ? null : dayWindow2(text(raw["estimated_delivery_date"]), ZONE);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: code,
    externalRef: echoRef2(text(raw["barcode"]), code),
    status,
    rawStatus: text(newest["code_description_en"]) ?? eventCode ?? text(raw["status_description_en"]),
    delivered,
    deliveredAt: delivered ? parseLocal2(newest["local_date_time"], ZONE) : null,
    expectedFrom: window?.from ?? null,
    expectedTo: window?.to ?? null,
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" ? joinParts2(text(address["city"]), text(address["province"])) : null,
    url: rulesTrackingUrl2(CARRIER_ID, code),
    history: history(raw),
    raw: safeRaw(raw)
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code", { once: false });
  return trackEach2(barcodes, PLAUSIBLE, async (code) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, code, report);
  });
}
var canpar = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// canpar.entry.ts
var values = Object.values(canpar_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/canpar/index.ts must export one provider");
}
var canpar_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  canpar_entry_default as default
};
