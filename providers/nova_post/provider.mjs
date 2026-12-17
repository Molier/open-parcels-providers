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
import { z } from "zod";
import { defineCarrier, trackEach } from "open-parcels/provider";

// providers/nova_post/shared.ts
import { rulesTrackingUrl } from "open-parcels/provider";
var CARRIER_ID = "nova_post";
var TRACKING_HOST = "api.novaposhta.ua";
var HISTORY_LIMIT = 20;
function publicUrl(barcode) {
  return rulesTrackingUrl(CARRIER_ID, barcode);
}
var UNDETERMINED_CODE = "999";

// providers/nova_post/tracking.ts
import {
  carrierPattern,
  asObject,
  isObject,
  isoTime,
  ruleStatus,
  snapshot,
  text,
  TransientError,
  UnexpectedResponseError,
  readJson
} from "open-parcels/provider";
var novaTime = (value) => isoTime(value, { naive: "utc", keepFraction: true });
var BARCODE_PATTERN = carrierPattern("nova_post");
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
  const payload = readJson(response, "Nova Post tracking");
  if (!isObject(payload) || !Array.isArray(payload["tracking"])) {
    throw new UnexpectedResponseError("Nova Post tracking answered with an unknown shape.");
  }
  return payload;
}
function hops(raw) {
  const list = Array.isArray(raw["tracking"]) ? raw["tracking"] : [];
  return list.filter(isObject);
}
function mapCode(code, report) {
  const mapped = ruleStatus(CARRIER_ID, code, report);
  return mapped === "unknown" ? null : mapped;
}
function place(party) {
  const block = asObject(party);
  const parts = [text(block["settlement"]), text(block["country_code"])].filter((p) => p !== null);
  return parts.length === 0 ? null : parts.join(", ");
}
function weightKg(value) {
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
    const status = ruleStatus(CARRIER_ID, code);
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
  const receivedHop = [...list].reverse().find((hop) => ruleStatus(CARRIER_ID, text(hop["code"])) === "delivered");
  const planned = delivered ? null : novaTime(raw["scheduled_delivery_date"]);
  return snapshot({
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
    weightKg: weightKg(raw["total_weight"]),
    history: history(list),
    raw
  });
}

// providers/nova_post/index.ts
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
var novaPost = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/nova_post/index.ts must export one provider");
}
var nova_post_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  nova_post_entry_default as default
};
