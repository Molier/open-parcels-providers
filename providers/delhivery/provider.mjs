// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/delhivery/index.ts
var delhivery_exports = {};
__export(delhivery_exports, {
  delhivery: () => delhivery
});
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  snapshot,
  UnexpectedResponseError,
  asObject,
  expectStatus,
  isObject,
  ruleStatus,
  isoTime as kitIsoTime,
  newestFirst,
  objects,
  readObject,
  text,
  trackEach,
  unknownReporter,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "delhivery";
var HOST = "dlv-api.delhivery.com";
var ZONE = "Asia/Kolkata";
var isoTime = (value, zone) => kitIsoTime(value, { naive: { zone }, epoch: "auto", epochStrings: true });
var SITE_HEADERS = {
  accept: "application/json",
  origin: "https://www.delhivery.com",
  referer: "https://www.delhivery.com/"
};
var PLAUSIBLE = carrierPattern("delhivery");
async function lookUp(http, code) {
  const url = new URL(`https://${HOST}/v3/unified-tracking-new`);
  url.searchParams.set("wbn", code);
  const response = await http.request(url, { headers: SITE_HEADERS });
  expectStatus(response, "Delhivery tracking");
  const data = readObject(response, "Delhivery tracking")["data"];
  if (data === void 0 || data === null || Array.isArray(data) && data.length === 0) {
    return null;
  }
  const first = Array.isArray(data) ? data[0] : void 0;
  if (!isObject(first)) {
    throw new UnexpectedResponseError("Delhivery tracking listed something that is not a parcel.");
  }
  return first;
}
function ladderLabel(raw) {
  const steps = objects(raw["trackingStates"]);
  const index = raw["currentTrackIndex"];
  if (typeof index === "number" && Number.isInteger(index)) {
    const marked = text(steps[index]?.["label"]);
    if (marked !== null) {
      return marked;
    }
  }
  const flagged = (flag) => text(steps.findLast((step) => step["stepStatus"] === flag)?.["label"]);
  return flagged("current") ?? flagged("finished") ?? text(steps.findLast((step) => text(step["label"]) !== null)?.["label"]);
}
function history(raw) {
  const events = [];
  for (const step of objects(raw["trackingStates"])) {
    const label = text(step["label"]);
    for (const scan of objects(step["scans"])) {
      const at = isoTime(scan["scanDateTime"], ZONE);
      const rawStatus = text(scan["scanNslRemark"]) ?? label;
      if (at !== null && rawStatus !== null) {
        events.push({
          at,
          rawStatus,
          status: ruleStatus(CARRIER_ID, label),
          location: text(scan["cityLocation"]) ?? text(scan["scannedLocation"])
        });
      }
    }
  }
  return newestFirst(events);
}
function toSnapshot(raw, barcode, report) {
  const rawStatus = text(raw["hqStatus"]) ?? ladderLabel(raw);
  const status = ruleStatus(CARRIER_ID, rawStatus);
  if (rawStatus !== null && status === null) {
    report(rawStatus);
  }
  const events = history(raw);
  const delivered = status === "delivered";
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus,
    deliveredAt: delivered ? isoTime(asObject(raw["status"])["statusDateTime"], ZONE) ?? events[0]?.at ?? null : null,
    expectedFrom: delivered ? null : isoTime(raw["PromiseDeliveryDate"], ZONE),
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    sender: text(raw["clientName"]),
    receiver: text(raw["consignee"]),
    history: events,
    raw
  });
}
async function track(context, barcodes) {
  const report = unknownReporter(context, "status");
  return trackEach(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, tracked, report);
  });
}
var delhivery = defineCarrier({
  id: CARRIER_ID,
  configSchema: z.looseObject({}),
  secretSchema: z.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// delhivery.entry.ts
var values = Object.values(delhivery_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/delhivery/index.ts must export one provider");
}
var delhivery_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  delhivery_entry_default as default
};
