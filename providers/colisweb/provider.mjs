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
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  isObject,
  isoTime as kitIsoTime,
  newestFirst,
  requestJson,
  ruleStatus,
  snapshot,
  text,
  trackEach,
  UnexpectedResponseError,
  unknownReporter,
  rulesTrackingUrl
} from "open-parcels/provider";
var isoTime = (value) => kitIsoTime(value, { naive: "utc", epoch: "ms", keepFraction: true });
var CARRIER_ID = "colisweb";
var HOST = "www.colisweb.com";
var PLAUSIBLE = carrierPattern("colisweb");
var MILESTONES = [
  "deliveryConfirmationDate",
  "pickedUpDate",
  "deliveredDate"
].map((field) => [field, ruleStatus(CARRIER_ID, `milestone:${field}`)]);
async function lookUp(http, code) {
  const body = await requestJson(http, new URL(`https://${HOST}/api/search`), "Colisweb tracking", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ value: code }),
    notFound: [400, 404]
  });
  if (body === null) {
    return null;
  }
  if (!isObject(body) || text(body["searchValue"]) !== code) {
    throw new UnexpectedResponseError("Colisweb answered for another number or in another shape.");
  }
  return body;
}
function toSnapshot(raw, code, report) {
  const step = text(raw["step"]);
  const key = step?.toLowerCase().replace(/[-_]/g, "") ?? null;
  const status = ruleStatus(CARRIER_ID, key, () => {
    report(step ?? "");
  }) ?? [...MILESTONES].reverse().find(([field]) => isoTime(raw[field]) !== null)?.[1] ?? null;
  const delivered = status === "delivered";
  const rescheduling = raw["haveReschedule"] === true || raw["inRescheduleProcess"] === true;
  const from = delivered || rescheduling ? null : isoTime(raw["startsAt"]);
  const to = delivered || rescheduling ? null : isoTime(raw["endsAt"]);
  const history = MILESTONES.flatMap(([field, stage]) => {
    const at = isoTime(raw[field]);
    return at === null ? [] : [{ at, status: stage, rawStatus: field, location: null }];
  });
  const withoutRecipient = Object.fromEntries(
    Object.entries(raw).filter(([key2]) => key2 !== "recipient")
  );
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: step,
    delivered,
    deliveredAt: delivered ? isoTime(raw["deliveredDate"]) : null,
    expectedFrom: from,
    expectedTo: to === from ? null : to,
    url: rulesTrackingUrl(CARRIER_ID, code),
    sender: text(raw["clientName"]),
    history: newestFirst(history),
    raw: withoutRecipient
  });
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code", { once: false });
  return trackEach(barcodes, PLAUSIBLE, async (code) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, code, report);
  });
}
var colisweb = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/colisweb/index.ts must export one provider");
}
var colisweb_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  colisweb_entry_default as default
};
