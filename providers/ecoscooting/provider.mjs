// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/ecoscooting/index.ts
var ecoscooting_exports = {};
__export(ecoscooting_exports, {
  ecoscooting: () => ecoscooting
});
import { z } from "zod";
import {
  carrierPattern,
  carrierKey,
  defineCarrier,
  snapshot,
  UnexpectedResponseError,
  weightKg,
  asObject,
  num,
  objects,
  readObject,
  ruleStatus,
  text,
  epochIso,
  isoTime,
  newestFirst,
  expectStatus,
  trackEach,
  unknownReporter,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "ecoscooting";
var HOST = "de-link.cainiao.com";
var NOT_FOUND = "P-011-0201-00-00-502";
var HOUR_MS = 36e5;
var PLAUSIBLE = carrierPattern("ecoscooting");
function statusOf(code) {
  const key = code?.toUpperCase() ?? null;
  return ruleStatus(CARRIER_ID, key);
}
async function lookUp(http, code) {
  const body = new URLSearchParams({
    logistics_interface: JSON.stringify({ mailNo: code, locale: "en_US", role: "endUser" }),
    msg_type: "CN_OVERSEA_LOGISTICS_INQUIRY_TRACKING",
    logistic_provider_id: carrierKey(CARRIER_ID, "logistic_provider_id"),
    data_digest: "x",
    to_code: "CNL_EU"
  });
  const response = await http.request(new URL(`https://${HOST}/gateway/link.do`), {
    method: "POST",
    headers: { accept: "application/json" },
    body
  });
  expectStatus(response, "Ecoscooting tracking");
  const payload = readObject(response, "Ecoscooting tracking");
  if (payload["success"] === "true" || payload["success"] === true) {
    const reported = text(asObject(payload["packageParam"])["trackingNumber"]);
    if (reported !== null && reported.toUpperCase() !== code) {
      throw new UnexpectedResponseError("Ecoscooting answered for a different reference.");
    }
    return payload;
  }
  if (payload["errorCode"] === NOT_FOUND) {
    return null;
  }
  throw new UnexpectedResponseError("Ecoscooting answered with an unknown error envelope.");
}
var eventTime = (event) => isoTime(event["opTimestamp"], { naive: "reject", epoch: "auto", epochStrings: true });
function history(events) {
  const result = [];
  for (const event of events) {
    const at = eventTime(event);
    const code = text(event["actionCode"]);
    const rawStatus = text(event["statusName"]) ?? text(event["description"]) ?? code;
    if (at !== null && rawStatus !== null) {
      result.push({ at, rawStatus, status: statusOf(code), location: null });
    }
  }
  return newestFirst(result);
}
function endOfDeliveryDay(event) {
  const at = eventTime(event);
  const offset = num(event["timezone"]);
  if (at === null || offset === null || !Number.isInteger(offset)) {
    return null;
  }
  const local = new Date(Date.parse(at) + offset * HOUR_MS);
  local.setUTCHours(23, 59, 59, 0);
  return epochIso(local.getTime() - offset * HOUR_MS, "auto");
}
function pickupPoint(raw) {
  const station = asObject(raw["popStationParam"]);
  const parts = [station["stationName"], station["detailAddress"]].flatMap((value) => (text(value) ?? "").split(",")).map((part) => part.trim()).filter((part) => part !== "" && part.toUpperCase() !== "NAN");
  return parts.length === 0 ? null : parts.join(", ");
}
function readWeight(raw) {
  const weight = asObject(asObject(raw["packageParam"])["dimWeight"]);
  const grams = num(weight["weight"]);
  return grams !== null && text(weight["weightUnit"])?.toLowerCase() === "g" ? weightKg(Math.round(grams), "g", { positive: false }) : null;
}
function toSnapshot(raw, barcode, report) {
  const events = objects(raw["statuses"]);
  const newest = events[0] ?? {};
  const code = text(newest["actionCode"]);
  let status = statusOf(code);
  if (code !== null && status === null) {
    report(code);
  }
  status ??= events.map((event) => statusOf(text(event["actionCode"]))).find((s) => s !== null) ?? null;
  const first = (wanted) => events.find((event) => statusOf(text(event["actionCode"])) === wanted);
  const departed = status === "out_for_delivery" ? first("out_for_delivery") : void 0;
  const signed = status === "delivered" ? first("delivered") : void 0;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(newest["statusName"]) ?? text(newest["description"]) ?? code,
    deliveredAt: signed === void 0 ? null : eventTime(signed),
    expectedFrom: departed === void 0 ? null : eventTime(departed),
    expectedTo: departed === void 0 ? null : endOfDeliveryDay(departed),
    pickup: status === "at_pickup_point",
    pickupPoint: pickupPoint(raw),
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    weightKg: readWeight(raw),
    history: history(events),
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
var ecoscooting = defineCarrier({
  id: CARRIER_ID,
  configSchema: z.looseObject({}),
  secretSchema: z.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// ecoscooting.entry.ts
var values = Object.values(ecoscooting_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/ecoscooting/index.ts must export one provider");
}
var ecoscooting_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  ecoscooting_entry_default as default
};
