// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/amazon_shipping/index.ts
var amazon_shipping_exports = {};
__export(amazon_shipping_exports, {
  amazonShipping: () => amazonShipping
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
var isoTime2 = server.isoTime;
var readObject = server.readObject;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var zonedIso2 = server.zonedIso;

// providers/amazon_shipping/lookup.ts
var HISTORY_EXPIRED = "SHIPMENT_OLDER_THAN_SUPPORTED_AGE";
var SERVED_SOURCES = /* @__PURE__ */ new Set(["SWA", "MCF"]);
var NOT_SERVED = /* @__PURE__ */ new Set([
  "TRACKING_ID_NOT_FOUND",
  "INVALID_TRACKING_ID",
  "ERROR_INVALID_OFF_AMAZON_ORDER"
]);
var NESTED = ["progressTracker", "eventHistory", "addresses"];
var REGIONS = {
  UK: { tld: "co.uk", locale: "en-GB", zone: "Europe/London" },
  GB: { tld: "co.uk", locale: "en-GB", zone: "Europe/London" },
  IT: { tld: "it", locale: "it", zone: "Europe/Rome" },
  ES: { tld: "es", locale: "es", zone: "Europe/Madrid" }
};
var FRANCE = { tld: "fr", locale: "fr", zone: "Europe/Paris" };
var US = { tld: "com", locale: void 0, zone: null };
function regionFor(barcode) {
  const code = barcode.toUpperCase();
  if (/^TB[ACM]/.test(code) || !/^[A-Z]/.test(code)) {
    return US;
  }
  return REGIONS[code.slice(0, 2)] ?? FRANCE;
}
function publicUrl(barcode) {
  return rulesTrackingUrl2("amazon_shipping", barcode, regionFor(barcode).locale);
}
function decodeNested(payload) {
  const decoded = { ...payload };
  for (const name of NESTED) {
    const value = decoded[name];
    if (typeof value !== "string") {
      continue;
    }
    try {
      decoded[name] = JSON.parse(value);
    } catch {
      throw new UnexpectedResponseError(`Amazon Shipping sent ${name} that is not valid JSON.`);
    }
  }
  if (!isObject2(decoded["progressTracker"])) {
    throw new UnexpectedResponseError("Amazon Shipping answered without a progress tracker.");
  }
  const history = decoded["eventHistory"];
  if (history !== void 0 && history !== null && !isObject2(history)) {
    throw new UnexpectedResponseError(
      "Amazon Shipping sent an event history that is not an object."
    );
  }
  return decoded;
}
async function lookUp(http, barcode, report) {
  const { tld } = regionFor(barcode);
  const path = encodeURIComponent(barcode);
  const response = await http.request(new URL(`https://track.amazon.${tld}/api/tracker/${path}`), {
    headers: {
      accept: "application/json",
      "accept-language": "en-US,en;q=0.9",
      // The tracker's own page, as a browser on it would send; part of the request, so not
      // taken from the shared rules' display link.
      referer: `https://track.amazon.${tld}/tracking/${path}`
    }
  });
  if (response.status !== 200) {
    throw new TransientError(`Amazon Shipping tracking answered HTTP ${response.status}.`);
  }
  const envelope = decodeNested(readObject(response, "Amazon Shipping tracking"));
  const tracker = asObject2(envelope["progressTracker"]);
  const errors = asArray2(tracker["errors"]).map((error) => text(asObject2(error)["errorCode"])).filter((code) => code !== null);
  if (errors.includes(HISTORY_EXPIRED)) {
    return envelope;
  }
  for (const code of errors) {
    if (!NOT_SERVED.has(code)) {
      report("tracker_error", code);
    }
  }
  const source = text(tracker["trackerSource"]);
  if (source !== null && SERVED_SOURCES.has(source) && errors.length === 0) {
    return envelope;
  }
  if (source !== null && !SERVED_SOURCES.has(source) && source !== "UNKNOWN") {
    report("tracker_source", source);
  }
  return null;
}

// providers/amazon_shipping/status.ts
var AMAZON_ID = "amazon";
var GUESSES_ID = "amazon_shipping";
var VAN_LEAVING_MS = 60 * 60 * 1e3;
var key = (code) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
var snake = (code) => code.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[^A-Za-z0-9]+/g, "_").toUpperCase();
function classify(code, report) {
  if (code === null || key(code) === "") {
    return null;
  }
  const exact = rulesStatus2(AMAZON_ID, { code: snake(code) });
  if (exact !== null) {
    return exact.status;
  }
  const guess = rulesStatus2(GUESSES_ID, { text: key(code) });
  if (guess?.status === "unknown") {
    return null;
  }
  report(code);
  return guess?.status ?? null;
}
function locationKey(event) {
  const location = asObject2(event["location"]);
  return Object.keys(location).sort().map((name) => `${name}=${JSON.stringify(location[name])}`).join("|");
}
function orderedEvents(events, parse) {
  const seen = /* @__PURE__ */ new Set();
  const result = [];
  for (const entry of asArray2(events)) {
    const raw = asObject2(entry);
    const moment = parse(raw["eventTime"]);
    if (moment === null) {
      continue;
    }
    const code = text(raw["eventCode"]);
    const location = locationKey(raw);
    const identity = `${moment.sortKey}/${location}/${code ?? ""}`;
    if (!seen.has(identity)) {
      seen.add(identity);
      result.push({ moment, code, location, raw });
    }
  }
  return result.sort((a, b) => a.moment.sortKey - b.moment.sortKey);
}
function vanLeaving(events, index) {
  const departed = events[index];
  const earlier = events.slice(0, index).reverse().find((event) => key(event.code ?? "") === "OUTFORDELIVERY");
  if (departed === void 0 || earlier === void 0) {
    return false;
  }
  const gap = departed.moment.sortKey - earlier.moment.sortKey;
  return earlier.location === departed.location && gap >= 0 && gap <= VAN_LEAVING_MS;
}
function metaValue(metadata, name) {
  const item = metadata[name];
  if (typeof item !== "object" || item === null) {
    return item;
  }
  const value = asObject2(item);
  return value["stringValue"] ?? value["date"] ?? value["value"] ?? null;
}
function resolveStatus2(summary, events, report) {
  const summaryCode = text(metaValue(asObject2(summary["metadata"]), "trackingStatus")) ?? text(summary["status"]);
  const newestCode = events.at(-1)?.code ?? null;
  const fromSummary = classify(summaryCode, report);
  if (fromSummary !== null && key(summaryCode ?? "") !== key(newestCode ?? "")) {
    return { status: fromSummary, rawStatus: summaryCode };
  }
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const code = events[index]?.code ?? null;
    const status = classify(code, report);
    if (status !== null) {
      const refined = key(code ?? "") === "DEPARTED" && vanLeaving(events, index) ? "out_for_delivery" : status;
      return { status: refined, rawStatus: code };
    }
  }
  for (const tag of asArray2(summary["containerStatusTags"])) {
    const status = classify(text(tag), report);
    if (status !== null) {
      return { status, rawStatus: text(tag) };
    }
  }
  return { status: null, rawStatus: summaryCode ?? newestCode };
}

