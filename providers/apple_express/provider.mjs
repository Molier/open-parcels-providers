// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/apple_express/index.ts
var apple_express_exports = {};
__export(apple_express_exports, {
  appleExpress: () => appleExpress
});
import { z as z2 } from "zod";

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
var isTimeZone2 = server.isTimeZone;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var zonedIso2 = server.zonedIso;

// providers/apple_express/index.ts
var CARRIER_ID = "apple_express";
var API_HOST = "trackapi.appleexpress.com";
var PLAUSIBLE = carrierPattern2("apple_express");
var DEFAULT_ZONE = "America/Toronto";
var WINDOW_MS = 6 * 60 * 60 * 1e3;
var MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december"
];
var SENTENCE_TIME = /^([A-Za-z]+) (\d{1,2}), (\d{4}) (\d{1,2}):(\d{2}) ([AP]M)$/i;
function sentenceTime(value, prefix, zone) {
  const sentence = text(value);
  if (sentence?.startsWith(prefix) !== true) {
    return null;
  }
  const match = SENTENCE_TIME.exec(sentence.slice(prefix.length).trim());
  const month = MONTHS.indexOf((match?.[1] ?? "").toLowerCase()) + 1;
  const hour = Number(match?.[4]);
  if (match === null || month === 0 || hour < 1 || hour > 12) {
    return null;
  }
  return zonedIso2(
    {
      year: Number(match[3]),
      month,
      day: Number(match[2]),
      hour: hour % 12 + ((match[6] ?? "").toUpperCase() === "PM" ? 12 : 0),
      minute: Number(match[5])
    },
    zone
  );
}
async function lookUp(http, barcode) {
  const response = await http.request(
    new URL(`https://${API_HOST}/api/track/order/${encodeURIComponent(barcode)}/language/en`),
    { headers: { accept: "application/json" } }
  );
  if (response.status !== 200) {
    throw new TransientError(`Apple Express tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "Apple Express tracking");
  if ("orderDetails" in payload && payload["orderDetails"] === null && (payload["statusDetails"] ?? null) === null) {
    return null;
  }
  if (!isObject2(payload["orderDetails"]) || !Array.isArray(payload["statusDetails"])) {
    throw new UnexpectedResponseError("Apple Express tracking answered without order or status.");
  }
  return payload;
}
function appleExpressSnapshot(raw, barcode, zone, report) {
  const order = asObject2(raw["orderDetails"]);
  const current = text(order["currentStatus"]);
  const status = ruleStatus2(CARRIER_ID, current);
  const history = [];
  const unmapped = /* @__PURE__ */ new Set();
  for (const entry of asArray2(raw["statusDetails"])) {
    const event = asObject2(entry);
    const code2 = text(event["status"]);
    const at = isoTime2(event["generatedAt"], { naive: { zone } });
    const mapped = ruleStatus2(CARRIER_ID, code2, (key) => unmapped.add(key));
    const rawStatus = text(event["statusDescriptionOverride"]) ?? code2;
    if (at !== null && rawStatus !== null) {
      history.push({
        at,
        rawStatus,
        status: mapped,
        location: null
      });
    }
  }
  if (current !== null && status === null) {
    unmapped.add(current);
  }
  unmapped.forEach(report);
  const delivered = status === "delivered";
  const windowEnd = delivered ? null : sentenceTime(order["statusChangeText"], "Estimated Delivery:", zone);
  const code = text(order["appleTrackingNumber"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: current,
    delivered,
    deliveredAt: delivered ? sentenceTime(order["statusChangeText"], "Delivered ", zone) : null,
    expectedFrom: windowEnd === null ? null : new Date(Date.parse(windowEnd) - WINDOW_MS).toISOString(),
    expectedTo: windowEnd,
    url: rulesTrackingUrl2(CARRIER_ID, code),
    history: newestFirst2(history),
    raw
  });
}
var configSchema = z2.looseObject({
  timeZone: z2.string().refine(isTimeZone2, "Not a known time zone.").optional().describe("Time zone of the delivery area; Apple Express times carry no offset.").meta({ title: "Time zone" })
});
var secretSchema = z2.null();
var appleExpress = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  // The tracker allows 25 lookups per code per hour; this stays far below that.
  http: {
    limits: { [API_HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track: (context, barcodes) => trackEach2(barcodes, PLAUSIBLE, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : appleExpressSnapshot(raw, barcode, context.config.timeZone ?? DEFAULT_ZONE, (value) => {
      context.reportUnknown("status_text", value);
    });
  })
});

// apple_express.entry.ts
var values = Object.values(apple_express_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/apple_express/index.ts must export one provider");
}
var apple_express_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  apple_express_entry_default as default
};
