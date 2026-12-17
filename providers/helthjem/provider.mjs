// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/helthjem/index.ts
var helthjem_exports = {};
__export(helthjem_exports, {
  helthjem: () => helthjem
});
import { z } from "zod";
import {
  carrierPattern,
  asObject,
  defineCarrier,
  ruleStatus,
  expectStatus,
  isObject,
  isoTime as kitIsoTime,
  newestFirst,
  objects,
  readObject,
  snapshot,
  text as anyText,
  trackEach,
  unknownReporter,
  UnexpectedResponseError,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "helthjem";
var API_HOST = "services.helthjem.no";
var SITE = "https://helthjem.no";
var BARCODE_PATTERN = carrierPattern("helthjem");
var QUERY = `query ParcelTracking($ref: String!) {
  getParcelTrackingDetails(parcelReference: $ref) {
    trackingNumber
    status
    estimatedDelivery { date }
    servicePoint { name address }
    deliveryPoint { type }
    events { createdAt status location message { description } }
  }
}`;
var text = (value) => anyText(value, { numbers: false });
var isoTime = (value) => kitIsoTime(value, { naive: { zone: "Europe/Oslo" }, epoch: "ms" });
function mapCode(code) {
  return ruleStatus(CARRIER_ID, code);
}
async function lookUp(http, barcode) {
  const response = await http.request(new URL(`https://${API_HOST}/graphql`), {
    method: "POST",
    body: JSON.stringify({ query: QUERY, variables: { ref: barcode } }),
    // The backend checks that requests come from the consumer site.
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      origin: SITE,
      referer: `${SITE}/sporing/`
    }
  });
  expectStatus(response, "Helthjem", 200);
  const body = readObject(response, "Helthjem");
  if (Array.isArray(body["errors"]) && body["errors"].length > 0) {
    throw new UnexpectedResponseError("Helthjem answered with GraphQL errors.");
  }
  if (!isObject(body["data"])) {
    throw new UnexpectedResponseError("Helthjem answered without data.");
  }
  const parcel = body["data"]["getParcelTrackingDetails"];
  if (parcel === null || parcel === void 0) {
    return null;
  }
  if (!isObject(parcel)) {
    throw new UnexpectedResponseError("Helthjem answered with a parcel that is not an object.");
  }
  return parcel;
}
function toSnapshot(raw, barcode, report) {
  const code = text(raw["status"]);
  const unmapped = /* @__PURE__ */ new Set();
  if (code !== null && mapCode(code) === null) {
    unmapped.add(code);
  }
  const history = [];
  const list = objects(raw["events"]);
  for (const event of list) {
    const at = isoTime(event["createdAt"]);
    const eventCode = text(event["status"]);
    if (eventCode !== null && mapCode(eventCode) === null) {
      unmapped.add(eventCode);
    }
    const rawStatus = text(asObject(event["message"])["description"]) ?? eventCode;
    if (at !== null && rawStatus !== null) {
      history.push({
        at,
        rawStatus,
        status: mapCode(eventCode),
        location: text(event["location"])
      });
    }
  }
  unmapped.forEach(report);
  const sorted = newestFirst(history);
  const status = mapCode(code);
  const delivered = status === "delivered";
  const servicePoint = asObject(raw["servicePoint"]);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: code,
    delivered,
    // No top-level delivery time: the newest delivered event carries it.
    deliveredAt: delivered ? sorted.find((e) => e.status === "delivered")?.at ?? null : null,
    // A single estimated date: a point, never a window.
    expectedFrom: delivered ? null : isoTime(asObject(raw["estimatedDelivery"])["date"]),
    pickup: status === "at_pickup_point",
    pickupPoint: text(servicePoint["name"]),
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    history: sorted,
    raw
  });
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code", { once: false });
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : toSnapshot(raw, barcode, report);
  });
}
var helthjem = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [API_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// helthjem.entry.ts
var values = Object.values(helthjem_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/helthjem/index.ts must export one provider");
}
var helthjem_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  helthjem_entry_default as default
};
