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
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";
var GENERIC_POSTCODE = /^[A-Z0-9 -]{3,10}$/i;
var CLEANERS = {
  upper: (value) => value.trim().toUpperCase(),
  compact: (value) => value.replace(/\s+/g, "").toUpperCase(),
  spaced: (value) => value.trim().toUpperCase().replace(/\s+/g, " ")
};
function postcodeSchema(options = {}) {
  const pattern = options.pattern ?? GENERIC_POSTCODE;
  const clean = options.clean ?? "trim";
  if (clean === "none") return z.string().regex(pattern);
  if (clean === "trim") return z.string().trim().regex(pattern);
  return z.string().transform(CLEANERS[clean]).pipe(z.string().regex(pattern));
}

// open-parcels-api:api
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var objects2 = server.objects;
var parseJsonBody2 = server.parseJsonBody;
var readJson2 = server.readJson;
var recipientPostcode2 = server.recipientPostcode;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/trunkrs/index.ts
var LOCAL_TIME = { naive: { zone: "Europe/Amsterdam" }, epoch: "ms" };
var CARRIER_ID = "trunkrs";
var API_HOST = "api.trunkrs.app";
var BARCODE_PATTERN = carrierPattern2("trunkrs");
var configSchema = z2.looseObject({
  /** The receiver's postcode. Trunkrs only answers for a parcel number together with it. */
  postalCode: postcodeSchema({ clean: "none", pattern: /^[\s\S]+$/ }).optional().meta({ title: "Postcode" })
});
var secretSchema = z2.null();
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
  if (response.status === 401 && isObject2(parseJsonBody2(response.body))) {
    return null;
  }
  expectStatus2(response, "Trunkrs", 200);
  if (response.body.trim() === "") {
    return null;
  }
  const payload = readJson2(response, "Trunkrs");
  return isObject2(payload) ? payload : null;
}
function mapState(state) {
  return ruleStatus2(CARRIER_ID, state);
}
function history(raw) {
  const events = [];
  for (const attempt of objects2(raw["deliveryAttempts"])) {
    const at = isoTime2(attempt["setAt"], LOCAL_TIME);
    const state = text(attempt["stateName"]);
    if (at !== null && state !== null) {
      events.push({ at, status: mapState(state), rawStatus: state, location: null });
    }
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function trunkrsSnapshot(raw, barcode, postcode, report) {
  const current = asObject2(raw["currentState"]);
  const state = text(current["stateName"]);
  const status = mapState(state);
  if (state !== null && status === null) {
    report(state);
  }
  const delivered = status === "delivered";
  const slot = asObject2(raw["timeSlot"]);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: state,
    delivered,
    deliveredAt: delivered ? isoTime2(current["setAt"], LOCAL_TIME) : null,
    expectedFrom: delivered ? null : isoTime2(slot["from"] ?? slot["low"], LOCAL_TIME),
    expectedTo: delivered ? null : isoTime2(slot["to"] ?? slot["high"], LOCAL_TIME),
    url: rulesTrackingUrl2(CARRIER_ID, barcode, void 0, { postcode }),
    sender: text(raw["senderName"]) ?? text(raw["merchantName"]),
    receiver: text(raw["recipientName"]),
    history: history(raw),
    raw: { ...raw, auditLogs: void 0 }
  });
}
async function track(context, barcodes) {
  const postcode = normalizePostcode(
    recipientPostcode2(context, context.config.postalCode, "Trunkrs")
  );
  const report = (state) => {
    context.reportUnknown("state", state);
  };
  return await trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode, postcode);
    return raw === null ? null : trunkrsSnapshot(raw, barcode, postcode, report);
  });
}
var trunkrs = defineCarrier2({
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
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/trunkrs/index.ts must export one provider");
}
var trunkrs_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  trunkrs_entry_default as default
};
