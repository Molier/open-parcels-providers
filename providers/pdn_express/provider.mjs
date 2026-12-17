// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/pdn_express/index.ts
var pdn_express_exports = {};
__export(pdn_express_exports, {
  pdnExpress: () => pdnExpress
});
import { z } from "zod";
import { defineCarrier, trackEach } from "open-parcels/provider";

// providers/pdn_express/shared.ts
import {
  isoTime,
  ruleStatus,
  text as kitText,
  rulesTrackingUrl
} from "open-parcels/provider";
import { asObject, isObject, newestFirst } from "open-parcels/provider";
var CARRIER_ID = "pdn_express";
var TRACKING_HOST = "pdn.express";
var text = (value) => kitText(value, { numbers: false });
function mapCode(code, report) {
  if (code === null) {
    return null;
  }
  const status = ruleStatus(CARRIER_ID, code, report);
  return status === "unknown" ? null : status;
}
var OFFSET_PATTERN = /^UTC([+-])(\d{1,2})(?::?(\d{2}))?$/;
var LOCAL_PATTERN = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/;
function eventTime(event) {
  const local = LOCAL_PATTERN.exec(text(event["eventTime"]) ?? "");
  const offset = OFFSET_PATTERN.exec(text(event["utcTimezone"]) ?? "");
  if (local === null || offset === null) {
    return null;
  }
  const hours = (offset[2] ?? "0").padStart(2, "0");
  const minutes = offset[3] ?? "00";
  return isoTime(`${local[1] ?? ""}T${local[2] ?? ""}`, {
    naive: { offset: `${offset[1] ?? "+"}${hours}:${minutes}` }
  });
}
function publicUrl(barcode) {
  return rulesTrackingUrl(CARRIER_ID, barcode);
}

// providers/pdn_express/tracking.ts
import {
  carrierPattern,
  snapshot,
  TransientError,
  UnexpectedResponseError,
  readJson,
  echoRef
} from "open-parcels/provider";
var BARCODE_PATTERN = carrierPattern("pdn_express");
var RETRYABLE_ERROR = "upstream";
function parseBody(body) {
  if (!isObject(body)) {
    throw new UnexpectedResponseError("PDN Express did not answer with a JSON object.");
  }
  if (body["ok"] !== true) {
    if (body["error"] === RETRYABLE_ERROR) {
      throw new TransientError("PDN Express reported a temporary backend problem.");
    }
    throw new UnexpectedResponseError("PDN Express answered with an unknown failure envelope.");
  }
  const data = body["data"];
  const entry = Array.isArray(data) ? data[0] : void 0;
  if (!isObject(entry)) {
    throw new UnexpectedResponseError("PDN Express answered without an entry.");
  }
  return entry;
}
async function lookUp(http, barcode) {
  const response = await http.request(new URL(`https://${TRACKING_HOST}/api/track`), {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ action: "search", orderNos: barcode, locale: "en" })
  });
  if (response.status !== 200) {
    throw new TransientError(`PDN Express tracking answered HTTP ${response.status}.`);
  }
  const body = readJson(response, "PDN Express tracking");
  const entry = parseBody(body);
  if (entry["orderNo"] !== barcode) {
    return null;
  }
  const events = entry["events"];
  return Array.isArray(events) && events.length > 0 ? entry : null;
}
function stageName(event) {
  return text(asObject(event["statusCodeConfig"])["lanName"]);
}
function readEvents(raw) {
  const events = Array.isArray(raw["events"]) ? raw["events"] : [];
  return events.filter(isObject);
}
function pickupSite(events) {
  for (const event of events) {
    const site = event["pickupSite"];
    if (isObject(site) && Object.keys(site).length > 0) {
      return { seen: true, name: text(site["pudoShopName"]) };
    }
  }
  return { seen: false, name: null };
}
function trackingSnapshot(raw, barcode, report) {
  const events = readEvents(raw);
  const history = [];
  let current = null;
  for (const event of events) {
    const code = text(event["eventCode"]);
    const status2 = mapCode(code, report);
    if (current === null && status2 !== null) {
      current = { event, status: status2 };
    }
    const at = eventTime(event);
    const rawStatus = text(event["eventDesc"]) ?? code ?? stageName(event);
    if (at !== null && rawStatus !== null) {
      history.push({ at, status: status2, rawStatus, location: text(event["eventLocation"]) });
    }
  }
  const status = current?.status ?? null;
  const delivered = status === "delivered";
  const site = pickupSite(events);
  const pickup = status === "at_pickup_point" || site.seen && status !== "delivered" && status !== "returning";
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef(text(raw["orderNo"]), barcode),
    status,
    rawStatus: current === null ? null : text(current.event["eventDesc"]) ?? text(current.event["eventCode"]),
    delivered,
    deliveredAt: delivered && current !== null ? eventTime(current.event) : null,
    pickup,
    pickupPoint: pickup ? site.name : null,
    url: publicUrl(barcode),
    history: newestFirst(history),
    raw
  });
}

// providers/pdn_express/index.ts
var configSchema = z.looseObject({});
var secretSchema = z.null();
function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var pdnExpress = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 4e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// pdn_express.entry.ts
var values = Object.values(pdn_express_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/pdn_express/index.ts must export one provider");
}
var pdn_express_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  pdn_express_entry_default as default
};