// providers/amazon_shipping/time.ts
var MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
var US_LONG = /^([A-Za-z]{3}) (\d{1,2}), (\d{4})(?:, (\d{1,2}):(\d{2})(?::(\d{2}))? ?([AaPp][Mm]))?$/;
var LOCAL_ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/;
var ODD_SPACES = new RegExp(`[${String.fromCharCode(8239, 160)}]`, "g");
function fromWall(wall, zone) {
  const sortKey = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour ?? 0,
    wall.minute ?? 0,
    wall.second ?? 0
  );
  return { sortKey, iso: zone === null ? null : zonedIso2(wall, zone) };
}
function usLong(value) {
  const match = US_LONG.exec(value);
  if (match === null) {
    return null;
  }
  const month = MONTHS.indexOf((match[1] ?? "").toUpperCase()) + 1;
  let hour = Number(match[4] ?? "0");
  const meridiem = (match[7] ?? "").toUpperCase();
  if (month === 0 || meridiem !== "" && (hour < 1 || hour > 12)) {
    return null;
  }
  if (meridiem !== "") {
    hour = hour % 12 + (meridiem === "PM" ? 12 : 0);
  }
  return {
    year: Number(match[3]),
    month,
    day: Number(match[2]),
    hour,
    minute: Number(match[5] ?? "0"),
    second: Number(match[6] ?? "0")
  };
}
function parseMoment(value, zone) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e11 ? value : value * 1e3;
    return { sortKey: ms, iso: new Date(ms).toISOString() };
  }
  if (typeof value !== "string") {
    return null;
  }
  const cleaned = value.replace(ODD_SPACES, " ").trim();
  const wall = usLong(cleaned);
  if (wall !== null) {
    return fromWall(wall, zone);
  }
  const exact = isoTime2(cleaned, { naive: "reject" });
  if (exact !== null) {
    return { sortKey: Date.parse(exact), iso: exact };
  }
  const local = LOCAL_ISO.exec(cleaned);
  if (local === null) {
    return null;
  }
  const n = (index) => Number(local[index] ?? "0");
  return fromWall(
    { year: n(1), month: n(2), day: n(3), hour: n(4), minute: n(5), second: n(6) },
    zone
  );
}

