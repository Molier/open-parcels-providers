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
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var isObject2 = server.isObject;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var zonedIso2 = server.zonedIso;

// providers/orlen_paczka/shared.ts
var CARRIER_ID = "orlen_paczka";
var TRACKING_HOST = "nadaj.orlenpaczka.pl";
var text3 = (value) => text(value, { numbers: false });
function code(value) {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : text3(value);
}
function isoTime2(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}), (\d{2}):(\d{2})$/.exec(text3(value) ?? "");
  if (match === null) {
    return null;
  }
  const [day, month, year, hour, minute] = match.slice(1).map(Number);
  return zonedIso2(
    { year: year ?? 0, month: month ?? 0, day: day ?? 0, hour: hour ?? 0, minute: minute ?? 0 },
    "Europe/Warsaw"
  );
}
function mapCode(eventCode, label) {
  if (eventCode === null) {
    return null;
  }
  const mapped = rulesStatus2(CARRIER_ID, {
    code: eventCode,
    text: label?.toLowerCase() ?? "",
    fields: { event: eventCode }
  });
  return mapped?.status ?? null;
}

// providers/orlen_paczka/tracking.ts
var BARCODE_PATTERN = carrierPattern2("orlen_paczka");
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
  if (!isObject2(payload)) {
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
    const event = asObject2(entry);
    const at = isoTime2(event["date"]);
    const eventCode = code(event["code"]);
    const label = text3(event["label"]);
    const rawStatus = label ?? text3(event["labelShort"]) ?? eventCode;
    if (at === null || rawStatus === null) {
      continue;
    }
    events.push({ at, rawStatus, status: mapCode(eventCode, label), location: null });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function untrackableSnapshot(barcode, error) {
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status: null,
    rawStatus: `err ${error}`,
    raw: { err: error }
  });
}
function trackingSnapshot(raw, barcode, report) {
  const list = Array.isArray(raw["history"]) ? raw["history"] : [];
  const latest = asObject2(list.at(-1));
  const latestCode = code(latest["code"]);
  const label = text3(latest["label"]);
  const status = mapCode(latestCode, label);
  if (latestCode !== null && status === null) {
    report(latestCode);
  }
  const delivered = status === "delivered";
  const safe = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== "historyHtml"));
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(text3(raw["truckNo"]) ?? text3(raw["number"]), barcode),
    status,
    rawStatus: label ?? text3(raw["label"]) ?? latestCode,
    delivered,
    deliveredAt: delivered ? isoTime2(latest["date"]) : null,
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history: readEvents(raw),
    raw: safe
  });
}

// providers/orlen_paczka/index.ts
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
function track(context, barcodes) {
  const report = (code2) => {
    context.reportUnknown("status_code", code2);
  };
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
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
var orlenPaczka = defineCarrier2({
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
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/orlen_paczka/index.ts must export one provider");
}
var orlen_paczka_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  orlen_paczka_entry_default as default
};
