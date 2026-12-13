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
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:kit/track.ts
var defaultNormalize = (code) => code.trim().toUpperCase();
var asGiven = (code) => code;
function asTracked(found, tracked) {
  if (found.trackingNumber === tracked) {
    return found;
  }
  const echo = found.trackingNumber.trim();
  const ownNumber = echo !== "" && spelling(echo) !== spelling(tracked);
  return {
    ...found,
    trackingNumber: tracked,
    externalRef: found.externalRef ?? (ownNumber ? echo : null)
  };
}
var spelling = (code) => code.toUpperCase().replace(/[\s./-]/gu, "");
async function trackBatches(trackingNumbers, options, size, lookUp) {
  if (!Number.isInteger(size) || size < 1) {
    throw new RangeError("trackBatches needs a batch size of at least 1.");
  }
  const settings = options instanceof RegExp ? { plausible: options, normalize: asGiven } : options;
  const normalize = settings.normalize ?? defaultNormalize;
  const tracked = /* @__PURE__ */ new Map();
  for (const trackingNumber of trackingNumbers) {
    const code = normalize(trackingNumber);
    if (!tracked.has(code) && settings.plausible.test(code)) {
      tracked.set(code, trackingNumber);
    }
  }
  const codes = [...tracked.keys()];
  const snapshots = [];
  for (let start = 0; start < codes.length; start += size) {
    const batch = codes.slice(start, start + size);
    const found = await lookUp(batch);
    for (const code of batch) {
      const snapshot3 = found.get(code) ?? null;
      if (snapshot3 !== null) {
        snapshots.push(asTracked(snapshot3, tracked.get(code) ?? code));
      }
    }
  }
  return { snapshots, complete: false };
}

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var requestJson2 = server.requestJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot = server.snapshot;
var text = server.text;
var unknownReporter2 = server.unknownReporter;

// providers/cainiao/index.ts
var CARRIER_ID = "cainiao";
var HOST = "global.cainiao.com";
var PLAUSIBLE = carrierPattern2("cainiao");
var BATCH_SIZE = 10;
var isoTime3 = (value) => isoTime2(value, { naive: "utc", epoch: "ms", keepFraction: true });
function mapAction(code, report) {
  return ruleStatus2(CARRIER_ID, code?.toUpperCase() ?? null, report);
}
async function readBatch(http, codes) {
  const url = new URL(`https://${HOST}/global/detail.json`);
  url.searchParams.set("mailNos", codes.join(","));
  url.searchParams.set("lang", "en-US");
  const body = await requestJson2(http, url, "Cainiao tracking");
  if (!isObject2(body) || !Array.isArray(body["module"])) {
    throw new UnexpectedResponseError("Cainiao tracking answered without a module list.");
  }
  if (body["success"] !== true) {
    throw new UnexpectedResponseError("Cainiao tracking reported a failed lookup.");
  }
  const found = /* @__PURE__ */ new Map();
  for (const entry of asArray2(body["module"])) {
    const code = text(asObject2(entry)["mailNo"]);
    if (code !== null && isObject2(entry)) {
      found.set(code, entry);
    }
  }
  return found;
}
function history(raw) {
  const events = [];
  for (const entry of asArray2(raw["detailList"])) {
    const event = asObject2(entry);
    const at = isoTime3(event["time"]);
    const code = text(event["actionCode"]);
    const rawStatus = text(event["standerdDesc"]) ?? text(event["desc"]) ?? code;
    if (at !== null && rawStatus !== null) {
      events.push({ at, rawStatus, status: mapAction(code), location: null });
    }
  }
  return newestFirst2(events);
}
function toSnapshot(raw, code, report) {
  const latest = asObject2(raw["latestTrace"]);
  const events = history(raw);
  const latestCode = text(latest["actionCode"]);
  const status = latestCode !== null ? mapAction(latestCode, report) : events[0]?.status ?? null;
  const delivered = status === "delivered";
  const eta = asObject2(raw["globalEtaInfo"]);
  const expectedFrom = isoTime3(eta["deliveryMinTime"]);
  const maxTime = isoTime3(eta["deliveryMaxTime"]);
  const expectedTo = maxTime === expectedFrom ? null : maxTime;
  const barcode = text(raw["mailNo"]) ?? code;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(raw["statusDesc"]) ?? text(latest["standerdDesc"]) ?? text(latest["desc"]) ?? text(raw["status"]),
    delivered,
    deliveredAt: delivered ? isoTime3(latest["time"]) : null,
    expectedFrom: delivered ? null : expectedFrom,
    expectedTo: delivered ? null : expectedTo,
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history: events,
    raw
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code", { once: false });
  return trackBatches(barcodes, PLAUSIBLE, BATCH_SIZE, async (batch) => {
    const found = await readBatch(context.http, batch);
    const snapshots = /* @__PURE__ */ new Map();
    for (const code of batch) {
      const raw = found.get(code);
      if (raw !== void 0 && (asArray2(raw["detailList"]).length > 0 || isObject2(raw["latestTrace"]))) {
        snapshots.set(code, toSnapshot(raw, code, report));
      }
    }
    return snapshots;
  });
}
var cainiao = defineCarrier2({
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
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/cainiao/index.ts must export one provider");
}
var cainiao_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  cainiao_entry_default as default
};
