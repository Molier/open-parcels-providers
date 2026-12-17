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
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var objects2 = server.objects;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/delhivery/index.ts
var CARRIER_ID = "delhivery";
var HOST = "dlv-api.delhivery.com";
var ZONE = "Asia/Kolkata";
var isoTime3 = (value, zone) => isoTime2(value, { naive: { zone }, epoch: "auto", epochStrings: true });
var SITE_HEADERS = {
  accept: "application/json",
  origin: "https://www.delhivery.com",
  referer: "https://www.delhivery.com/"
};
var PLAUSIBLE = carrierPattern2("delhivery");
async function lookUp(http, code) {
  const url = new URL(`https://${HOST}/v3/unified-tracking-new`);
  url.searchParams.set("wbn", code);
  const response = await http.request(url, { headers: SITE_HEADERS });
  expectStatus2(response, "Delhivery tracking");
  const data = readObject(response, "Delhivery tracking")["data"];
  if (data === void 0 || data === null || Array.isArray(data) && data.length === 0) {
    return null;
  }
  const first = Array.isArray(data) ? data[0] : void 0;
  if (!isObject2(first)) {
    throw new UnexpectedResponseError("Delhivery tracking listed something that is not a parcel.");
  }
  return first;
}
function ladderLabel(raw) {
  const steps = objects2(raw["trackingStates"]);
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
  for (const step of objects2(raw["trackingStates"])) {
    const label = text(step["label"]);
    for (const scan of objects2(step["scans"])) {
      const at = isoTime3(scan["scanDateTime"], ZONE);
      const rawStatus = text(scan["scanNslRemark"]) ?? label;
      if (at !== null && rawStatus !== null) {
        events.push({
          at,
          rawStatus,
          status: ruleStatus2(CARRIER_ID, label),
          location: text(scan["cityLocation"]) ?? text(scan["scannedLocation"])
        });
      }
    }
  }
  return newestFirst2(events);
}
function toSnapshot(raw, barcode, report) {
  const rawStatus = text(raw["hqStatus"]) ?? ladderLabel(raw);
  const status = ruleStatus2(CARRIER_ID, rawStatus);
  if (rawStatus !== null && status === null) {
    report(rawStatus);
  }
  const events = history(raw);
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus,
    deliveredAt: delivered ? isoTime3(asObject2(raw["status"])["statusDateTime"], ZONE) ?? events[0]?.at ?? null : null,
    expectedFrom: delivered ? null : isoTime3(raw["PromiseDeliveryDate"], ZONE),
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    sender: text(raw["clientName"]),
    receiver: text(raw["consignee"]),
    history: events,
    raw
  });
}
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, tracked, report);
  });
}
var delhivery = defineCarrier2({
  id: CARRIER_ID,
  configSchema: z2.looseObject({}),
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// delhivery.entry.ts
var values = Object.values(delhivery_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/delhivery/index.ts must export one provider");
}
var delhivery_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  delhivery_entry_default as default
};
