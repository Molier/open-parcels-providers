// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/correos/index.ts
var correos_exports = {};
__export(correos_exports, {
  correos: () => correos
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
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var newestFirst2 = server.newestFirst;
var num = server.num;
var parseLocal2 = server.parseLocal;
var requestJson2 = server.requestJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/correos/check-digits.ts
var FORMATS = [
  // S10 (ES)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>ES)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/correos/index.ts
var CARRIER_ID = "correos";
var HOST = "localizador.correos.es";
var ZONE = "Europe/Madrid";
var PLAUSIBLE = carrierPattern2("correos");
async function lookUp(http, code) {
  const url = new URL(
    `https://${HOST}/canonico/eventos_envio_servicio/${encodeURIComponent(code)}`
  );
  for (const [key, value] of Object.entries({
    codAplicacion: carrierKey2(CARRIER_ID, "application_code"),
    codCanal: carrierKey2(CARRIER_ID, "channel_code"),
    codIdioma: "ES",
    indUltEvento: "N"
  })) {
    url.searchParams.set(key, value);
  }
  const body = await requestJson2(http, url, "Correos tracking");
  const envelope = Array.isArray(body) ? body[0] : body;
  const error = asObject2(asObject2(envelope)["error"]);
  if (!isObject2(envelope) || error["codError"] === void 0 || error["codError"] === null) {
    throw new UnexpectedResponseError("Correos answered without a shipment envelope.");
  }
  const errorCode = text(error["codError"]);
  if (errorCode === "0") {
    return envelope;
  }
  if (errorCode !== null && NOT_FOUND_CODES.has(errorCode)) {
    return null;
  }
  throw new UnexpectedResponseError("Correos answered with an error it does not explain.");
}
var NOT_FOUND_CODES = /* @__PURE__ */ new Set(["1"]);
function eventTime(event) {
  const date = text(event["fecEvento"]);
  return date === null ? null : parseLocal2(`${date} ${text(event["horEvento"]) ?? "00:00:00"}`, ZONE, "DMY");
}
function toSnapshot(raw, code, report) {
  const events = asArray2(raw["eventos"]).filter(isObject2);
  const latest = events.at(-1);
  const latestCode = latest === void 0 ? null : text(latest["codEvento"]);
  const status = ruleStatus2(CARRIER_ID, latestCode, report);
  const delivered = status === "delivered";
  const history = events.flatMap((event) => {
    const at = eventTime(event);
    const eventCode = text(event["codEvento"]);
    const rawStatus = text(event["desTextoResumen"]) ?? eventCode;
    return at === null || rawStatus === null ? [] : [{ at, rawStatus, status: ruleStatus2(CARRIER_ID, eventCode), location: null }];
  });
  const grams = num(raw["peso"], { decimalComma: true });
  const barcode = text(raw["codEnvio"]) ?? code;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: latest === void 0 ? null : text(latest["desTextoResumen"]) ?? latestCode,
    delivered,
    deliveredAt: delivered && latest !== void 0 ? eventTime(latest) : null,
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" ? text(raw["nom_codired"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    weightKg: weightKg(grams, "g"),
    history: newestFirst2(history),
    raw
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
var correos = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// correos.entry.ts
var values = Object.values(correos_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/correos/index.ts must export one provider");
}
var correos_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  correos_entry_default as default
};
