// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/la_poste/index.ts
var la_poste_exports = {};
__export(la_poste_exports, {
  laposte: () => laposte
});
import { z } from "zod";
import {
  carrierPattern,
  carrierKey,
  defineCarrier,
  expectStatus,
  isObject as isObject2,
  readJson,
  trackEach,
  TransientError,
  unknownReporter,
  UnexpectedResponseError
} from "open-parcels/provider";

// providers/la_poste/parse.ts
import {
  asObject,
  rulesStatus,
  isObject,
  isoTime as kitIsoTime,
  snapshot,
  text as anyText,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "la_poste";
var text = (value) => anyText(value, { numbers: false });
var isoTime = (value) => kitIsoTime(value, { naive: { zone: "Europe/Paris" }, epoch: "ms" });
function mapCode(product, code) {
  if (code === null || product !== "colissimo" && product !== "chronopost") {
    return null;
  }
  return rulesStatus(CARRIER_ID, { code: `${product}:${code}` })?.status ?? null;
}
function eventCode(product, event) {
  return (product === "colissimo" ? text(event["group"]) : text(event["code"])) ?? text(event["statusCode"]);
}
function currentCode(product, events, raw) {
  const newest = events[0] ?? {};
  if (product === "colissimo") {
    return text(asObject(raw["currentState"])["code"]) ?? text(newest["group"]);
  }
  const codes = events.map((e) => text(e["code"]));
  const statuses = codes.map((code) => mapCode(product, code));
  const returned = codes.find((_, index) => statuses[index] === "returning");
  return returned !== void 0 && !statuses.includes("delivered") ? returned : text(newest["code"]);
}
function toSnapshot(raw, barcode, report) {
  const product = (text(raw["product"]) ?? "").toLowerCase();
  const events = (Array.isArray(raw["event"]) ? raw["event"].filter(isObject) : []).sort(
    (a, b) => (Date.parse(String(b["date"])) || 0) - (Date.parse(String(a["date"])) || 0)
  );
  const code = currentCode(product, events, raw);
  const unmapped = /* @__PURE__ */ new Set();
  if (code !== null && mapCode(product, code) === null) {
    unmapped.add(code);
  }
  const history = [];
  for (const event of events) {
    const at = isoTime(event["date"] ?? event["timestamp"]);
    const eCode = eventCode(product, event);
    if (eCode !== null && mapCode(product, eCode) === null) {
      unmapped.add(eCode);
    }
    const rawStatus = text(event["label"]) ?? text(event["description"]) ?? eCode;
    if (at !== null && rawStatus !== null) {
      history.push({ at, rawStatus, status: mapCode(product, eCode), location: null });
    }
  }
  unmapped.forEach(report);
  const status = mapCode(product, code);
  const delivered = status === "delivered";
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(asObject(raw["currentState"])["shortLabel"]) ?? text(events[0]?.["label"]) ?? code,
    delivered,
    deliveredAt: delivered ? isoTime(raw["deliveryDate"]) : null,
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    sender: text(asObject(raw["contextData"])["merchantName"]),
    history,
    raw
  });
}

// providers/la_poste/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // S10 (FR)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>FR)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/la_poste/index.ts
var API_HOST = "www.laposte.fr";
var BARCODE_PATTERN = carrierPattern("la_poste");
var NOT_FOUND = /* @__PURE__ */ new Set([104, 105, 404]);
async function lookUp(http, barcode) {
  const url = new URL(
    `https://${API_HOST}/ssu/sun/back/suivi-unifie/${encodeURIComponent(barcode)}`
  );
  url.searchParams.set("lang", "fr");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  expectStatus(response, "La Poste", 200);
  const payload = readJson(response, "La Poste");
  if (!Array.isArray(payload)) {
    throw new UnexpectedResponseError("La Poste did not answer with a list.");
  }
  if (payload.length === 0) {
    return null;
  }
  const envelope = payload[0];
  if (payload.length !== 1 || !isObject2(envelope)) {
    throw new UnexpectedResponseError("La Poste answered with an unexpected list.");
  }
  const returnCode = envelope["returnCode"];
  if (typeof returnCode === "number" && NOT_FOUND.has(returnCode)) {
    return null;
  }
  if (returnCode !== 200) {
    throw new TransientError(`La Poste answered return code ${String(returnCode)}.`);
  }
  const shipment = envelope["shipment"];
  if (!isObject2(shipment)) {
    throw new UnexpectedResponseError("La Poste reported success without a shipment.");
  }
  return shipment;
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code", { once: false });
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : toSnapshot(raw, barcode, report);
  });
}
var laposte = defineCarrier({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [API_HOST]: { intervalMs: 6e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    },
    userAgent: {
      value: carrierKey(CARRIER_ID, "user_agent"),
      reason: "The tracking endpoint turns away unrecognised client User-Agents."
    }
  },
  track
});

// la_poste.entry.ts
var values = Object.values(la_poste_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/la_poste/index.ts must export one provider");
}
var la_poste_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  la_poste_entry_default as default
};
