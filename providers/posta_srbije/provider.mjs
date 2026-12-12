// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/posta_srbije/index.ts
var posta_srbije_exports = {};
__export(posta_srbije_exports, {
  postaSrbije: () => postaSrbije
});
import { randomUUID } from "node:crypto";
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
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var parseJsonBody2 = server.parseJsonBody;
var ruleStatus2 = server.ruleStatus;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/posta_srbije/check-digits.ts
var FORMATS = [
  // S10 (RS)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>RS)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/posta_srbije/index.ts
var CARRIER_ID = "posta_srbije";
var HOST = "api.posta.rs";
var PLAUSIBLE = carrierPattern2(CARRIER_ID);
var HISTORY_LIMIT = 20;
var RESULT_FOUND = 0;
var RESULT_NOT_FOUND = 1;
var NOT_FOUND_NOTICES = /* @__PURE__ */ new Set([
  "postal item not found. please check the accuracy of the number you entered.",
  "pošiljka nije pronađena. proverite ispravnost unetog broja."
]);
var configSchema = z2.looseObject({});
function requestBody(code) {
  const client = {
    Username: carrierKey2(CARRIER_ID, "app_client_id"),
    ["Password"]: carrierKey2(CARRIER_ID, "app_client_key"),
    Jezik: "ENG",
    IdTipUredjaja: 3
  };
  return JSON.stringify({
    TipSerijalizacije: 2,
    StrKlijent: JSON.stringify(client),
    Servis: 111,
    IdVrstaTranskacije: 63,
    IdTransakcija: randomUUID(),
    StrIn: JSON.stringify({ VrstaUsluge: 1, EksterniBroj: "", PrijemniBroj: code })
  });
}
function notice(value) {
  const parsed = typeof value === "string" ? parseJsonBody2(value) ?? value : value;
  if (typeof parsed === "string") {
    return parsed;
  }
  const entry = isObject2(parsed) ? parsed : {};
  return text(entry["PorukaKorisnik"]) ?? text(entry["Poruka"]) ?? "";
}
async function lookUp(http, code) {
  const response = await http.request(new URL(`https://${HOST}/paketi`), {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json; charset=utf-8" },
    body: requestBody(code),
    maxBytes: 512 * 1024
  });
  if (response.status !== 200) {
    throw new TransientError(`Pošta Srbije answered HTTP ${response.status}.`);
  }
  const payload = parseJsonBody2(response.body);
  if (!isObject2(payload)) {
    throw new UnexpectedResponseError("Pošta Srbije answered without a JSON object.");
  }
  const result = payload["Rezultat"];
  if (result === RESULT_NOT_FOUND) {
    if (NOT_FOUND_NOTICES.has(notice(payload["StrRezultat"]).trim().toLowerCase())) {
      return null;
    }
    throw new UnexpectedResponseError("Pošta Srbije answered an unknown notice.");
  }
  if (result !== RESULT_FOUND) {
    throw new UnexpectedResponseError(`Pošta Srbije answered result ${String(result)}.`);
  }
  const outRaw = payload["StrOut"];
  const out = typeof outRaw === "string" ? parseJsonBody2(outRaw) : outRaw;
  const events = isObject2(out) ? out["Kretanja"] : void 0;
  if (!Array.isArray(events)) {
    throw new UnexpectedResponseError("Pošta Srbije answered without an event list.");
  }
  const scans = events.filter(isObject2);
  if (scans.some((event) => text(event["PrijemniBroj"])?.toUpperCase() !== code)) {
    throw new UnexpectedResponseError("Pošta Srbije answered about another number.");
  }
  return scans.length === 0 ? null : scans;
}
var COUNTRY_ZONES = {
  AT: "Europe/Vienna",
  BA: "Europe/Sarajevo",
  BE: "Europe/Brussels",
  BG: "Europe/Sofia",
  CH: "Europe/Zurich",
  CN: "Asia/Shanghai",
  CZ: "Europe/Prague",
  DE: "Europe/Berlin",
  DK: "Europe/Copenhagen",
  ES: "Europe/Madrid",
  FI: "Europe/Helsinki",
  FR: "Europe/Paris",
  GB: "Europe/London",
  GR: "Europe/Athens",
  HR: "Europe/Zagreb",
  HU: "Europe/Budapest",
  IE: "Europe/Dublin",
  IT: "Europe/Rome",
  JP: "Asia/Tokyo",
  ME: "Europe/Podgorica",
  MK: "Europe/Skopje",
  NL: "Europe/Amsterdam",
  NO: "Europe/Oslo",
  PL: "Europe/Warsaw",
  PT: "Europe/Lisbon",
  RO: "Europe/Bucharest",
  SE: "Europe/Stockholm",
  SI: "Europe/Ljubljana",
  SK: "Europe/Bratislava",
  TR: "Europe/Istanbul"
};
var BELGRADE = "Europe/Belgrade";
function scanTime(event) {
  const place = text(event["Mesto"]) ?? "";
  const foreign = /^([A-Z]{2})-/.exec(place)?.[1];
  const zone = foreign === void 0 ? BELGRADE : COUNTRY_ZONES[foreign] ?? BELGRADE;
  return isoTime2(event["DatumKretanja"], { naive: { zone } });
}
function effectiveCode(event) {
  const parts = (text(event["ApiStatusSifra"]) ?? text(event["StatusSifra"]) ?? "").split(";").map((part) => part.trim()).filter((part) => part !== "");
  const code = parts.find((part) => ruleStatus2(CARRIER_ID, part) !== null) ?? parts[0] ?? null;
  return code === "UR" && event["Retur"] === "D" ? "UO" : code;
}
function toSnapshot(scans, code, report) {
  const unique = scans.filter(
    (event, index) => scans.findIndex((other) => JSON.stringify(other) === JSON.stringify(event)) === index
  );
  const history = unique.flatMap((event) => {
    const at = scanTime(event);
    const scanCode = effectiveCode(event);
    const rawStatus = text(event["Status"]) ?? scanCode;
    return at === null || rawStatus === null ? [] : [{ at, rawStatus, status: ruleStatus2(CARRIER_ID, scanCode, report), location: null }];
  });
  const status = history.find((event) => event.status !== null)?.status ?? null;
  const delivered = status === "delivered";
  const accepted = unique.find((event) => effectiveCode(event) === "PR");
  const grams = typeof accepted?.["Masa"] === "number" ? accepted["Masa"] : null;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: history[0]?.rawStatus ?? null,
    delivered,
    deliveredAt: delivered ? unique.filter((event) => effectiveCode(event) === "UR").map(scanTime).find((at) => at !== null) ?? null : null,
    pickup: status === "at_pickup_point",
    weightKg: weightKg(grams, "g"),
    history: history.slice(0, HISTORY_LIMIT),
    // The signer's name stays out of what is stored.
    raw: {
      Kretanja: unique.map(
        (event) => Object.fromEntries(Object.entries(event).filter(([key]) => key !== "Potpisnik"))
      )
    }
  });
}
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code) => {
    const scans = await lookUp(context.http, code);
    return scans === null ? null : toSnapshot(scans, code, report);
  });
}
var postaSrbije = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// posta_srbije.entry.ts
var values = Object.values(posta_srbije_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/posta_srbije/index.ts must export one provider");
}
var posta_srbije_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  posta_srbije_entry_default as default
};
