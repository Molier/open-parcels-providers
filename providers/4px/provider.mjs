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
import {
  carrierPattern,
  asArray,
  asObject,
  defineCarrier,
  isObject,
  isoTime,
  newestFirst,
  readObject,
  snapshot,
  text,
  trackEach,
  TransientError,
  UnexpectedResponseError,
  ruleStatus,
  rulesTrackingUrl
} from "open-parcels/provider";
import { z } from "zod";
var CARRIER_ID = "4px";
var HOST = "track.4px.com";
var PLAUSIBLE = carrierPattern("4px");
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
  const data = asArray(payload["data"]);
  const parcel = data[0];
  if (payload["result"] !== 1 || data.length !== 1 || !isObject(parcel)) {
    throw new UnexpectedResponseError("4PX tracking answered with an unexpected envelope.");
  }
  const absent = (value) => value === null || value === void 0;
  if (absent(parcel["serverCode"]) && absent(parcel["tracks"])) {
    return null;
  }
  if (text(parcel["serverCode"]) === null || asArray(parcel["tracks"]).length === 0) {
    throw new UnexpectedResponseError("4PX tracking listed a parcel without code or events.");
  }
  return parcel;
}
function history(tracks) {
  const events = [];
  for (const entry of tracks) {
    const track = asObject(entry);
    const at = isoTime(track["tkDate"], { naive: "reject" });
    const code = text(track["tkCode"]);
    if (at === null || code === null) {
      continue;
    }
    events.push({
      at,
      rawStatus: text(track["tkDesc"]) ?? code,
      status: ruleStatus(CARRIER_ID, code),
      location: text(track["tkLocation"])
    });
  }
  return newestFirst(events);
}
function fourPxSnapshot(raw, barcode, report) {
  const tracks = asArray(raw["tracks"]);
  const latest = asObject(tracks[0]);
  const code = text(latest["tkCode"]);
  const status = ruleStatus(CARRIER_ID, code);
  for (const entry of tracks) {
    const eventCode = text(asObject(entry)["tkCode"]);
    ruleStatus(CARRIER_ID, eventCode, report);
  }
  const delivered = status === "delivered";
  const resolved = text(raw["serverCode"]) ?? barcode;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: resolved,
    status,
    rawStatus: text(latest["tkDesc"]) ?? code,
    delivered,
    deliveredAt: delivered ? isoTime(latest["tkDate"], { naive: "reject" }) : null,
    url: rulesTrackingUrl(CARRIER_ID, resolved),
    history: history(tracks),
    raw
  });
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
var fourPx = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track: (context, barcodes) => trackEach(barcodes, PLAUSIBLE, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : fourPxSnapshot(raw, barcode, (code) => {
      context.reportUnknown("status_code", code);
    });
  })
});

// 4px.entry.ts
var values = Object.values(px_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/4px/index.ts must export one provider");
}
var px_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  px_entry_default as default
};
