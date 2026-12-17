// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/matkahuolto/index.ts
var matkahuolto_exports = {};
__export(matkahuolto_exports, {
  matkahuolto: () => matkahuolto
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:kit/time.ts
var formatters = /* @__PURE__ */ new Map();
function formatter(timeZone) {
  let format = formatters.get(timeZone);
  if (format === void 0) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    formatters.set(timeZone, format);
  }
  return format;
}
function wallTimeAt(epochMs, timeZone) {
  const fields = {};
  for (const part of formatter(timeZone).formatToParts(new Date(epochMs))) {
    if (part.type !== "literal") {
      fields[part.type] = Number(part.value);
    }
  }
  const get = (key) => fields[key] ?? 0;
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second")
  };
}
function offsetMs(epochMs, timeZone) {
  const wall = wallTimeAt(epochMs, timeZone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  return asUtc - Math.floor(epochMs / 1e3) * 1e3;
}
function isTimeZone(value) {
  try {
    formatter(value);
    return true;
  } catch {
    return false;
  }
}
function isRealWallTime(time) {
  const probe = new Date(Date.UTC(time.year, time.month - 1, time.day));
  return !Number.isNaN(probe.getTime()) && probe.getUTCFullYear() === time.year && probe.getUTCMonth() === time.month - 1 && probe.getUTCDate() === time.day && time.hour <= 23 && time.minute <= 59 && time.second <= 59;
}
function zonedIso(time, timeZone) {
  const full = { hour: 0, minute: 0, second: 0, ...time };
  if (!isRealWallTime(full) || !isTimeZone(timeZone)) {
    return null;
  }
  const guess = Date.UTC(full.year, full.month - 1, full.day, full.hour, full.minute, full.second);
  const instant = guess - offsetMs(guess - offsetMs(guess, timeZone), timeZone);
  return new Date(instant).toISOString();
}
var DATE_FORMS = {
  DMY: /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/,
  MDY: /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/,
  YMD: /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/
};
var CLOCK = /^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AP])\.?M\.?)?$/i;
function readDate(value, order) {
  const match2 = DATE_FORMS[order].exec(value?.trim() ?? "");
  if (match2 === null) {
    return null;
  }
  const [a, b, c] = [match2[1], match2[2], match2[3]].map(Number);
  if (order === "YMD") return { year: a, month: b, day: c };
  return order === "DMY" ? { year: c, month: b, day: a } : { year: c, month: a, day: b };
}
function readClock(value) {
  const match2 = CLOCK.exec(value?.trim() ?? "");
  if (match2 === null) {
    return null;
  }
  const hour = Number(match2[1]);
  const half = match2[4]?.toUpperCase();
  if (half !== void 0 && (hour < 1 || hour > 12)) {
    return null;
  }
  return {
    hour: half === void 0 ? hour : hour % 12 + (half === "P" ? 12 : 0),
    minute: Number(match2[2]),
    second: Number(match2[3] ?? 0)
  };
}
function localDateTime(date, time, zone, order) {
  const day = readDate(date, order);
  const clock = readClock(time);
  return day === null || clock === null ? null : zonedIso({ ...day, ...clock }, zone);
}

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var expectStatus2 = server.expectStatus;
var objects2 = server.objects;
var readObject = server.readObject;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/matkahuolto/tracking.ts
import { createHash } from "node:crypto";
var CARRIER_ID = "matkahuolto";
var TRACKING_HOST = "wwwservice.matkahuolto.fi";
var TIME_ZONE = "Europe/Helsinki";
var BARCODE_PATTERN = carrierPattern2("matkahuolto");
function publicUrl(barcode) {
  return rulesTrackingUrl2(CARRIER_ID, barcode);
}
async function lookUp(http, barcode) {
  const url = new URL(`https://${TRACKING_HOST}/search/trackingInfo`);
  url.searchParams.set("language", "en");
  url.searchParams.set("parcelNumber", barcode);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  expectStatus2(response, "Matkahuolto tracking", 200);
  const payload = readObject(response, "Matkahuolto tracking");
  if (payload["notFound"] === true) {
    return null;
  }
  if (!("trackingEvents" in payload) && !("parcelNumber" in payload)) {
    throw new UnexpectedResponseError("Matkahuolto tracking answered in an unknown shape.");
  }
  return payload;
}
function match(description, report) {
  if (description === null) {
    return { status: null, label: null };
  }
  const found = rulesStatus2(CARRIER_ID, { text: description.toLowerCase() });
  if (found === null) {
    report("description", createHash("sha256").update(description).digest("hex").slice(0, 16));
    return { status: null, label: null };
  }
  return { status: found.status, label: found.label ?? null };
}
function eventTime(event) {
  return localDateTime(text(event["date"]), text(event["time"]), TIME_ZONE, "DMY");
}
function shopName(place) {
  return text(place?.split(",")[0]?.trim());
}
function trackingSnapshot(raw, barcode, report) {
  const events = objects2(raw["trackingEvents"]);
  const history = [];
  let latest = null;
  for (const event of events) {
    const matched = match(text(event["description"]), report);
    latest ??= { ...matched, event };
    const at = eventTime(event);
    if (at !== null) {
      history.push({
        at,
        status: matched.status,
        rawStatus: matched.label ?? "Unrecognised update",
        location: null
      });
    }
  }
  history.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const status = latest?.status ?? null;
  const delivered = status === "delivered";
  const pickup = status === "at_pickup_point";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(text(raw["parcelNumber"]), barcode),
    status,
    rawStatus: latest?.label ?? null,
    delivered,
    deliveredAt: delivered && latest !== null ? eventTime(latest.event) : null,
    pickup,
    pickupPoint: pickup && latest !== null ? shopName(text(latest.event["place"])) : null,
    url: publicUrl(barcode),
    history,
    raw
  });
}

// providers/matkahuolto/index.ts
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function track(context, barcodes) {
  const report = (kind, key) => {
    context.reportUnknown(kind, key);
  };
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var matkahuolto = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// matkahuolto.entry.ts
var values = Object.values(matkahuolto_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/matkahuolto/index.ts must export one provider");
}
var matkahuolto_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  matkahuolto_entry_default as default
};
