// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/cdl/index.ts
var cdl_exports = {};
__export(cdl_exports, {
  cdl: () => cdl
});
import { z } from "zod";
import {
  carrierPattern,
  asArray,
  asObject,
  defineCarrier,
  isObject,
  parseLocal,
  readJson,
  ruleStatus,
  snapshot,
  text,
  trackEach,
  TransientError,
  UnexpectedResponseError,
  unknownReporter,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "cdl";
var HOST = "apps.cdldelivers.com";
var ZONE = "America/New_York";
var PLAUSIBLE = carrierPattern("cdl");
var MAX_BYTES = 4 * 1024 * 1024;
var COMPLETION = "delivery complete";
function normalizeCode(value) {
  const code = value.trim().toUpperCase();
  const order = /^(\d{9})(\d)$/.exec(code);
  return order === null ? code : `${order[1]}-${order[2]}`;
}
async function lookUp(http, code) {
  const url = new URL(`https://${HOST}/Tracking-Page-API/Tracking/details`);
  url.searchParams.set("value", code);
  const response = await http.request(url, {
    headers: { accept: "application/json" },
    redirect: "manual",
    maxBytes: MAX_BYTES
  });
  if (response.status === 204) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`CDL tracking answered HTTP ${response.status}.`);
  }
  const body = readJson(response, "CDL tracking");
  if (!isObject(body) || !Array.isArray(body["trackingEvents"]) || !isObject(body["trackingInformation"])) {
    throw new UnexpectedResponseError("CDL tracking answered in an unexpected shape.");
  }
  const reference = text(asObject(body["trackingInformation"])["referenceNumber"])?.toUpperCase();
  return reference === code ? body : null;
}
function scans(raw) {
  const seen = /* @__PURE__ */ new Set();
  const result = [];
  for (const entry of asArray(raw["trackingEvents"])) {
    const event = asObject(entry);
    const wording = text(event["trackingEvent"]);
    const at = parseLocal(event["trackingEventTimestamp"], ZONE);
    const key = `${wording ?? ""}|${at ?? ""}`;
    if (wording !== null && at !== null && !seen.has(key)) {
      seen.add(key);
      result.push({ at, wording });
    }
  }
  const minute = (scan) => Math.floor(Date.parse(scan.at) / 6e4);
  const done = (scan) => scan.wording.toLowerCase() === COMPLETION ? 1 : 0;
  return result.sort(
    (a, b) => minute(a) - minute(b) || done(a) - done(b) || Date.parse(a.at) - Date.parse(b.at)
  );
}
function toSnapshot(raw, code, report) {
  const ordered = scans(raw);
  const map = (wording, rep) => ruleStatus(CARRIER_ID, wording.toLowerCase(), rep);
  const completion = ordered.findLast((scan) => scan.wording.toLowerCase() === COMPLETION);
  const newest = ordered.at(-1);
  if (newest !== void 0 && completion === void 0) {
    map(newest.wording, report);
  }
  const status = completion === void 0 ? ordered.map((scan) => map(scan.wording)).findLast((mapped) => mapped !== null) ?? null : "delivered";
  const history = ordered.map((scan) => ({
    at: scan.at,
    rawStatus: scan.wording,
    status: map(scan.wording),
    location: null
  })).reverse();
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: completion?.wording ?? newest?.wording ?? null,
    delivered: completion !== void 0,
    deliveredAt: completion?.at ?? null,
    url: rulesTrackingUrl(CARRIER_ID, code),
    history,
    // Only the scans: the full answer carries delivery photos and addresses.
    raw: { trackingEvents: ordered }
  });
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code", { once: false });
  const options = { plausible: PLAUSIBLE, normalize: normalizeCode, dedupe: false };
  return trackEach(barcodes, options, async (code, barcode) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, barcode, report);
  });
}
var cdl = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// cdl.entry.ts
var values = Object.values(cdl_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/cdl/index.ts must export one provider");
}
var cdl_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  cdl_entry_default as default
};
