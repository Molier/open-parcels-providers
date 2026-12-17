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
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  snapshot,
  asObject,
  isObject,
  ruleStatus,
  rulesTrackingUrl,
  objects,
  readJson,
  text,
  newestFirst,
  zonedIso,
  expectStatus,
  trackEach,
  unknownReporter
} from "open-parcels/provider";
var CARRIER_ID = "elta_courier";
var HOST = "www.elta-courier.gr";
var ZONE = "Europe/Athens";
var PLAUSIBLE = carrierPattern("elta_courier");
async function lookUp(http, code) {
  const response = await http.request(new URL(`https://${HOST}/track.php`), {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({ number: code })
  });
  expectStatus(response, "ELTA Courier tracking");
  const results = asObject(readJson(response, "ELTA Courier tracking"))["result"];
  if (!isObject(results)) {
    return null;
  }
  const entries = Object.values(results);
  const parcel = results[code] ?? (entries.length === 1 ? entries[0] : void 0);
  const events = asObject(parcel)["result"];
  return Array.isArray(events) ? objects(events) : null;
}
function eventTime(event) {
  const date = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text(event["date"]) ?? "");
  const time = /^(\d{1,2}):(\d{2})$/.exec(text(event["time"]) ?? "");
  if (date === null || time === null) {
    return null;
  }
  return zonedIso(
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
        status: ruleStatus(CARRIER_ID, rawStatus),
        location: text(event["place"])
      });
    }
  }
  return newestFirst(result);
}
function toSnapshot(events, barcode, report) {
  const entries = history(events);
  const newest = entries[0];
  const status = newest?.status ?? null;
  if (newest !== void 0 && status === null) {
    report(newest.rawStatus);
  }
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: newest?.rawStatus ?? null,
    deliveredAt: status === "delivered" ? newest?.at ?? null : null,
    url: rulesTrackingUrl(CARRIER_ID, barcode),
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
  const report = unknownReporter(context, "status");
  return trackEach(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const events = await lookUp(context.http, code);
    return events === null ? null : toSnapshot(events, tracked, report);
  });
}
var eltaCourier = defineCarrier({
  id: CARRIER_ID,
  configSchema: z.looseObject({}),
  secretSchema: z.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// elta_courier.entry.ts
var values = Object.values(elta_courier_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/elta_courier/index.ts must export one provider");
}
var elta_courier_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  elta_courier_entry_default as default
};
