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
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var objects2 = server.objects;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/helthjem/index.ts
var CARRIER_ID = "helthjem";
var API_HOST = "services.helthjem.no";
var SITE = "https://helthjem.no";
var BARCODE_PATTERN = carrierPattern2("helthjem");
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
var text3 = (value) => text(value, { numbers: false });
var isoTime3 = (value) => isoTime2(value, { naive: { zone: "Europe/Oslo" }, epoch: "ms" });
function mapCode(code) {
  return ruleStatus2(CARRIER_ID, code);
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
  expectStatus2(response, "Helthjem", 200);
  const body = readObject(response, "Helthjem");
  if (Array.isArray(body["errors"]) && body["errors"].length > 0) {
    throw new UnexpectedResponseError("Helthjem answered with GraphQL errors.");
  }
  if (!isObject2(body["data"])) {
    throw new UnexpectedResponseError("Helthjem answered without data.");
  }
  const parcel = body["data"]["getParcelTrackingDetails"];
  if (parcel === null || parcel === void 0) {
    return null;
  }
  if (!isObject2(parcel)) {
    throw new UnexpectedResponseError("Helthjem answered with a parcel that is not an object.");
  }
  return parcel;
}
function toSnapshot(raw, barcode, report) {
  const code = text3(raw["status"]);
  const unmapped = /* @__PURE__ */ new Set();
  if (code !== null && mapCode(code) === null) {
    unmapped.add(code);
  }
  const history = [];
  const list = objects2(raw["events"]);
  for (const event of list) {
    const at = isoTime3(event["createdAt"]);
    const eventCode = text3(event["status"]);
    if (eventCode !== null && mapCode(eventCode) === null) {
      unmapped.add(eventCode);
    }
    const rawStatus = text3(asObject2(event["message"])["description"]) ?? eventCode;
    if (at !== null && rawStatus !== null) {
      history.push({
        at,
        rawStatus,
        status: mapCode(eventCode),
        location: text3(event["location"])
      });
    }
  }
  unmapped.forEach(report);
  const sorted = newestFirst2(history);
  const status = mapCode(code);
  const delivered = status === "delivered";
  const servicePoint = asObject2(raw["servicePoint"]);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: code,
    delivered,
    // No top-level delivery time: the newest delivered event carries it.
    deliveredAt: delivered ? sorted.find((e) => e.status === "delivered")?.at ?? null : null,
    // A single estimated date: a point, never a window.
    expectedFrom: delivered ? null : isoTime3(asObject2(raw["estimatedDelivery"])["date"]),
    pickup: status === "at_pickup_point",
    pickupPoint: text3(servicePoint["name"]),
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history: sorted,
    raw
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code", { once: false });
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : toSnapshot(raw, barcode, report);
  });
}
var helthjem = defineCarrier2({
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
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/helthjem/index.ts must export one provider");
}
var helthjem_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  helthjem_entry_default as default
};
