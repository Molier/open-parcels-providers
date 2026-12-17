// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/cainiao/index.ts
var cainiao_exports = {};
__export(cainiao_exports, {
  cainiao: () => cainiao
});
import { z } from "zod";
import {
  carrierPattern,
  asArray,
  asObject,
  defineCarrier,
  isObject,
  isoTime as kitIsoTime,
  newestFirst,
  requestJson,
  ruleStatus,
  snapshot,
  text,
  UnexpectedResponseError,
  unknownReporter,
  rulesTrackingUrl,
  trackBatches
} from "open-parcels/provider";
var CARRIER_ID = "cainiao";
var HOST = "global.cainiao.com";
var PLAUSIBLE = carrierPattern("cainiao");
var BATCH_SIZE = 10;
var isoTime = (value) => kitIsoTime(value, { naive: "utc", epoch: "ms", keepFraction: true });
function mapAction(code, report) {
  return ruleStatus(CARRIER_ID, code?.toUpperCase() ?? null, report);
}
async function readBatch(http, codes) {
  const url = new URL(`https://${HOST}/global/detail.json`);
  url.searchParams.set("mailNos", codes.join(","));
  url.searchParams.set("lang", "en-US");
  const body = await requestJson(http, url, "Cainiao tracking");
  if (!isObject(body) || !Array.isArray(body["module"])) {
    throw new UnexpectedResponseError("Cainiao tracking answered without a module list.");
  }
  if (body["success"] !== true) {
    throw new UnexpectedResponseError("Cainiao tracking reported a failed lookup.");
  }
  const found = /* @__PURE__ */ new Map();
  for (const entry of asArray(body["module"])) {
    const code = text(asObject(entry)["mailNo"]);
    if (code !== null && isObject(entry)) {
      found.set(code, entry);
    }
  }
  return found;
}
function history(raw) {
  const events = [];
  for (const entry of asArray(raw["detailList"])) {
    const event = asObject(entry);
    const at = isoTime(event["time"]);
    const code = text(event["actionCode"]);
    const rawStatus = text(event["standerdDesc"]) ?? text(event["desc"]) ?? code;
    if (at !== null && rawStatus !== null) {
      events.push({ at, rawStatus, status: mapAction(code), location: null });
    }
  }
  return newestFirst(events);
}
function toSnapshot(raw, code, report) {
  const latest = asObject(raw["latestTrace"]);
  const events = history(raw);
  const latestCode = text(latest["actionCode"]);
  const status = latestCode !== null ? mapAction(latestCode, report) : events[0]?.status ?? null;
  const delivered = status === "delivered";
  const eta = asObject(raw["globalEtaInfo"]);
  const expectedFrom = isoTime(eta["deliveryMinTime"]);
  const maxTime = isoTime(eta["deliveryMaxTime"]);
  const expectedTo = maxTime === expectedFrom ? null : maxTime;
  const barcode = text(raw["mailNo"]) ?? code;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(raw["statusDesc"]) ?? text(latest["standerdDesc"]) ?? text(latest["desc"]) ?? text(raw["status"]),
    delivered,
    deliveredAt: delivered ? isoTime(latest["time"]) : null,
    expectedFrom: delivered ? null : expectedFrom,
    expectedTo: delivered ? null : expectedTo,
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    history: events,
    raw
  });
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
function track(context, barcodes) {
  const report = unknownReporter(context, "status_code", { once: false });
  return trackBatches(barcodes, PLAUSIBLE, BATCH_SIZE, async (batch) => {
    const found = await readBatch(context.http, batch);
    const snapshots = /* @__PURE__ */ new Map();
    for (const code of batch) {
      const raw = found.get(code);
      if (raw !== void 0 && (asArray(raw["detailList"]).length > 0 || isObject(raw["latestTrace"]))) {
        snapshots.set(code, toSnapshot(raw, code, report));
      }
    }
    return snapshots;
  });
}
var cainiao = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// cainiao.entry.ts
var values = Object.values(cainiao_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/cainiao/index.ts must export one provider");
}
var cainiao_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  cainiao_entry_default as default
};
