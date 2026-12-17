// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/4px/index.ts
var px_exports = {};
__export(px_exports, {
  fourPx: () => fourPx
});

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/4px/index.ts
import { z as z2 } from "zod";
var CARRIER_ID = "4px";
var HOST = "track.4px.com";
var PLAUSIBLE = carrierPattern2("4px");
async function lookUp(http, barcode) {
  const response = await http.request(new URL(`https://${HOST}/track/v2/front/listTrackV3`), {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ queryCodes: [barcode], language: "en-us", translateLanguage: "" })
  });
  if (response.status !== 200) {
    throw new TransientError(`4PX tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "4PX tracking");
  const data = asArray2(payload["data"]);
  const parcel = data[0];
  if (payload["result"] !== 1 || data.length !== 1 || !isObject2(parcel)) {
    throw new UnexpectedResponseError("4PX tracking answered with an unexpected envelope.");
  }
  const absent = (value) => value === null || value === void 0;
  if (absent(parcel["serverCode"]) && absent(parcel["tracks"])) {
    return null;
  }
  if (text(parcel["serverCode"]) === null || asArray2(parcel["tracks"]).length === 0) {
    throw new UnexpectedResponseError("4PX tracking listed a parcel without code or events.");
  }
  return parcel;
}
function history(tracks) {
  const events = [];
  for (const entry of tracks) {
    const track = asObject2(entry);
    const at = isoTime2(track["tkDate"], { naive: "reject" });
    const code = text(track["tkCode"]);
    if (at === null || code === null) {
      continue;
    }
    events.push({
      at,
      rawStatus: text(track["tkDesc"]) ?? code,
      status: ruleStatus2(CARRIER_ID, code),
      location: text(track["tkLocation"])
    });
  }
  return newestFirst2(events);
}
function fourPxSnapshot(raw, barcode, report) {
  const tracks = asArray2(raw["tracks"]);
  const latest = asObject2(tracks[0]);
  const code = text(latest["tkCode"]);
  const status = ruleStatus2(CARRIER_ID, code);
  for (const entry of tracks) {
    const eventCode = text(asObject2(entry)["tkCode"]);
    ruleStatus2(CARRIER_ID, eventCode, report);
  }
  const delivered = status === "delivered";
  const resolved = text(raw["serverCode"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: resolved,
    status,
    rawStatus: text(latest["tkDesc"]) ?? code,
    delivered,
    deliveredAt: delivered ? isoTime2(latest["tkDate"], { naive: "reject" }) : null,
    url: rulesTrackingUrl2(CARRIER_ID, resolved),
    history: history(tracks),
    raw
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
var fourPx = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track: (context, barcodes) => trackEach2(barcodes, PLAUSIBLE, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : fourPxSnapshot(raw, barcode, (code) => {
      context.reportUnknown("status_code", code);
    });
  })
});

// 4px.entry.ts
var values = Object.values(px_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/4px/index.ts must export one provider");
}
var px_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  px_entry_default as default
};
