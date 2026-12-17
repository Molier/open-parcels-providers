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
import { z } from "zod";
import { defineCarrier, trackEach } from "open-parcels/provider";

// providers/nz_post/shared.ts
import {
  isoTime as kitIsoTime,
  ruleStatus,
  text as kitText,
  rulesTrackingUrl
} from "open-parcels/provider";
import { isObject } from "open-parcels/provider";
var CARRIER_ID = "nz_post";
var TRACKING_HOST = "tools.nzpost.co.nz";
var text = (value) => kitText(value, { numbers: false });
var isoTime = (value) => kitIsoTime(value, { naive: { zone: "Pacific/Auckland" }, epoch: "ms" });
function mapStatus(key) {
  return ruleStatus(CARRIER_ID, key);
}
function publicUrl(barcode) {
  return rulesTrackingUrl(CARRIER_ID, barcode);
}

// providers/nz_post/tracking.ts
import {
  echoRef,
  carrierPattern,
  snapshot,
  TransientError,
  readObject
} from "open-parcels/provider";
var BARCODE_PATTERN = carrierPattern("nz_post");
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
  const first = results.find(isObject);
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
    if (!isObject(entry)) {
      continue;
    }
    const at = isoTime(entry["date_time"]);
    const key = text(entry["status"]) ?? text(entry["edifact_code"]);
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
    const status2 = mapStatus(key);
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
  const code = text(raw["tracking_reference"]) ?? barcode;
  return snapshot({
    carrier: CARRIER_ID,
    // Filed under the code tracked; the carrier's own number (a re-label) is only a reference.
    trackingNumber: barcode,
    externalRef: echoRef(code, barcode),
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
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // S10 (NZ)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>NZ)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/nz_post/index.ts
var configSchema = z.looseObject({});
var secretSchema = z.null();
function track(context, barcodes) {
  const report = (key) => {
    context.reportUnknown("status_code", key);
  };
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var nzPost = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/nz_post/index.ts must export one provider");
}
var nz_post_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  nz_post_entry_default as default
};