// providers/amazon_shipping/index.ts
var PLUGIN_ID = "amazon_shipping";
var PLAUSIBLE = carrierPattern2("amazon_shipping");
function sender(raw, summary) {
  return text(asObject2(raw["shipperDetails"])["shipperName"]) ?? text(metaValue(asObject2(summary["metadata"]), "shipperName"));
}
function amazonShippingSnapshot(raw, barcode, report) {
  const { zone } = regionFor(barcode);
  const parse = (value) => parseMoment(value, zone);
  const tracker = asObject2(raw["progressTracker"]);
  const summary = asObject2(tracker["summary"]);
  const events = orderedEvents(asObject2(raw["eventHistory"])["eventHistory"], parse);
  const expired = asArray2(tracker["errors"]).some(
    (error) => asObject2(error)["errorCode"] === HISTORY_EXPIRED
  );
  const { status, rawStatus } = expired ? { status: null, rawStatus: HISTORY_EXPIRED } : resolveStatus2(summary, events, report);
  const delivered = status === "delivered";
  const deliveredEvent = [...events].reverse().find((event) => key(event.code ?? "") === "DELIVERED");
  const metadata = asObject2(summary["metadata"]);
  const expected = parse(
    tracker["expectedDeliveryDate"] ?? metaValue(metadata, "expectedDeliveryDate")
  );
  const history = events.flatMap(
    (event) => event.moment.iso === null || event.code === null ? [] : [
      {
        at: event.moment.iso,
        rawStatus: event.code,
        status: classify(event.code, () => void 0),
        location: null
      }
    ]
  );
  return snapshot2({
    carrier: AMAZON_ID,
    trackingNumber: barcode,
    status,
    rawStatus,
    delivered,
    deliveredAt: delivered ? deliveredEvent?.moment.iso ?? parse(metaValue(metadata, "deliveryDate"))?.iso ?? null : null,
    expectedFrom: delivered || expired ? null : expected?.iso ?? null,
    pickup: status === "at_pickup_point",
    url: publicUrl(barcode),
    sender: sender(raw, summary),
    history: history.reverse(),
    raw
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
var TRACKER_LIMIT = { intervalMs: 6e3, burst: 2 };
var amazonShipping = defineCarrier2({
  id: PLUGIN_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      "track.amazon.com": TRACKER_LIMIT,
      "track.amazon.co.uk": TRACKER_LIMIT,
      "track.amazon.fr": TRACKER_LIMIT,
      "track.amazon.it": TRACKER_LIMIT,
      "track.amazon.es": TRACKER_LIMIT,
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track: (context, barcodes) => trackEach2(barcodes, PLAUSIBLE, async (barcode) => {
    const raw = await lookUp(context.http, barcode, (kind, value) => {
      context.reportUnknown(kind, value);
    });
    return raw === null ? null : amazonShippingSnapshot(raw, barcode, (code) => {
      context.reportUnknown("status_code", code);
    });
  })
});

// amazon_shipping.entry.ts
var values = Object.values(amazon_shipping_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/amazon_shipping/index.ts must export one provider");
}
var amazon_shipping_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  amazon_shipping_entry_default as default
};
