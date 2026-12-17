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
import { z } from "zod";
import {
  carrierPattern,
  asArray,
  asObject,
  dayWindow,
  defineCarrier,
  echoRef,
  isObject,
  joinParts,
  newestFirst,
  parseLocal,
  requestJson,
  ruleStatus,
  rulesTrackingUrl,
  snapshot,
  text,
  trackEach,
  UnexpectedResponseError,
  unknownReporter
} from "open-parcels/provider";
var CARRIER_ID = "canpar";
var HOST = "canship.canpar.com";
var PLAUSIBLE = carrierPattern("canpar");
var ZONE = "America/Toronto";
function safeRaw(raw) {
  const keep = [
    "status",
    "status_description_en",
    "delivered",
    "shipping_date",
    "estimated_delivery_date"
  ];
  const events = asArray(raw["events"]).map((entry) => {
    const event = asObject(entry);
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
  const body = await requestJson(
    http,
    new URL(`https://${HOST}/api/CanparAddons/trackByBarcodeV2`),
    "Canpar tracking",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ barcode: code, track_shipment: true })
    }
  );
  if (!isObject(body) || body["error"] !== null && body["error"] !== void 0) {
    throw new UnexpectedResponseError("Canpar tracking refused the lookup.");
  }
  const result = asArray(body["result"]);
  if (Array.isArray(body["result"]) && result.length === 0) {
    return null;
  }
  const [parcel] = result;
  if (result.length !== 1 || !isObject(parcel)) {
    throw new UnexpectedResponseError("Canpar tracking answered with an unexpected envelope.");
  }
  return parcel;
}
function history(raw) {
  const events = [];
  for (const entry of asArray(raw["events"])) {
    const event = asObject(entry);
    const at = parseLocal(event["local_date_time"], ZONE);
    const code = text(event["code"]);
    const rawStatus = text(event["code_description_en"]) ?? code;
    if (at !== null && rawStatus !== null) {
      events.push({ at, rawStatus, status: ruleStatus(CARRIER_ID, code), location: null });
    }
  }
  return newestFirst(events);
}
function toSnapshot(raw, code, report) {
  const newest = asObject(asArray(raw["events"])[0]);
  const eventCode = text(newest["code"]);
  const summary = text(raw["status"]);
  const status = eventCode !== null ? ruleStatus(CARRIER_ID, eventCode, report) : ruleStatus(CARRIER_ID, summary === null ? null : `summary:${summary}`, report);
  const delivered = raw["delivered"] === true && status === "delivered";
  const address = asObject(newest["address"]);
  const window = delivered || status === "returning" ? null : dayWindow(text(raw["estimated_delivery_date"]), ZONE);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    externalRef: echoRef(text(raw["barcode"]), code),
    status,
    rawStatus: text(newest["code_description_en"]) ?? eventCode ?? text(raw["status_description_en"]),
    delivered,
    deliveredAt: delivered ? parseLocal(newest["local_date_time"], ZONE) : null,
    expectedFrom: window?.from ?? null,
    expectedTo: window?.to ?? null,
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" ? joinParts(text(address["city"]), text(address["province"])) : null,
    url: rulesTrackingUrl(CARRIER_ID, code),
    history: history(raw),
    raw: safeRaw(raw)
  });
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code", { once: false });
  return trackEach(barcodes, PLAUSIBLE, async (code) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, code, report);
  });
}
var canpar = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/canpar/index.ts must export one provider");
}
var canpar_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  canpar_entry_default as default
};
