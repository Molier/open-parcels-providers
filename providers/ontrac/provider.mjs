// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/ontrac/index.ts
var ontrac_exports = {};
__export(ontrac_exports, {
  ontrac: () => ontrac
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
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var num = server.num;
var readJson2 = server.readJson;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/ontrac/shared.ts
var CARRIER_ID = "ontrac";
var TRACKING_HOST = "webtrack.ontrac.com";
var text3 = (value) => text(value, { numbers: false });
var num3 = (value) => num(value, { strings: false });
var isoTime3 = (value) => isoTime2(value, { naive: "utc", keepFraction: true });
function mapCode(code) {
  return ruleStatus2(CARRIER_ID, code);
}
function publicUrl(barcode) {
  return rulesTrackingUrl2(CARRIER_ID, barcode, "en");
}

// providers/ontrac/tracking.ts
var BARCODE_PATTERN = carrierPattern2("ontrac");
var PERSONAL_KEYS = /* @__PURE__ */ new Set([
  "Consignee",
  "SignatureImageString",
  "SignatureImageFormat",
  "PodText"
]);
async function lookUp(http, barcode) {
  const url = new URL(
    `https://${TRACKING_HOST}/PackageServices/tracking/${encodeURIComponent(barcode)}`
  );
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status === 404) {
    const problem = asObject2(readJson2(response, "OnTrac tracking"));
    if (problem["Title"] === "Not Found" || problem["Status"] === 404) {
      return null;
    }
    throw new UnexpectedResponseError("OnTrac answered 404 with an unexpected body.");
  }
  if (response.status !== 200) {
    throw new TransientError(`OnTrac tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "OnTrac tracking");
  const packages = payload["Packages"];
  if (!Array.isArray(packages) || packages.length === 0) {
    return null;
  }
  const first = packages[0];
  if (!isObject2(first)) {
    throw new UnexpectedResponseError("OnTrac listed something that is not a package.");
  }
  return first;
}
function readEvents(raw, report) {
  const list = Array.isArray(raw["Events"]) ? raw["Events"] : [];
  const events = [];
  for (const entry of list) {
    const event = asObject2(entry);
    const at = isoTime3(event["UtcEventDateTime"]);
    const code = text3(event["EventCode"]);
    if (at === null || code === null) {
      continue;
    }
    const status = mapCode(code);
    if (status === null) {
      report(code);
    }
    events.push({ at, rawStatus: code, status, location: text3(event["City"]) });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function readWeight(raw) {
  const weight = num3(raw["Weight"]);
  if (weight === null) {
    return null;
  }
  const unit = text3(raw["WeightUnits"]);
  if (unit === "lbs") {
    return weightKg(weight, "lb", { digits: 2, positive: false });
  }
  return unit === "kg" ? weightKg(weight, "kg", { digits: 2, positive: false }) : null;
}
function trackingSnapshot(raw, barcode, report) {
  const seen = /* @__PURE__ */ new Set();
  const reportOnce = (code) => {
    if (!seen.has(code)) {
      seen.add(code);
      report(code);
    }
  };
  const history = readEvents(raw, reportOnce);
  const latest = history[0];
  const status = latest?.status ?? null;
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(text3(raw["Tracking"]), barcode),
    status,
    rawStatus: latest?.rawStatus ?? null,
    delivered,
    deliveredAt: delivered ? isoTime3(raw["UtcDeliveryDateTime"]) : null,
    expectedTo: delivered ? null : isoTime3(raw["UtcExpectedDeliveryDateTime"]),
    url: publicUrl(barcode),
    weightKg: readWeight(raw),
    history,
    raw: withoutPersonalData(raw)
  });
}
function withoutPersonalData(raw) {
  return Object.fromEntries(Object.entries(raw).filter(([key]) => !PERSONAL_KEYS.has(key)));
}

// providers/ontrac/check-digits.ts
var FORMATS = [
  // OnTrac
  {
    pattern: /^C(?<SerialNumber>([0-9]){13})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 2,
      reverse: false
    },
    prepend: { when: /^(?!4).+$/u, digits: "4" }
  },
  // OnTrac D
  {
    pattern: /^D(?<SerialNumber>([0-9]){13})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 2,
      reverse: false
    },
    prepend: { when: /^(?!5).+$/u, digits: "5" }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/ontrac/index.ts
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var ontrac = defineCarrier2({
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

// ontrac.entry.ts
var values = Object.values(ontrac_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/ontrac/index.ts must export one provider");
}
var ontrac_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  ontrac_entry_default as default
};
