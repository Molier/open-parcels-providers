// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/elta_courier/index.ts
var elta_courier_exports = {};
__export(elta_courier_exports, {
  eltaCourier: () => eltaCourier
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var newestFirst2 = server.newestFirst;
var objects2 = server.objects;
var readJson2 = server.readJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;
var zonedIso2 = server.zonedIso;

// providers/elta_courier/index.ts
var CARRIER_ID = "elta_courier";
var HOST = "www.elta-courier.gr";
var ZONE = "Europe/Athens";
var PLAUSIBLE = carrierPattern2("elta_courier");
async function lookUp(http, code) {
  const response = await http.request(new URL(`https://${HOST}/track.php`), {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({ number: code })
  });
  expectStatus2(response, "ELTA Courier tracking");
  const results = asObject2(readJson2(response, "ELTA Courier tracking"))["result"];
  if (!isObject2(results)) {
    return null;
  }
  const entries = Object.values(results);
  const parcel = results[code] ?? (entries.length === 1 ? entries[0] : void 0);
  const events = asObject2(parcel)["result"];
  return Array.isArray(events) ? objects2(events) : null;
}
function eventTime(event) {
  const date = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text(event["date"]) ?? "");
  const time = /^(\d{1,2}):(\d{2})$/.exec(text(event["time"]) ?? "");
  if (date === null || time === null) {
    return null;
  }
  return zonedIso2(
    {
      year: Number(date[3]),
      month: Number(date[2]),
      day: Number(date[1]),
      hour: Number(time[1]),
      minute: Number(time[2]),
      second: 0
    },
    ZONE
  );
}
function history(events) {
  const result = [];
  for (const event of events) {
    const at = eventTime(event);
    const rawStatus = text(event["status"]);
    if (at !== null && rawStatus !== null) {
      result.push({
        at,
        rawStatus,
        status: ruleStatus2(CARRIER_ID, rawStatus),
        location: text(event["place"])
      });
    }
  }
  return newestFirst2(result);
}
function toSnapshot(events, barcode, report) {
  const entries = history(events);
  const newest = entries[0];
  const status = newest?.status ?? null;
  if (newest !== void 0 && status === null) {
    report(newest.rawStatus);
  }
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: newest?.rawStatus ?? null,
    deliveredAt: status === "delivered" ? newest?.at ?? null : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history: entries,
    raw: events.map((event) => ({
      date: event["date"],
      time: event["time"],
      place: event["place"],
      status: event["status"]
    }))
  });
}
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const events = await lookUp(context.http, code);
    return events === null ? null : toSnapshot(events, tracked, report);
  });
}
var eltaCourier = defineCarrier2({
  id: CARRIER_ID,
  configSchema: z2.looseObject({}),
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// elta_courier.entry.ts
var values = Object.values(elta_courier_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/elta_courier/index.ts must export one provider");
}
var elta_courier_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  elta_courier_entry_default as default
};
