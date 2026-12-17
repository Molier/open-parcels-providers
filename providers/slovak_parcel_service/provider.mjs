// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/slovak_parcel_service/index.ts
var slovak_parcel_service_exports = {};
__export(slovak_parcel_service_exports, {
  slovakParcelService: () => slovakParcelService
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
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var readJson2 = server.readJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/slovak_parcel_service/parse.ts
var CARRIER_ID = "slovak_parcel_service";
var LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;
function slovakTime(value) {
  if (typeof value !== "string") {
    return null;
  }
  if (LOCAL_TIME.test(value.trim())) {
    return isoTime2(value, { naive: { zone: "Europe/Bratislava" } });
  }
  return isoTime2(value, { naive: "reject" });
}
function codeStatus(code) {
  const status = ruleStatus2(CARRIER_ID, code);
  return status === "unknown" ? null : status;
}
var noMovement = (code) => ruleStatus2(CARRIER_ID, code) === "unknown";
function eventKey(event) {
  return text(event["statusCode"]) ?? text(event["status"]);
}
function mapEvent(event) {
  return codeStatus(text(event["statusCode"])) ?? codeStatus(text(event["status"]));
}
function shipmentSnapshot(raw, report) {
  const barcode = text(raw["shipmentNr"]) ?? "";
  const states = Array.isArray(raw["states"]) ? raw["states"].map(asObject2) : [];
  const lastScan = text(raw["lastStatusScan"]);
  const current = states.find((state) => text(state["statusCode"]) === lastScan) ?? states[0];
  const eventStatus = current === void 0 ? null : mapEvent(current);
  const key = current === void 0 ? null : eventKey(current);
  if (eventStatus === null && key !== null && !noMovement(key)) {
    report(key);
  }
  const status = text(raw["shipmentStatus"]) === "delivered" ? "delivered" : eventStatus;
  const entries = [];
  for (const state of states) {
    const at = slovakTime(state["time"]);
    const rawStatus = text(state["statusDescr"]) ?? eventKey(state);
    if (at !== null && rawStatus !== null) {
      entries.push({ at, status: mapEvent(state), rawStatus, location: null });
    }
  }
  const history = newestFirst2(entries);
  const deliveredAt = status === "delivered" ? history.find((e) => e.status === "delivered")?.at ?? null : null;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: (current === void 0 ? null : text(current["statusDescr"]) ?? eventKey(current)) ?? text(raw["shipmentStatus"]),
    delivered: status === "delivered",
    deliveredAt,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history,
    raw: {
      shipmentStatus: raw["shipmentStatus"],
      lastStatusScan: raw["lastStatusScan"],
      states: raw["states"]
    }
  });
}

// providers/slovak_parcel_service/index.ts
var HOST = "rest.mysps.sk";
var CODE_PATTERN = carrierPattern2("slovak_parcel_service");
var webKey = () => carrierKey2(CARRIER_ID, "web_key");
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function lookUp(http, code) {
  const response = await http.request(
    new URL(`https://${HOST}/tracking/getShipmentTrackAndTrace`),
    {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": webKey()
      },
      body: JSON.stringify({ shipmentNr: code })
    }
  );
  if (response.status === 401) {
    throw new UnexpectedResponseError(
      "SPS refused the website transport key; it may have changed."
    );
  }
  if (response.status !== 200) {
    throw new TransientError(`SPS answered HTTP ${response.status}.`);
  }
  const body = asObject2(readJson2(response, "SPS"));
  const data = body["data"];
  if (isObject2(data) && typeof data["shipmentNr"] === "string") {
    return data;
  }
  if (body["code"] === 401) {
    throw new UnexpectedResponseError(
      "SPS refused the website transport key; it may have changed."
    );
  }
  if (body["status"] === false || data === null || data === void 0) {
    return null;
  }
  throw new UnexpectedResponseError("SPS answered with an unexpected envelope.");
}
async function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackEach2(barcodes, CODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : shipmentSnapshot(raw, report);
  });
}
var slovakParcelService = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [HOST]: { intervalMs: 6e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// slovak_parcel_service.entry.ts
var values = Object.values(slovak_parcel_service_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/slovak_parcel_service/index.ts must export one provider");
}
var slovak_parcel_service_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  slovak_parcel_service_entry_default as default
};
