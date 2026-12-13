// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/econt/index.ts
var econt_exports = {};
__export(econt_exports, {
  econt: () => econt
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:kit/track.ts
var defaultNormalize = (code) => code.trim().toUpperCase();
var asGiven = (code) => code;
function asTracked(found, tracked) {
  if (found.trackingNumber === tracked) {
    return found;
  }
  const echo = found.trackingNumber.trim();
  const ownNumber = echo !== "" && spelling(echo) !== spelling(tracked);
  return {
    ...found,
    trackingNumber: tracked,
    externalRef: found.externalRef ?? (ownNumber ? echo : null)
  };
}
var spelling = (code) => code.toUpperCase().replace(/[\s./-]/gu, "");
async function trackBatches(trackingNumbers, options, size, lookUp) {
  if (!Number.isInteger(size) || size < 1) {
    throw new RangeError("trackBatches needs a batch size of at least 1.");
  }
  const settings = options instanceof RegExp ? { plausible: options, normalize: asGiven } : options;
  const normalize = settings.normalize ?? defaultNormalize;
  const tracked = /* @__PURE__ */ new Map();
  for (const trackingNumber of trackingNumbers) {
    const code = normalize(trackingNumber);
    if (!tracked.has(code) && settings.plausible.test(code)) {
      tracked.set(code, trackingNumber);
    }
  }
  const codes = [...tracked.keys()];
  const snapshots = [];
  for (let start = 0; start < codes.length; start += size) {
    const batch = codes.slice(start, start + size);
    const found = await lookUp(batch);
    for (const code of batch) {
      const snapshot3 = found.get(code) ?? null;
      if (snapshot3 !== null) {
        snapshots.push(asTracked(snapshot3, tracked.get(code) ?? code));
      }
    }
  }
  return { snapshots, complete: false };
}

// open-parcels-kit:kit/units.ts
var KG_PER = {
  g: 1e-3,
  kg: 1,
  lb: 0.45359237,
  oz: 0.028349523125
};
function weightKg(value, unit, options = {}) {
  if (value === null || value === void 0 || !Number.isFinite(value)) {
    return null;
  }
  if (options.positive !== false && value <= 0) {
    return null;
  }
  const kg = unit === "g" ? value / 1e3 : unit === "kg" ? value : value * KG_PER[unit];
  if (options.digits === void 0) {
    return kg;
  }
  const scale = 10 ** options.digits;
  return Math.round(kg * scale) / scale;
}

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var localDay2 = server.localDay;
var newestFirst2 = server.newestFirst;
var num = server.num;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot = server.snapshot;
var text = server.text;
var unknownReporter2 = server.unknownReporter;

// providers/econt/index.ts
var CARRIER_ID = "econt";
var HOST = "ee.econt.com";
var ZONE = "Europe/Sofia";
var BATCH = 10;
var PLAUSIBLE = carrierPattern2("econt");
async function lookUpBatch(http, codes) {
  const response = await http.request(
    new URL(`https://${HOST}/services/Shipments/ShipmentService.getShipmentStatuses.json`),
    {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ shipmentNumbers: codes })
    }
  );
  expectStatus2(response, "Econt tracking");
  const statuses = readObject(response, "Econt tracking")["shipmentStatuses"];
  if (!Array.isArray(statuses)) {
    throw new UnexpectedResponseError("Econt's answer has no shipment list.");
  }
  const found = /* @__PURE__ */ new Map();
  let errors = 0;
  for (const item of statuses) {
    const status = isObject2(item) ? item["status"] : void 0;
    if (isObject2(status)) {
      const number = text(status["shipmentNumber"]);
      if (number === null || !codes.includes(number) || found.has(number)) {
        throw new UnexpectedResponseError("Econt answered for a shipment that was not asked for.");
      }
      found.set(number, status);
    } else if (isObject2(item) && item["error"] !== void 0 && item["error"] !== null) {
      errors += 1;
    } else {
      throw new UnexpectedResponseError("Econt's shipment list holds something unexpected.");
    }
  }
  if (found.size + errors !== codes.length) {
    throw new UnexpectedResponseError("Econt's answer does not match the codes asked for.");
  }
  return found;
}
function history(raw, report) {
  const events = [];
  for (const event of Array.isArray(raw["trackingEvents"]) ? raw["trackingEvents"] : []) {
    if (!isObject2(event)) {
      continue;
    }
    const at = isoTime2(event["time"], { naive: { zone: ZONE }, epoch: "auto", epochStrings: true });
    const type = text(event["destinationType"]);
    const rawStatus = text(event["destinationDetailsEn"]) ?? text(event["destinationDetails"]) ?? type;
    const status = type === null ? null : ruleStatus2(CARRIER_ID, `destination:${type}`);
    if (type !== null && status === null) {
      report(`destination:${type}`);
    }
    if (at !== null && rawStatus !== null) {
      events.push({ at, rawStatus, status, location: null });
    }
  }
  return newestFirst2(events);
}
function toSnapshot(raw, barcode, report) {
  const rawStatus = text(raw["shortDeliveryStatusEn"]) ?? text(raw["shortDeliveryStatus"]);
  const deliveredAt = isoTime2(raw["deliveryTime"], {
    naive: { zone: ZONE },
    epoch: "auto",
    epochStrings: true
  });
  const headline = rawStatus === null ? null : ruleStatus2(CARRIER_ID, `status:${rawStatus}`);
  const delivered = deliveredAt !== null || headline === "delivered";
  const mapped = delivered ? "delivered" : headline;
  if (rawStatus !== null && mapped === null) {
    report(rawStatus);
  }
  const expected = isoTime2(raw["expectedDeliveryDate"], {
    naive: { zone: ZONE },
    epoch: "auto",
    epochStrings: true
  });
  const day = delivered || expected === null ? null : localDay2(expected, ZONE);
  const weight = num(raw["weight"]);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status: mapped,
    rawStatus,
    delivered,
    deliveredAt,
    expectedFrom: day?.from ?? null,
    expectedTo: day?.to ?? null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    weightKg: weightKg(weight, "kg"),
    history: history(raw, report),
    raw
  });
}
function track(context, barcodes) {
  const report = unknownReporter2(context, "status");
  const settings = { plausible: PLAUSIBLE, normalize: (code) => code.trim() };
  return trackBatches(barcodes, settings, BATCH, async (batch) => {
    const found = await lookUpBatch(context.http, batch);
    return new Map([...found].map(([code, raw]) => [code, toSnapshot(raw, code, report)]));
  });
}
var econt = defineCarrier2({
  id: CARRIER_ID,
  configSchema: z2.looseObject({}),
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// econt.entry.ts
var values = Object.values(econt_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/econt/index.ts must export one provider");
}
var econt_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  econt_entry_default as default
};
