// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/planzer/index.ts
var planzer_exports = {};
__export(planzer_exports, {
  planzer: () => planzer
});
import { z } from "zod";
import { defineCarrier, trackEach } from "open-parcels/provider";

// providers/planzer/shared.ts
import {
  asObject,
  isoTime,
  ruleStatus,
  text as kitText,
  rulesTrackingUrl
} from "open-parcels/provider";
import { asObject as asObject2, isObject } from "open-parcels/provider";
var CARRIER_ID = "planzer";
var TRACKING_HOST = "api.tracking.app.planzer.ch";
var CARRIER_TIME_ZONE = "Europe/Zurich";
var text = (value) => kitText(value, { numbers: false });
function localized(value, language) {
  const object = asObject(value);
  return text(object[language]) ?? text(object["german"]);
}
function textKey(value) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}
function mapText(german, report) {
  if (german === null) {
    return null;
  }
  return ruleStatus(CARRIER_ID, textKey(german), report);
}
function zurichTime(local) {
  return isoTime(local, { naive: { zone: CARRIER_TIME_ZONE }, keepFraction: true });
}
var OFFSET_SUFFIX = /(Z|[+-]\d{2}:?\d{2})$/i;
function carrierTime(value) {
  const raw = text(value);
  if (raw === null) {
    return null;
  }
  const trimmed = raw.replace(/(\.\d{3})\d+/, "$1");
  if (OFFSET_SUFFIX.test(trimmed)) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return zurichTime(trimmed);
}
function publicUrl(barcode) {
  return rulesTrackingUrl(CARRIER_ID, barcode);
}

// providers/planzer/tracking.ts
import {
  carrierPattern,
  snapshot,
  TransientError,
  readObject,
  weightKg,
  echoRef
} from "open-parcels/provider";
var BARCODE_PATTERN = carrierPattern("planzer");
var DANGER_COLOR = 3;
async function lookUp(http, barcode) {
  const url = new URL(
    `https://${TRACKING_HOST}/api/v1/shipments/${encodeURIComponent(barcode)}/Pak`
  );
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status === 404) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`Planzer tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "Planzer tracking");
  return payload;
}
function positions(raw) {
  const list = raw["transportPositions"];
  return Array.isArray(list) ? list.filter(isObject) : [];
}
function sequence(event) {
  const value = event["sequenceOrder"];
  return typeof value === "number" ? value : Number.MAX_SAFE_INTEGER;
}
function positionEvents(list) {
  return list.flatMap(
    (position) => Array.isArray(position["positionEvents"]) ? position["positionEvents"] : []
  ).filter(isObject).sort((a, b) => sequence(a) - sequence(b));
}
var CLOCK_PATTERN = /^\d{2}:\d{2}(:\d{2})?$/;
function clock(value) {
  const raw = text(value);
  return raw !== null && CLOCK_PATTERN.test(raw) ? raw.padEnd(8, ":00") : null;
}
function plannedWindow(raw) {
  const day = asObject2(raw["deliveryDay"]);
  const date = /^(\d{4}-\d{2}-\d{2})/.exec(text(day["date"]) ?? "")?.[1];
  if (date === void 0) {
    return { from: null, to: null };
  }
  const window = asObject2(day["timeWindowSettings"]);
  const starts = [clock(window["start"]), clock(window["secondStart"])].filter((v) => v !== null);
  const ends = [clock(window["end"]), clock(window["secondEnd"])].filter((v) => v !== null);
  const start = starts.sort()[0] ?? "00:00:00";
  const end = ends.sort().at(-1) ?? "23:59:59";
  return { from: zurichTime(`${date}T${start}`), to: zurichTime(`${date}T${end}`) };
}
function totalWeightKg(list) {
  const grams = list.map((p) => p["weightGs"]).filter((g) => typeof g === "number");
  return grams.length === 0 ? null : weightKg(Math.round(grams.reduce((a, b) => a + b, 0)), "g", { positive: false });
}
function resolveStatus(raw, events, report) {
  const overall = asObject2(raw["overallStatus"]);
  const overallText = localized(overall["text"], "german");
  const mapped = mapText(overallText, report);
  if (mapped !== null) {
    return mapped;
  }
  if (overallText !== null && overall["color"] === DANGER_COLOR) {
    return "problem";
  }
  const newest = events.at(-1);
  if (newest === void 0) {
    return null;
  }
  if (newest["success"] === false) {
    return "problem";
  }
  return mapText(localized(newest["text"], "german"), () => void 0);
}
function history(events, report) {
  const entries = [];
  for (const event of events) {
    const at = carrierTime(event["createdAt"]);
    const rawStatus = localized(event["text"], "english");
    if (at === null || rawStatus === null) {
      continue;
    }
    const status = mapText(localized(event["text"], "german"), report);
    entries.push({ at, status, rawStatus, location: null });
  }
  return entries.reverse();
}
function trackingSnapshot(raw, barcode, report) {
  const list = positions(raw);
  const events = positionEvents(list);
  const seen = /* @__PURE__ */ new Set();
  const once = (key) => {
    if (!seen.has(key)) {
      seen.add(key);
      report(key);
    }
  };
  const status = resolveStatus(raw, events, once);
  const delivered = status === "delivered";
  const window = delivered ? { from: null, to: null } : plannedWindow(raw);
  const newest = events.at(-1);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef(text(raw["shipmentNumber"]), barcode),
    status,
    rawStatus: localized(asObject2(raw["overallStatus"])["text"], "english") ?? localized(newest?.["text"], "english"),
    delivered,
    deliveredAt: delivered && newest !== void 0 ? carrierTime(newest["createdAt"]) : null,
    expectedFrom: window.from,
    expectedTo: window.to,
    url: publicUrl(barcode),
    weightKg: totalWeightKg(list),
    history: history(events, once),
    raw
  });
}

// providers/planzer/index.ts
var configSchema = z.looseObject({});
var secretSchema = z.null();
function track(context, barcodes) {
  const report = (key) => {
    context.reportUnknown("status_text", key);
  };
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var planzer = defineCarrier({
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

// planzer.entry.ts
var values = Object.values(planzer_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/planzer/index.ts must export one provider");
}
var planzer_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  planzer_entry_default as default
};
