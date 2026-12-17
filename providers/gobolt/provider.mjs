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
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var objects2 = server.objects;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/gobolt/index.ts
var CARRIER_ID = "gobolt";
var API_HOST = "api.secondcloset.com";
var API_PATH = "/logistics/api/v1/bolt_shipping_labels/search";
var BARCODE_PATTERN = carrierPattern2("gobolt");
var text3 = (value) => text(value, { numbers: false });
var isoTime3 = (value) => isoTime2(value, { naive: { zone: "America/Toronto" }, epoch: "ms" });
function mapName(name) {
  return ruleStatus2(CARRIER_ID, name);
}
async function lookUp(http, barcode) {
  const url = new URL(`https://${API_HOST}${API_PATH}`);
  url.searchParams.set("tracking_number", barcode);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  expectStatus2(response, "GoBolt", 200, 404);
  const payload = readObject(response, "GoBolt");
  if (response.status === 404) {
    if (text3(payload["message"])?.toLowerCase() === "tracking number not found") {
      return null;
    }
    throw new UnexpectedResponseError("GoBolt answered 404 without the not-found message.");
  }
  if (text3(payload["tracking_number"]) === null) {
    throw new UnexpectedResponseError("GoBolt answered without a tracking number.");
  }
  return payload;
}
function steps(raw) {
  return objects2(raw["transit_steps"]);
}
function toSnapshot(raw, barcode, report) {
  const labelStatus = text3(raw["label_status"]);
  const unmapped = /* @__PURE__ */ new Set();
  const history = [];
  for (const step of steps(raw)) {
    const name = text3(step["name"]);
    const at = isoTime3(step["created_at"]);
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
  const sorted = newestFirst2(history);
  const status = mapName(labelStatus) ?? (labelStatus === null ? null : sorted.find((e) => e.status !== null)?.status ?? null);
  const delivered = status === "delivered";
  const deliveryStep = steps(raw).find((s) => mapName(text3(s["name"])) === "delivered");
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: labelStatus,
    delivered,
    deliveredAt: delivered ? isoTime3(raw["label_delivered_at"]) ?? isoTime3(deliveryStep?.["created_at"]) : null,
    // A day-level estimate given as an instant: a point, never a window.
    expectedFrom: delivered ? null : isoTime3(raw["estimated_delivery_date"]),
    history: sorted,
    raw
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code", { once: false });
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : toSnapshot(raw, barcode, report);
  });
}
var gobolt = defineCarrier2({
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
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/gobolt/index.ts must export one provider");
}
var gobolt_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  gobolt_entry_default as default
};
