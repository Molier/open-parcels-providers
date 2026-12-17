// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/magyar_posta/index.ts
var magyar_posta_exports = {};
__export(magyar_posta_exports, {
  magyarPosta: () => magyarPosta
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
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var readObject = server.readObject;
var rulesStatus2 = server.rulesStatus;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var zonedIso2 = server.zonedIso;

// providers/magyar_posta/tracking.ts
var CARRIER_ID = "magyar_posta";
var TRACKING_HOST = "posta.hu";
var TIME_ZONE = "Europe/Budapest";
var DELIVERY_CATEGORY = "4";
var DELIVERED_CATEGORY = "5";
var BARCODE_PATTERN = carrierPattern2("magyar_posta");
async function lookUp(http, barcode) {
  const url = new URL(`https://${TRACKING_HOST}/szolgaltatasok/PostaWeb/TrackingInfo`);
  url.searchParams.set("ragszam", barcode);
  url.searchParams.set("language", "1");
  url.searchParams.set("registered", "true");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  expectStatus2(response, "Magyar Posta tracking", 200);
  const payload = readObject(response, "Magyar Posta tracking");
  const values2 = Object.values(payload);
  const rows = payload[barcode] ?? (values2.length === 1 ? values2[0] : null);
  if (rows === null || rows === void 0) {
    return null;
  }
  if (!Array.isArray(rows)) {
    throw new UnexpectedResponseError("Magyar Posta scan rows are not a list.");
  }
  const objects3 = rows.filter(isObject2);
  return objects3.length === 0 ? null : objects3;
}
function uniqueRows(rows) {
  const seen = /* @__PURE__ */ new Set();
  return rows.filter((row) => {
    const moment = `${text(row["tranzakcioValodiDatum"]) ?? ""} ${text(row["tranzakcioValodiIdopont"]) ?? ""}`;
    const category = text(row["tranzakcioKategoriaKod"]);
    const key = category === DELIVERED_CATEGORY ? moment : [
      moment,
      category,
      text(row["tranzakcioAzon"]),
      text(row["tranzakcioTipusLeirasSimple"])
    ].join("|");
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
function mapRow(row, report) {
  const category = text(row["tranzakcioKategoriaKod"]);
  if (category === null) {
    return null;
  }
  const detail = text(row["tranzakcioAzon"]) ?? "";
  const mapped = rulesStatus2(CARRIER_ID, {
    fields: { category, ...detail === "" ? {} : { detail } }
  });
  if (category === DELIVERY_CATEGORY && mapped?.confirmed === false) {
    report("delivery_detail", detail === "" ? "(empty)" : detail);
  }
  if (mapped === null) {
    report("category", category);
    return null;
  }
  return mapped.status;
}
function rowTime(row) {
  const epoch3 = row["time"];
  if (typeof epoch3 === "number" && Number.isFinite(epoch3)) {
    return new Date(epoch3).toISOString();
  }
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(text(row["tranzakcioValodiDatum"]) ?? "");
  if (date === null) {
    return null;
  }
  const clock = /^(\d{2}):(\d{2}):(\d{2})$/.exec(
    text(row["tranzakcioValodiIdopont"]) ?? "00:00:00"
  );
  return zonedIso2(
    {
      year: Number(date[1]),
      month: Number(date[2]),
      day: Number(date[3]),
      hour: Number(clock?.[1] ?? 0),
      minute: Number(clock?.[2] ?? 0),
      second: Number(clock?.[3] ?? 0)
    },
    TIME_ZONE
  );
}
function office(row) {
  return text(row["postaNev"])?.split("|")[0]?.trim() ?? null;
}
function readWeight(rows) {
  for (const row of rows) {
    const grams = text(row["suly"]);
    if (grams !== null && /^\d+$/.test(grams)) {
      return weightKg(Number(grams), "g", { positive: false });
    }
  }
  return null;
}
function trackingSnapshot(barcode, rawRows, report) {
  const rows = uniqueRows(rawRows);
  const mapped = rows.map((row) => ({ row, status: mapRow(row, report) }));
  const current = mapped.find((entry) => entry.status !== null);
  const status = current?.status ?? null;
  const newest = rows[0];
  const history = [];
  for (const { row, status: rowStatus } of mapped) {
    const at = rowTime(row);
    const rawStatus = text(row["tranzakcioTipusLeirasSimple"]) ?? text(row["tranzakcioKategoriaKod"]);
    if (at !== null && rawStatus !== null) {
      history.push({ at, rawStatus, status: rowStatus, location: office(row) });
    }
  }
  history.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: newest === void 0 ? null : text(newest["tranzakcioTipusLeirasSimple"]) ?? text(newest["tranzakcioKategoriaKod"]),
    delivered,
    deliveredAt: delivered && current !== void 0 ? rowTime(current.row) : null,
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" && current !== void 0 ? office(current.row) : null,
    weightKg: readWeight(rows),
    history,
    raw: { rows: rawRows }
  });
}

// providers/magyar_posta/check-digits.ts
var FORMATS = [
  // S10 (HU)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>HU)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/magyar_posta/index.ts
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function track(context, barcodes) {
  const report = (kind, key) => {
    context.reportUnknown(kind, key);
  };
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const rows = await lookUp(context.http, barcode);
    return rows === null ? null : trackingSnapshot(barcode, rows, report);
  });
}
var magyarPosta = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// magyar_posta.entry.ts
var values = Object.values(magyar_posta_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/magyar_posta/index.ts must export one provider");
}
var magyar_posta_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  magyar_posta_entry_default as default
};
