// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/nova_post/index.ts
var nova_post_exports = {};
__export(nova_post_exports, {
  novaPost: () => novaPost
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var readJson2 = server.readJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/nova_post/shared.ts
var CARRIER_ID = "nova_post";
var TRACKING_HOST = "api.novaposhta.ua";
var HISTORY_LIMIT = 20;
function publicUrl(barcode) {
  return rulesTrackingUrl2(CARRIER_ID, barcode);
}
var UNDETERMINED_CODE = "999";

// providers/nova_post/tracking.ts
var novaTime = (value) => isoTime2(value, { naive: "utc", keepFraction: true });
var BARCODE_PATTERN = carrierPattern2("nova_post");
async function lookUp(http, barcode) {
  const url = new URL(
    `https://${TRACKING_HOST}/site/v.1.0/shipments/tracking/${encodeURIComponent(barcode)}`
  );
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status === 404) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`Nova Post tracking answered HTTP ${response.status}.`);
  }
  const payload = readJson2(response, "Nova Post tracking");
  if (!isObject2(payload) || !Array.isArray(payload["tracking"])) {
    throw new UnexpectedResponseError("Nova Post tracking answered with an unknown shape.");
  }
  return payload;
}
function hops(raw) {
  const list = Array.isArray(raw["tracking"]) ? raw["tracking"] : [];
  return list.filter(isObject2);
}
function mapCode(code, report) {
  const mapped = ruleStatus2(CARRIER_ID, code, report);
  return mapped === "unknown" ? null : mapped;
}
function place(party) {
  const block = asObject2(party);
  const parts = [text(block["settlement"]), text(block["country_code"])].filter((p) => p !== null);
  return parts.length === 0 ? null : parts.join(", ");
}
function weightKg2(value) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}
function history(list) {
  const events = [];
  for (const hop of list) {
    const at = novaTime(hop["date"]);
    const code = text(hop["code"]);
    const rawStatus = text(hop["event_name"]) ?? code;
    if (at === null || rawStatus === null) {
      continue;
    }
    const status = ruleStatus2(CARRIER_ID, code);
    const location = text(hop["division_name"]);
    events.push({ at, status: status === "unknown" ? null : status, rawStatus, location });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, HISTORY_LIMIT);
}
function trackingSnapshot(raw, barcode, report) {
  const list = hops(raw);
  const latest = list.at(-1) ?? {};
  const code = text(latest["code"]);
  const status = code === UNDETERMINED_CODE ? null : mapCode(code, report);
  const delivered = status === "delivered";
  const receivedHop = [...list].reverse().find((hop) => ruleStatus2(CARRIER_ID, text(hop["code"])) === "delivered");
  const planned = delivered ? null : novaTime(raw["scheduled_delivery_date"]);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(latest["event_name"]) ?? code,
    delivered,
    deliveredAt: delivered ? novaTime(receivedHop?.["date"]) : null,
    expectedFrom: planned,
    expectedTo: planned,
    pickup: status === "at_pickup_point",
    pickupPoint: text(latest["division_name"]),
    url: publicUrl(barcode),
    sender: place(raw["sender"]),
    receiver: place(raw["recipient"]),
    weightKg: weightKg2(raw["total_weight"]),
    history: history(list),
    raw
  });
}

// providers/nova_post/index.ts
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
var novaPost = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 4e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// nova_post.entry.ts
var values = Object.values(nova_post_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/nova_post/index.ts must export one provider");
}
var nova_post_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  nova_post_entry_default as default
};
