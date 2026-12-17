// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/trunkrs/index.ts
var trunkrs_exports = {};
__export(trunkrs_exports, {
  trunkrs: () => trunkrs
});
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  recipientPostcode,
  ruleStatus,
  rulesTrackingUrl,
  snapshot,
  postcodeSchema,
  trackEach
} from "open-parcels/provider";
import {
  asObject,
  expectStatus,
  isObject,
  isoTime,
  objects,
  parseJsonBody,
  readJson,
  text
} from "open-parcels/provider";
var LOCAL_TIME = { naive: { zone: "Europe/Amsterdam" }, epoch: "ms" };
var CARRIER_ID = "trunkrs";
var API_HOST = "api.trunkrs.app";
var BARCODE_PATTERN = carrierPattern("trunkrs");
var configSchema = z.looseObject({
  /** The receiver's postcode. Trunkrs only answers for a parcel number together with it. */
  postalCode: postcodeSchema({ clean: "none", pattern: /^[\s\S]+$/ }).optional().meta({ title: "Postcode" })
});
var secretSchema = z.null();
function normalizePostcode(value) {
  return value.replace(/\s+/g, "").toUpperCase();
}
async function lookUp(http, barcode, postcode) {
  const pair = Buffer.from(`${barcode}:${postcode}`).toString("base64");
  const response = await http.request(new URL(`https://${API_HOST}/v2/tracing/details`), {
    headers: { accept: "application/json", authorization: `Basic ${pair}` }
  });
  if (response.status === 404) {
    return null;
  }
  if (response.status === 401 && isObject(parseJsonBody(response.body))) {
    return null;
  }
  expectStatus(response, "Trunkrs", 200);
  if (response.body.trim() === "") {
    return null;
  }
  const payload = readJson(response, "Trunkrs");
  return isObject(payload) ? payload : null;
}
function mapState(state) {
  return ruleStatus(CARRIER_ID, state);
}
function history(raw) {
  const events = [];
  for (const attempt of objects(raw["deliveryAttempts"])) {
    const at = isoTime(attempt["setAt"], LOCAL_TIME);
    const state = text(attempt["stateName"]);
    if (at !== null && state !== null) {
      events.push({ at, status: mapState(state), rawStatus: state, location: null });
    }
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function trunkrsSnapshot(raw, barcode, postcode, report) {
  const current = asObject(raw["currentState"]);
  const state = text(current["stateName"]);
  const status = mapState(state);
  if (state !== null && status === null) {
    report(state);
  }
  const delivered = status === "delivered";
  const slot = asObject(raw["timeSlot"]);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: state,
    delivered,
    deliveredAt: delivered ? isoTime(current["setAt"], LOCAL_TIME) : null,
    expectedFrom: delivered ? null : isoTime(slot["from"] ?? slot["low"], LOCAL_TIME),
    expectedTo: delivered ? null : isoTime(slot["to"] ?? slot["high"], LOCAL_TIME),
    url: rulesTrackingUrl(CARRIER_ID, barcode, void 0, { postcode }),
    sender: text(raw["senderName"]) ?? text(raw["merchantName"]),
    receiver: text(raw["recipientName"]),
    history: history(raw),
    raw: { ...raw, auditLogs: void 0 }
  });
}
async function track(context, barcodes) {
  const postcode = normalizePostcode(
    recipientPostcode(context, context.config.postalCode, "Trunkrs")
  );
  const report = (state) => {
    context.reportUnknown("state", state);
  };
  return await trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode, postcode);
    return raw === null ? null : trunkrsSnapshot(raw, barcode, postcode, report);
  });
}
var trunkrs = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [API_HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// trunkrs.entry.ts
var values = Object.values(trunkrs_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/trunkrs/index.ts must export one provider");
}
var trunkrs_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  trunkrs_entry_default as default
};
