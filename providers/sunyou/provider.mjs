// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/sunyou/index.ts
var sunyou_exports = {};
__export(sunyou_exports, {
  sunyou: () => sunyou
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var isoTime2 = server.isoTime;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/sunyou/parse.ts
var CARRIER_ID = "sunyou";
function mapCode(code) {
  return ruleStatus2(CARRIER_ID, code);
}
function eventTime(event) {
  const wall = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(text(event["createTime"]) ?? "");
  if (wall === null) {
    return null;
  }
  const zone = text(event["timeZone"]);
  const offset = zone !== null && /^[+-]\d{2}:\d{2}$/.test(zone) ? zone : "Z";
  return isoTime2(`${wall[1] ?? ""}T${wall[2] ?? ""}`, { naive: { offset } });
}
function collect(raw) {
  const events = [];
  for (const leg of Object.values(asObject2(raw["result"]))) {
    const items = asObject2(leg)["items"];
    if (Array.isArray(items)) {
      events.push(...items.map(asObject2));
    }
  }
  return events;
}
function orderSnapshot(raw, requested, report) {
  const dated = [];
  for (const event of collect(raw)) {
    const at = eventTime(event);
    if (at !== null) {
      dated.push({ at, event });
    }
  }
  dated.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const history = dated.map(({ at, event }) => ({
    at,
    status: mapCode(text(event["status"])),
    rawStatus: text(event["eventCode"]) ?? text(event["status"]) ?? "?",
    location: null
  }));
  const newest = dated[0];
  const code = newest === void 0 ? null : text(newest.event["status"]);
  const status = mapCode(code);
  if (code !== null && status === null) {
    report(code);
  }
  const echoed = text(raw["orderNo"]);
  const kept = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== "displayStatus"));
  return snapshot2({
    carrier: CARRIER_ID,
    // Filed under the code tracked; the carrier's own number (a re-label) is only a reference.
    trackingNumber: requested,
    externalRef: echoRef2(echoed, requested),
    status,
    rawStatus: newest === void 0 ? null : text(newest.event["eventCode"]) ?? code,
    deliveredAt: status === "delivered" ? newest?.at ?? null : null,
    url: rulesTrackingUrl2(CARRIER_ID, echoed ?? requested),
    history,
    raw: kept
  });
}

// providers/sunyou/index.ts
var HOST = "www.sypost.net";
var CODE_PATTERN = carrierPattern2("sunyou");
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
function unwrap(body) {
  const open = body.indexOf("(");
  const close = body.lastIndexOf(")");
  if (open < 0 || close <= open) {
    throw new UnexpectedResponseError("SunYou did not answer with its callback wrapper.");
  }
  try {
    return JSON.parse(body.slice(open + 1, close));
  } catch {
    throw new UnexpectedResponseError("SunYou answered with unreadable JSON.");
  }
}
async function lookUp(http, code) {
  const url = new URL(`https://${HOST}/queryTrack`);
  url.searchParams.set("trackNumber", code);
  url.searchParams.set("toLanguage", "en_US");
  const response = await http.request(url);
  if (response.status !== 200) {
    throw new TransientError(`SunYou answered HTTP ${response.status}.`);
  }
  const data = asObject2(unwrap(response.body))["data"];
  const first = Array.isArray(data) ? data[0] : void 0;
  if (typeof first !== "object" || first === null || Array.isArray(first)) {
    throw new UnexpectedResponseError("SunYou answered without a data entry.");
  }
  const parcel = first;
  return parcel["has"] === true ? parcel : null;
}
function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackEach2(barcodes, CODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : orderSnapshot(raw, barcode, report);
  });
}
var sunyou = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [HOST]: { intervalMs: 6e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// sunyou.entry.ts
var values = Object.values(sunyou_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/sunyou/index.ts must export one provider");
}
var sunyou_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  sunyou_entry_default as default
};
