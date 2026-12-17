// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/orlen_paczka/index.ts
var orlen_paczka_exports = {};
__export(orlen_paczka_exports, {
  orlenPaczka: () => orlenPaczka
});
import { z } from "zod";
import { defineCarrier, trackEach } from "open-parcels/provider";

// providers/orlen_paczka/shared.ts
import { rulesStatus, text as kitText, zonedIso } from "open-parcels/provider";
import { asObject, isObject } from "open-parcels/provider";
var CARRIER_ID = "orlen_paczka";
var TRACKING_HOST = "nadaj.orlenpaczka.pl";
var text = (value) => kitText(value, { numbers: false });
function code(value) {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : text(value);
}
function isoTime(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}), (\d{2}):(\d{2})$/.exec(text(value) ?? "");
  if (match === null) {
    return null;
  }
  const [day, month, year, hour, minute] = match.slice(1).map(Number);
  return zonedIso(
    { year: year ?? 0, month: month ?? 0, day: day ?? 0, hour: hour ?? 0, minute: minute ?? 0 },
    "Europe/Warsaw"
  );
}
function mapCode(eventCode, label) {
  if (eventCode === null) {
    return null;
  }
  const mapped = rulesStatus(CARRIER_ID, {
    code: eventCode,
    text: label?.toLowerCase() ?? "",
    fields: { event: eventCode }
  });
  return mapped?.status ?? null;
}

// providers/orlen_paczka/tracking.ts
import {
  carrierPattern,
  echoRef,
  rulesTrackingUrl,
  snapshot,
  TransientError,
  UnexpectedResponseError
} from "open-parcels/provider";
var BARCODE_PATTERN = carrierPattern("orlen_paczka");
var PREFIX = "callback(";
var SUFFIX = ");";
var KEPT_ERRORS = /* @__PURE__ */ new Set([1003, 1004]);
async function lookUp(http, barcode) {
  const url = new URL(`https://${TRACKING_HOST}/parcel/api-status`);
  url.searchParams.set("id", barcode);
  url.searchParams.set("jsonp", "callback");
  const response = await http.request(url, { timeoutMs: 2e4 });
  if (response.status !== 200) {
    throw new TransientError(`ORLEN Paczka tracking answered HTTP ${response.status}.`);
  }
  const body = response.body.trim();
  if (!body.startsWith(PREFIX) || !body.endsWith(SUFFIX)) {
    throw new UnexpectedResponseError("ORLEN Paczka did not answer with the expected wrapper.");
  }
  let payload;
  try {
    payload = JSON.parse(body.slice(PREFIX.length, -SUFFIX.length));
  } catch {
    throw new UnexpectedResponseError("ORLEN Paczka did not answer with JSON.");
  }
  if (!isObject(payload)) {
    throw new UnexpectedResponseError("ORLEN Paczka did not answer with an object.");
  }
  const error = payload["err"];
  if (typeof error === "number" && KEPT_ERRORS.has(error)) {
    return { untrackable: String(error) };
  }
  const history = payload["history"];
  if (payload["status"] === "" && (!Array.isArray(history) || history.length === 0)) {
    return null;
  }
  if (payload["status"] !== "OK" || !Array.isArray(history)) {
    throw new UnexpectedResponseError("ORLEN Paczka answered with an unexpected envelope.");
  }
  return { raw: payload };
}
function readEvents(raw) {
  const list = Array.isArray(raw["history"]) ? raw["history"] : [];
  const events = [];
  for (const entry of list) {
    const event = asObject(entry);
    const at = isoTime(event["date"]);
    const eventCode = code(event["code"]);
    const label = text(event["label"]);
    const rawStatus = label ?? text(event["labelShort"]) ?? eventCode;
    if (at === null || rawStatus === null) {
      continue;
    }
    events.push({ at, rawStatus, status: mapCode(eventCode, label), location: null });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function untrackableSnapshot(barcode, error) {
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status: null,
    rawStatus: `err ${error}`,
    raw: { err: error }
  });
}
function trackingSnapshot(raw, barcode, report) {
  const list = Array.isArray(raw["history"]) ? raw["history"] : [];
  const latest = asObject(list.at(-1));
  const latestCode = code(latest["code"]);
  const label = text(latest["label"]);
  const status = mapCode(latestCode, label);
  if (latestCode !== null && status === null) {
    report(latestCode);
  }
  const delivered = status === "delivered";
  const safe = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== "historyHtml"));
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef(text(raw["truckNo"]) ?? text(raw["number"]), barcode),
    status,
    rawStatus: label ?? text(raw["label"]) ?? latestCode,
    delivered,
    deliveredAt: delivered ? isoTime(latest["date"]) : null,
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    history: readEvents(raw),
    raw: safe
  });
}

// providers/orlen_paczka/index.ts
var configSchema = z.looseObject({});
var secretSchema = z.null();
function track(context, barcodes) {
  const report = (code2) => {
    context.reportUnknown("status_code", code2);
  };
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const result = await lookUp(context.http, barcode);
    if (result === null) {
      return null;
    }
    if ("untrackable" in result) {
      context.reportUnknown("error_code", result.untrackable);
      return untrackableSnapshot(barcode, result.untrackable);
    }
    return trackingSnapshot(result.raw, barcode, report);
  });
}
var orlenPaczka = defineCarrier({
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

// orlen_paczka.entry.ts
var values = Object.values(orlen_paczka_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/orlen_paczka/index.ts must export one provider");
}
var orlen_paczka_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  orlen_paczka_entry_default as default
};
