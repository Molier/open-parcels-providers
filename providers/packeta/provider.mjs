// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/packeta/index.ts
var packeta_exports = {};
__export(packeta_exports, {
  packeta: () => packeta
});
import { z } from "zod";
import { defineCarrier, trackEach } from "open-parcels/provider";

// providers/packeta/shared.ts
import {
  isoTime as kitIsoTime,
  ruleStatus,
  rulesStatus,
  text as kitText,
  rulesTrackingUrl
} from "open-parcels/provider";
import { asObject } from "open-parcels/provider";
var CARRIER_ID = "packeta";
var TRACKING_HOST = "tracking.packeta.com";
var text = (value) => kitText(value, { numbers: false });
function mapCode(code) {
  return ruleStatus(CARRIER_ID, code);
}
function mapEventText(sentence) {
  const lowered = sentence.toLowerCase();
  return rulesStatus(CARRIER_ID, { text: lowered })?.status ?? null;
}
var NAIVE_TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/;
function isoTime(value) {
  if (typeof value !== "string") {
    return null;
  }
  return NAIVE_TIME.test(value.trim()) ? kitIsoTime(value, { naive: { zone: "Europe/Prague" }, keepFraction: true }) : kitIsoTime(value, { naive: { zone: "Europe/Prague" } });
}
function publicUrl(barcode) {
  return rulesTrackingUrl(CARRIER_ID, barcode);
}

// providers/packeta/tracking.ts
import {
  carrierPattern,
  snapshot,
  TransientError,
  UnexpectedResponseError,
  readObject
} from "open-parcels/provider";
var BARCODE_PATTERN = carrierPattern("packeta");
var NOT_FOUND_ERRORS = /* @__PURE__ */ new Set(["notfound", "packetnotfound", "not found"]);
async function lookUp(http, barcode) {
  const url = new URL(
    `https://${TRACKING_HOST}/api/getPacketById/${encodeURIComponent(barcode)}/en`
  );
  const response = await http.request(url, {
    method: "POST",
    headers: { accept: "application/json" }
  });
  if (response.status === 404) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`Packeta tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "Packeta tracking");
  const item = payload["item"];
  if (typeof item === "object" && item !== null && !Array.isArray(item)) {
    return item;
  }
  const error = payload["error"];
  if (typeof error === "string" && NOT_FOUND_ERRORS.has(error.toLowerCase())) {
    return null;
  }
  if (error !== void 0) {
    throw new UnexpectedResponseError(
      "Packeta tracking answered with an error it does not explain."
    );
  }
  throw new UnexpectedResponseError("Packeta tracking answered without an item.");
}
function events(raw, report) {
  const list = raw["trackingDetails"];
  const result = [];
  for (const entry of Array.isArray(list) ? list : []) {
    const event = asObject(entry);
    const at = isoTime(event["time"]);
    const sentence = text(event["text"]);
    if (at === null || sentence === null) {
      continue;
    }
    const status = mapEventText(sentence);
    if (status === null) {
      report(sentence);
    }
    result.push({ at, rawStatus: sentence, status, location: null });
  }
  return result.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function trackingSnapshot(raw, barcode, reportCode, reportText) {
  const id = raw["packetStatusId"];
  const code = typeof id === "number" ? String(id) : text(id);
  const status = mapCode(code);
  if (code !== null && status === null) {
    reportCode(code);
  }
  const history = events(raw, reportText);
  const delivered = status === "delivered";
  const pickupPoint = text(raw["branchAddress"]);
  const ownCode = text(raw["barcode"]);
  return snapshot({
    carrier: CARRIER_ID,
    // Filed under the code as tracked; Packeta's own spelling is only a reference.
    trackingNumber: barcode,
    externalRef: ownCode !== null && ownCode !== barcode ? ownCode : null,
    status,
    rawStatus: text(raw["packetStatus"]) ?? code,
    delivered,
    // No delivered-at field: the newest event marks the delivery.
    deliveredAt: delivered ? history[0]?.at ?? null : null,
    pickup: pickupPoint !== null,
    pickupPoint,
    url: publicUrl(ownCode ?? barcode),
    sender: text(raw["sender"]),
    history,
    raw
  });
}

// providers/packeta/index.ts
var configSchema = z.looseObject({});
var secretSchema = z.null();
function track(context, barcodes) {
  const reportCode = (code) => {
    context.reportUnknown("status_code", code);
  };
  const reportText = (sentence) => {
    context.reportUnknown("event_text", sentence);
  };
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, reportCode, reportText);
  });
}
var packeta = defineCarrier({
  id: CARRIER_ID,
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

// packeta.entry.ts
var values = Object.values(packeta_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/packeta/index.ts must export one provider");
}
var packeta_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  packeta_entry_default as default
};
