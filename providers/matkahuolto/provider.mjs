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
import { z } from "zod";
import { defineCarrier, trackEach } from "open-parcels/provider";

// providers/matkahuolto/tracking.ts
import { createHash } from "node:crypto";
import {
  carrierPattern,
  snapshot,
  UnexpectedResponseError,
  localDateTime,
  expectStatus,
  rulesStatus,
  objects,
  readObject,
  text,
  echoRef,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "matkahuolto";
var TRACKING_HOST = "wwwservice.matkahuolto.fi";
var TIME_ZONE = "Europe/Helsinki";
var BARCODE_PATTERN = carrierPattern("matkahuolto");
function publicUrl(barcode) {
  return rulesTrackingUrl(CARRIER_ID, barcode);
}
async function lookUp(http, barcode) {
  const url = new URL(`https://${TRACKING_HOST}/search/trackingInfo`);
  url.searchParams.set("language", "en");
  url.searchParams.set("parcelNumber", barcode);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  expectStatus(response, "Matkahuolto tracking", 200);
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
  const found = rulesStatus(CARRIER_ID, { text: description.toLowerCase() });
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
  const events = objects(raw["trackingEvents"]);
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
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef(text(raw["parcelNumber"]), barcode),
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
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = (kind, key) => {
    context.reportUnknown(kind, key);
  };
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var matkahuolto = defineCarrier({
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
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/matkahuolto/index.ts must export one provider");
}
var matkahuolto_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  matkahuolto_entry_default as default
};
