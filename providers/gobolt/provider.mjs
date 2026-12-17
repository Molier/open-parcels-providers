// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/gobolt/index.ts
var gobolt_exports = {};
__export(gobolt_exports, {
  gobolt: () => gobolt
});
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  ruleStatus,
  expectStatus,
  isoTime as kitIsoTime,
  newestFirst,
  objects,
  readObject,
  snapshot,
  text as anyText,
  trackEach,
  unknownReporter,
  UnexpectedResponseError
} from "open-parcels/provider";
var CARRIER_ID = "gobolt";
var API_HOST = "api.secondcloset.com";
var API_PATH = "/logistics/api/v1/bolt_shipping_labels/search";
var BARCODE_PATTERN = carrierPattern("gobolt");
var text = (value) => anyText(value, { numbers: false });
var isoTime = (value) => kitIsoTime(value, { naive: { zone: "America/Toronto" }, epoch: "ms" });
function mapName(name) {
  return ruleStatus(CARRIER_ID, name);
}
async function lookUp(http, barcode) {
  const url = new URL(`https://${API_HOST}${API_PATH}`);
  url.searchParams.set("tracking_number", barcode);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  expectStatus(response, "GoBolt", 200, 404);
  const payload = readObject(response, "GoBolt");
  if (response.status === 404) {
    if (text(payload["message"])?.toLowerCase() === "tracking number not found") {
      return null;
    }
    throw new UnexpectedResponseError("GoBolt answered 404 without the not-found message.");
  }
  if (text(payload["tracking_number"]) === null) {
    throw new UnexpectedResponseError("GoBolt answered without a tracking number.");
  }
  return payload;
}
function steps(raw) {
  return objects(raw["transit_steps"]);
}
function toSnapshot(raw, barcode, report) {
  const labelStatus = text(raw["label_status"]);
  const unmapped = /* @__PURE__ */ new Set();
  const history = [];
  for (const step of steps(raw)) {
    const name = text(step["name"]);
    const at = isoTime(step["created_at"]);
    if (name !== null && mapName(name) === null) {
      unmapped.add(name);
    }
    if (name !== null && at !== null) {
      history.push({ at, rawStatus: name, status: mapName(name), location: null });
    }
  }
  if (labelStatus !== null && mapName(labelStatus) === null) {
    unmapped.add(labelStatus);
  }
  unmapped.forEach(report);
  const sorted = newestFirst(history);
  const status = mapName(labelStatus) ?? (labelStatus === null ? null : sorted.find((e) => e.status !== null)?.status ?? null);
  const delivered = status === "delivered";
  const deliveryStep = steps(raw).find((s) => mapName(text(s["name"])) === "delivered");
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: labelStatus,
    delivered,
    deliveredAt: delivered ? isoTime(raw["label_delivered_at"]) ?? isoTime(deliveryStep?.["created_at"]) : null,
    // A day-level estimate given as an instant: a point, never a window.
    expectedFrom: delivered ? null : isoTime(raw["estimated_delivery_date"]),
    history: sorted,
    raw
  });
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code", { once: false });
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : toSnapshot(raw, barcode, report);
  });
}
var gobolt = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [API_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// gobolt.entry.ts
var values = Object.values(gobolt_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/gobolt/index.ts must export one provider");
}
var gobolt_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  gobolt_entry_default as default
};
