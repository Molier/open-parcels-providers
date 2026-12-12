// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/nz_post/index.ts
var nz_post_exports = {};
__export(nz_post_exports, {
  nzPost: () => nzPost
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/nz_post/shared.ts
var CARRIER_ID = "nz_post";
var TRACKING_HOST = "tools.nzpost.co.nz";
var text3 = (value) => text(value, { numbers: false });
var isoTime3 = (value) => isoTime2(value, { naive: { zone: "Pacific/Auckland" }, epoch: "ms" });
function mapStatus2(key) {
  return ruleStatus2(CARRIER_ID, key);
}
function publicUrl(barcode) {
  return rulesTrackingUrl2(CARRIER_ID, barcode);
}

// providers/nz_post/tracking.ts
var BARCODE_PATTERN = carrierPattern2("nz_post");
async function lookUp(http, barcode) {
  const url = new URL(`https://${TRACKING_HOST}/tracking/api/parceltrack/parcels`);
  url.searchParams.set("tracking_reference", barcode);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError(`NZ Post tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "NZ Post tracking");
  const results = payload["results"];
  if (payload["status_code"] === 2 || !Array.isArray(results)) {
    return null;
  }
  const first = results.find(isObject2);
  if (first === void 0) {
    return null;
  }
  const errors = first["errors"];
  if (Array.isArray(errors) ? errors.length > 0 : Boolean(errors)) {
    return null;
  }
  return first;
}
function readEvents(raw) {
  const list = Array.isArray(raw["tracking_events"]) ? raw["tracking_events"] : [];
  const events = [];
  for (const entry of list) {
    if (!isObject2(entry)) {
      continue;
    }
    const at = isoTime3(entry["date_time"]);
    const key = text3(entry["status"]) ?? text3(entry["edifact_code"]);
    if (at !== null && key !== null) {
      events.push({ at, key });
    }
  }
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
function trackingSnapshot(raw, barcode, report) {
  const events = readEvents(raw);
  const reported = /* @__PURE__ */ new Set();
  const map = (key) => {
    const status2 = mapStatus2(key);
    if (status2 === null && !reported.has(key)) {
      reported.add(key);
      report(key);
    }
    return status2;
  };
  const history = events.map((event) => ({
    at: event.at,
    rawStatus: event.key,
    status: map(event.key),
    location: null
  })).reverse();
  const latest = history[0];
  const status = latest?.status ?? null;
  const delivered = status === "delivered";
  const code = text3(raw["tracking_reference"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    // Filed under the code tracked; the carrier's own number (a re-label) is only a reference.
    trackingNumber: barcode,
    externalRef: echoRef2(code, barcode),
    status,
    rawStatus: latest?.rawStatus ?? null,
    delivered,
    deliveredAt: delivered ? history.find((e) => e.status === "delivered")?.at ?? null : null,
    url: publicUrl(code),
    history,
    // Locations and signer names are personal enough to keep out of the stored payload.
    raw: { tracking_events: events }
  });
}

// providers/nz_post/check-digits.ts
var FORMATS = [
  // S10 (NZ)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>NZ)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/nz_post/index.ts
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
function track(context, barcodes) {
  const report = (key) => {
    context.reportUnknown("status_code", key);
  };
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var nzPost = defineCarrier2({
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

// nz_post.entry.ts
var values = Object.values(nz_post_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/nz_post/index.ts must export one provider");
}
var nz_post_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  nz_post_entry_default as default
};
