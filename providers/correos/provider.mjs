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
import { z } from "zod";
import {
  carrierKey,
  carrierPattern,
  asArray,
  asObject,
  defineCarrier,
  isObject,
  newestFirst,
  num,
  parseLocal,
  requestJson,
  ruleStatus,
  snapshot,
  text,
  trackEach,
  UnexpectedResponseError,
  unknownReporter,
  weightKg,
  rulesTrackingUrl
} from "open-parcels/provider";

// providers/correos/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // S10 (ES)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>ES)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/correos/index.ts
var CARRIER_ID = "correos";
var HOST = "localizador.correos.es";
var ZONE = "Europe/Madrid";
var PLAUSIBLE = carrierPattern("correos");
async function lookUp(http, code) {
  const url = new URL(
    `https://${HOST}/canonico/eventos_envio_servicio/${encodeURIComponent(code)}`
  );
  for (const [key, value] of Object.entries({
    codAplicacion: carrierKey(CARRIER_ID, "application_code"),
    codCanal: carrierKey(CARRIER_ID, "channel_code"),
    codIdioma: "ES",
    indUltEvento: "N"
  })) {
    url.searchParams.set(key, value);
  }
  const body = await requestJson(http, url, "Correos tracking");
  const envelope = Array.isArray(body) ? body[0] : body;
  const error = asObject(asObject(envelope)["error"]);
  if (!isObject(envelope) || error["codError"] === void 0 || error["codError"] === null) {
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
  return date === null ? null : parseLocal(`${date} ${text(event["horEvento"]) ?? "00:00:00"}`, ZONE, "DMY");
}
function toSnapshot(raw, code, report) {
  const events = asArray(raw["eventos"]).filter(isObject);
  const latest = events.at(-1);
  const latestCode = latest === void 0 ? null : text(latest["codEvento"]);
  const status = ruleStatus(CARRIER_ID, latestCode, report);
  const delivered = status === "delivered";
  const history = events.flatMap((event) => {
    const at = eventTime(event);
    const eventCode = text(event["codEvento"]);
    const rawStatus = text(event["desTextoResumen"]) ?? eventCode;
    return at === null || rawStatus === null ? [] : [{ at, rawStatus, status: ruleStatus(CARRIER_ID, eventCode), location: null }];
  });
  const grams = num(raw["peso"], { decimalComma: true });
  const barcode = text(raw["codEnvio"]) ?? code;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: latest === void 0 ? null : text(latest["desTextoResumen"]) ?? latestCode,
    delivered,
    deliveredAt: delivered && latest !== void 0 ? eventTime(latest) : null,
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" ? text(raw["nom_codired"]) : null,
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    weightKg: weightKg(grams, "g"),
    history: newestFirst(history),
    raw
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
var correos = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/correos/index.ts must export one provider");
}
var correos_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  correos_entry_default as default
};
