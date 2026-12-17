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
import { z } from "zod";
import { defineCarrier, trackEach } from "open-parcels/provider";

// providers/ontrac/shared.ts
import {
  isoTime as kitIsoTime,
  num as kitNum,
  ruleStatus,
  rulesTrackingUrl,
  text as kitText
} from "open-parcels/provider";
import { asObject, isObject } from "open-parcels/provider";
var CARRIER_ID = "ontrac";
var TRACKING_HOST = "webtrack.ontrac.com";
var text = (value) => kitText(value, { numbers: false });
var num = (value) => kitNum(value, { strings: false });
var isoTime = (value) => kitIsoTime(value, { naive: "utc", keepFraction: true });
function mapCode(code) {
  return ruleStatus(CARRIER_ID, code);
}
function publicUrl(barcode) {
  return rulesTrackingUrl(CARRIER_ID, barcode, "en");
}

// providers/ontrac/tracking.ts
import {
  carrierPattern,
  readJson,
  readObject,
  snapshot,
  TransientError,
  UnexpectedResponseError,
  weightKg,
  echoRef
} from "open-parcels/provider";
var BARCODE_PATTERN = carrierPattern("ontrac");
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
    const problem = asObject(readJson(response, "OnTrac tracking"));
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
  if (!isObject(first)) {
    throw new UnexpectedResponseError("OnTrac listed something that is not a package.");
  }
  return first;
}
function readEvents(raw, report) {
  const list = Array.isArray(raw["Events"]) ? raw["Events"] : [];
  const events = [];
  for (const entry of list) {
    const event = asObject(entry);
    const at = isoTime(event["UtcEventDateTime"]);
    const code = text(event["EventCode"]);
    if (at === null || code === null) {
      continue;
    }
    const status = mapCode(code);
    if (status === null) {
      report(code);
    }
    events.push({ at, rawStatus: code, status, location: text(event["City"]) });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function readWeight(raw) {
  const weight = num(raw["Weight"]);
  if (weight === null) {
    return null;
  }
  const unit = text(raw["WeightUnits"]);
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
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef(text(raw["Tracking"]), barcode),
    status,
    rawStatus: latest?.rawStatus ?? null,
    delivered,
    deliveredAt: delivered ? isoTime(raw["UtcDeliveryDateTime"]) : null,
    expectedTo: delivered ? null : isoTime(raw["UtcExpectedDeliveryDateTime"]),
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
import { checkDigits } from "open-parcels/provider";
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
  return checkDigits(number, FORMATS);
}

// providers/ontrac/index.ts
var configSchema = z.looseObject({});
var secretSchema = z.null();
function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var ontrac = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/ontrac/index.ts must export one provider");
}
var ontrac_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  ontrac_entry_default as default
};
