// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/colisweb/index.ts
var colisweb_exports = {};
__export(colisweb_exports, {
  colisweb: () => colisweb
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
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var requestJson2 = server.requestJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/colisweb/index.ts
var isoTime3 = (value) => isoTime2(value, { naive: "utc", epoch: "ms", keepFraction: true });
var CARRIER_ID = "colisweb";
var HOST = "www.colisweb.com";
var PLAUSIBLE = carrierPattern2("colisweb");
var MILESTONES = [
  "deliveryConfirmationDate",
  "pickedUpDate",
  "deliveredDate"
].map((field) => [field, ruleStatus2(CARRIER_ID, `milestone:${field}`)]);
async function lookUp(http, code) {
  const body = await requestJson2(http, new URL(`https://${HOST}/api/search`), "Colisweb tracking", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ value: code }),
    notFound: [400, 404]
  });
  if (body === null) {
    return null;
  }
  if (!isObject2(body) || text(body["searchValue"]) !== code) {
    throw new UnexpectedResponseError("Colisweb answered for another number or in another shape.");
  }
  return body;
}
function toSnapshot(raw, code, report) {
  const step = text(raw["step"]);
  const key = step?.toLowerCase().replace(/[-_]/g, "") ?? null;
  const status = ruleStatus2(CARRIER_ID, key, () => {
    report(step ?? "");
  }) ?? [...MILESTONES].reverse().find(([field]) => isoTime3(raw[field]) !== null)?.[1] ?? null;
  const delivered = status === "delivered";
  const rescheduling = raw["haveReschedule"] === true || raw["inRescheduleProcess"] === true;
  const from = delivered || rescheduling ? null : isoTime3(raw["startsAt"]);
  const to = delivered || rescheduling ? null : isoTime3(raw["endsAt"]);
  const history = MILESTONES.flatMap(([field, stage]) => {
    const at = isoTime3(raw[field]);
    return at === null ? [] : [{ at, status: stage, rawStatus: field, location: null }];
  });
  const withoutRecipient = Object.fromEntries(
    Object.entries(raw).filter(([key2]) => key2 !== "recipient")
  );
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: step,
    delivered,
    deliveredAt: delivered ? isoTime3(raw["deliveredDate"]) : null,
    expectedFrom: from,
    expectedTo: to === from ? null : to,
    url: rulesTrackingUrl2(CARRIER_ID, code),
    sender: text(raw["clientName"]),
    history: newestFirst2(history),
    raw: withoutRecipient
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code", { once: false });
  return trackEach2(barcodes, PLAUSIBLE, async (code) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, code, report);
  });
}
var colisweb = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// colisweb.entry.ts
var values = Object.values(colisweb_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/colisweb/index.ts must export one provider");
}
var colisweb_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  colisweb_entry_default as default
};
