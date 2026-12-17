// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/paack/index.ts
var paack_exports = {};
__export(paack_exports, {
  paack: () => paack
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
var InvalidConfigError = server.InvalidConfigError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/paack/shared.ts
var CARRIER_ID = "paack";
var TRACKING_HOST = "paack.co";
var text3 = (value) => text(value, { numbers: false });
var isoTime3 = (value) => isoTime2(value, { naive: { zone: "Europe/Madrid" }, epoch: "ms" });
function mapLabel(label) {
  return ruleStatus2(CARRIER_ID, label);
}

// providers/paack/page.ts
var MARKER = "window.__remixContext = ";
function objectEnd(body, start) {
  let depth = 0;
  let inString = false;
  for (let index = start; index < body.length; index += 1) {
    const char = body[index];
    if (inString) {
      if (char === "\\") {
        index += 1;
      } else if (char === '"') {
        inString = false;
      }
    } else if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return index + 1;
      }
    }
  }
  return -1;
}
function readOrder(body) {
  const position = body.indexOf(MARKER);
  if (position < 0) {
    if (body.includes("Order not found") || body.includes("Incorrect order number")) {
      return null;
    }
    throw new UnexpectedResponseError("Paack tracking page has no route data.");
  }
  const start = body.indexOf("{", position + MARKER.length);
  const end = start < 0 ? -1 : objectEnd(body, start);
  if (end < 0) {
    throw new UnexpectedResponseError("Paack route data is cut off.");
  }
  let context;
  try {
    context = JSON.parse(body.slice(start, end));
  } catch {
    throw new UnexpectedResponseError("Paack route data is not JSON.");
  }
  const loaderData = asObject2(asObject2(asObject2(context)["state"])["loaderData"]);
  const order = loaderData["routes/tracking.order"];
  if (typeof order !== "object" || order === null || Array.isArray(order)) {
    throw new UnexpectedResponseError("Paack route data has no order.");
  }
  const track2 = order["orderTrackData"];
  return typeof track2 === "object" && track2 !== null ? order : null;
}

// providers/paack/tracking.ts
var BARCODE_PATTERN = carrierPattern2("paack");
var POSTCODE_PATTERN = /^[A-Z0-9 -]{3,10}$/i;
function isPlausible(barcode, postalCode) {
  return BARCODE_PATTERN.test(barcode) && POSTCODE_PATTERN.test(postalCode);
}
async function lookUp(http, barcode, postalCode) {
  const url = new URL(`https://${TRACKING_HOST}/shipments/tracking/order`);
  url.searchParams.set("tracking_number", barcode);
  url.searchParams.set("postal_code", postalCode);
  const response = await http.request(url, {
    redirect: "manual",
    headers: { accept: "text/html" }
  });
  const target = response.headers.get("location") ?? "";
  if (response.status === 302 && /[?&]err=true(?:&|$)/.test(target)) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`Paack tracking answered HTTP ${response.status}.`);
  }
  return readOrder(response.body);
}
function events(raw) {
  const list = raw["eventList"] ?? raw["events"];
  const result = [];
  for (const entry of Array.isArray(list) ? list : []) {
    const event = asObject2(entry);
    const at = isoTime3(event["timestamp"]);
    const code = text3(event["label"]) ?? text3(event["statusCode"]);
    const rawStatus = code ?? text3(event["description"]);
    if (at === null || rawStatus === null) {
      continue;
    }
    result.push({ at, rawStatus, status: mapLabel(code), location: null });
  }
  return newestFirst2(result);
}
function window(raw, track2) {
  const expected = track2["expected_delivery_ts"];
  const eta = asObject2(raw["estimatedDelivery"]);
  const isRange = typeof expected === "object" && expected !== null;
  const from = isRange ? isoTime3(asObject2(expected)["start"]) : isoTime3(eta["from"]);
  const to = isRange ? isoTime3(asObject2(expected)["end"]) : isoTime3(expected ?? eta["to"]);
  return { from: from ?? to, to: from !== null && to !== from ? to : null };
}
function trackingSnapshot(raw, barcode, postalCode, report) {
  const track2 = asObject2(raw["orderTrackData"]);
  const active = asObject2(raw["activeEvent"]);
  const code = text3(active["label"]) ?? text3(raw["statusCode"]);
  const status = mapLabel(code);
  if (code !== null && status === null) {
    report(code);
  }
  const delivered = status === "delivered";
  const planned = window(raw, track2);
  const ownCode = text3(track2["external_id"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(ownCode, barcode),
    status,
    rawStatus: code ?? text3(raw["statusText"]),
    delivered,
    deliveredAt: delivered ? isoTime3(active["timestamp"] ?? raw["deliveredAt"]) : null,
    expectedFrom: delivered ? null : planned.from,
    expectedTo: delivered ? null : planned.to,
    pickup: status === "at_pickup_point",
    pickupPoint: text3(track2["pudo_name"]) ?? text3(asObject2(raw["pickupPoint"])["name"]),
    url: rulesTrackingUrl2(CARRIER_ID, ownCode, void 0, { postcode: postalCode }),
    sender: text3(track2["retailer_name"]) ?? text3(raw["sender"]),
    history: events(raw),
    raw
  });
}

// providers/paack/index.ts
var configSchema = z2.looseObject({
  /** Postcode used for every code that has no entry in `postalCodes`. */
  postalCode: postcodeSchema({ pattern: /^[\s\S]+$/ }).optional().meta({ title: "Postcode" }),
  /** Postcode per tracking code. */
  postalCodes: z2.record(z2.string(), z2.string().trim().min(1)).optional().meta({ title: "Postcode per tracking number" })
});
var secretSchema = z2.null();
var EVERY_CODE = /^/u;
async function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  const postcodeOf = (barcode) => context.config.postalCodes?.[barcode] ?? context.config.postalCode ?? context.home?.postcode;
  const askable = barcodes.filter((barcode) => {
    const postalCode = postcodeOf(barcode);
    return postalCode !== void 0 && isPlausible(barcode, postalCode);
  });
  if (barcodes.length > 0 && askable.length === 0) {
    throw new InvalidConfigError(
      "Paack needs the delivery postcode: set one for the source, or per tracking code."
    );
  }
  const result = await trackEach2(askable, EVERY_CODE, async (barcode) => {
    const postalCode = postcodeOf(barcode) ?? "";
    const raw = await lookUp(context.http, barcode, postalCode);
    return raw === null ? null : trackingSnapshot(raw, barcode, postalCode, report);
  });
  return { snapshots: result.snapshots, complete: true, asked: result.asked ?? askable };
}
var paack = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 6e3, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// paack.entry.ts
var values = Object.values(paack_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/paack/index.ts must export one provider");
}
var paack_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  paack_entry_default as default
};
