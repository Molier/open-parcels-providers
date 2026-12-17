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
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  snapshot,
  UnexpectedResponseError,
  weightKg,
  isObject,
  ruleStatus,
  num,
  readObject,
  text,
  isoTime,
  localDay,
  newestFirst,
  expectStatus,
  unknownReporter,
  rulesTrackingUrl,
  trackBatches
} from "open-parcels/provider";
var CARRIER_ID = "econt";
var HOST = "ee.econt.com";
var ZONE = "Europe/Sofia";
var BATCH = 10;
var PLAUSIBLE = carrierPattern("econt");
async function lookUpBatch(http, codes) {
  const response = await http.request(
    new URL(`https://${HOST}/services/Shipments/ShipmentService.getShipmentStatuses.json`),
    {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ shipmentNumbers: codes })
    }
  );
  expectStatus(response, "Econt tracking");
  const statuses = readObject(response, "Econt tracking")["shipmentStatuses"];
  if (!Array.isArray(statuses)) {
    throw new UnexpectedResponseError("Econt's answer has no shipment list.");
  }
  const found = /* @__PURE__ */ new Map();
  let errors = 0;
  for (const item of statuses) {
    const status = isObject(item) ? item["status"] : void 0;
    if (isObject(status)) {
      const number = text(status["shipmentNumber"]);
      if (number === null || !codes.includes(number) || found.has(number)) {
        throw new UnexpectedResponseError("Econt answered for a shipment that was not asked for.");
      }
      found.set(number, status);
    } else if (isObject(item) && item["error"] !== void 0 && item["error"] !== null) {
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
    if (!isObject(event)) {
      continue;
    }
    const at = isoTime(event["time"], { naive: { zone: ZONE }, epoch: "auto", epochStrings: true });
    const type = text(event["destinationType"]);
    const rawStatus = text(event["destinationDetailsEn"]) ?? text(event["destinationDetails"]) ?? type;
    const status = type === null ? null : ruleStatus(CARRIER_ID, `destination:${type}`);
    if (type !== null && status === null) {
      report(`destination:${type}`);
    }
    if (at !== null && rawStatus !== null) {
      events.push({ at, rawStatus, status, location: null });
    }
  }
  return newestFirst(events);
}
function toSnapshot(raw, barcode, report) {
  const rawStatus = text(raw["shortDeliveryStatusEn"]) ?? text(raw["shortDeliveryStatus"]);
  const deliveredAt = isoTime(raw["deliveryTime"], {
    naive: { zone: ZONE },
    epoch: "auto",
    epochStrings: true
  });
  const headline = rawStatus === null ? null : ruleStatus(CARRIER_ID, `status:${rawStatus}`);
  const delivered = deliveredAt !== null || headline === "delivered";
  const mapped = delivered ? "delivered" : headline;
  if (rawStatus !== null && mapped === null) {
    report(rawStatus);
  }
  const expected = isoTime(raw["expectedDeliveryDate"], {
    naive: { zone: ZONE },
    epoch: "auto",
    epochStrings: true
  });
  const day = delivered || expected === null ? null : localDay(expected, ZONE);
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
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    weightKg: weightKg(weight, "kg"),
    history: history(raw, report),
    raw
  });
}
function track(context, barcodes) {
  const report = unknownReporter(context, "status");
  const settings = { plausible: PLAUSIBLE, normalize: (code) => code.trim() };
  return trackBatches(barcodes, settings, BATCH, async (batch) => {
    const found = await lookUpBatch(context.http, batch);
    return new Map([...found].map(([code, raw]) => [code, toSnapshot(raw, code, report)]));
  });
}
var econt = defineCarrier({
  id: CARRIER_ID,
  configSchema: z.looseObject({}),
  secretSchema: z.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// econt.entry.ts
var values = Object.values(econt_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/econt/index.ts must export one provider");
}
var econt_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  econt_entry_default as default
};
