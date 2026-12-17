// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/budbee/index.ts
var budbee_exports = {};
__export(budbee_exports, {
  budbee: () => budbee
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
var dig2 = server.dig;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var joinParts2 = server.joinParts;
var requestJson2 = server.requestJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/budbee/index.ts
var CARRIER_ID = "budbee";
var HOST = "tracking.budbee.com";
var API = `https://${HOST}/api`;
var PLAUSIBLE = carrierPattern2("budbee");
var OUTGOING_TYPES = /* @__PURE__ */ new Set(["RETURN", "ON_DEMAND_PICKUP"]);
var META_CACHE_LIMIT = 500;
var metaCache = /* @__PURE__ */ new Map();
function unwrap(body) {
  if (!isObject2(body)) {
    throw new UnexpectedResponseError("Budbee did not answer with an object.");
  }
  const error = text(body["errorCode"]);
  if (error === "ORDER_NOT_FOUND") {
    return null;
  }
  if (error !== null || body["status"] === "FAILED") {
    throw new UnexpectedResponseError(`Budbee refused the lookup (${error ?? "FAILED"}).`);
  }
  const payload = body["payload"];
  return isObject2(payload) ? payload : null;
}
async function readMeta(http, code) {
  const cached = metaCache.get(code);
  if (cached !== void 0) {
    return cached;
  }
  const url = new URL(`${API}/v3/orders/${encodeURIComponent(code)}/meta`);
  const meta = unwrap(await requestJson2(http, url, "Budbee routing"));
  if (meta !== null) {
    if (metaCache.size >= META_CACHE_LIMIT) {
      metaCache.clear();
    }
    metaCache.set(code, meta);
  }
  return meta;
}
async function readBox(http, code) {
  const url = new URL(`${API}/box/${encodeURIComponent(code)}`);
  const body = await requestJson2(http, url, "Budbee locker", { notFound: [404] });
  if (body === null) {
    return null;
  }
  if (!isObject2(body)) {
    throw new UnexpectedResponseError("Budbee locker order is not an object.");
  }
  return body;
}
async function readDelivery(http, code) {
  const url = new URL(`${API}/v3/orders/${encodeURIComponent(code)}`);
  const payload = unwrap(await requestJson2(http, url, "Budbee order"));
  if (payload === null) {
    return null;
  }
  const conspectus = payload["conspectus"];
  return isObject2(conspectus) ? conspectus : payload;
}
async function lookUp(http, code) {
  const meta = await readMeta(http, code);
  if (meta === null) {
    return null;
  }
  const type = text(meta["type"]);
  let payload;
  if (type === "BOX") {
    payload = await readBox(http, code);
  } else if (type === "DELIVERY") {
    payload = await readDelivery(http, code);
  } else {
    payload = await readBox(http, code) ?? await readDelivery(http, code);
  }
  return payload === null ? null : { ...payload, meta };
}
function unmasked(value) {
  const raw = text(value);
  return raw === null || /^\*+$/.test(raw) ? null : raw;
}
function orderType(raw) {
  const reported = text(dig2(raw, "meta", "type"));
  if (reported === "BOX" || reported === "DELIVERY") {
    return reported;
  }
  return isObject2(raw["status"]) ? "DELIVERY" : "BOX";
}
function lockerName(raw) {
  for (const address of [raw["lockerAddress"], dig2(raw, "lockerAttributes", "address")]) {
    if (!isObject2(address)) {
      continue;
    }
    const name = unmasked(address["name"]);
    const place = joinParts2(unmasked(address["street"]), unmasked(address["city"]));
    if (name !== null || place !== null) {
      return name ?? place;
    }
  }
  return null;
}
function toSnapshot(raw, code, report) {
  const type = orderType(raw);
  const statusBlock = asObject2(raw["status"]);
  const rawStatus = type === "DELIVERY" ? text(statusBlock["state"]) : text(raw["status"]);
  const table = type === "BOX" ? "box" : "delivery";
  const status = ruleStatus2(CARRIER_ID, rawStatus === null ? null : `${table}:${rawStatus}`, () => {
    report(`${type}:${rawStatus ?? ""}`);
  });
  const delivered = status === "delivered";
  let expectedFrom = null;
  let expectedTo;
  if (type === "BOX") {
    expectedTo = isoTime2(raw["eta"] ?? dig2(raw, "etaInformation", "eta"), {
      naive: "utc",
      epoch: "ms",
      keepFraction: true
    });
  } else {
    expectedFrom = isoTime2(dig2(raw, "consignment", "start"), {
      naive: "utc",
      epoch: "ms",
      keepFraction: true
    });
    expectedTo = isoTime2(dig2(raw, "consignment", "stop"), {
      naive: "utc",
      epoch: "ms",
      keepFraction: true
    });
    if (expectedTo === expectedFrom) {
      expectedTo = null;
    }
  }
  const outgoing = OUTGOING_TYPES.has(text(dig2(raw, "consignment", "type")) ?? "") || rawStatus === "CollectedShippingLabel";
  const barcode = text(raw["token"]) ?? code;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    direction: outgoing ? "sending" : "receiving",
    status,
    rawStatus,
    delivered,
    deliveredAt: delivered ? isoTime2(type === "BOX" ? raw["deliveredAt"] : statusBlock["date"], {
      naive: "utc",
      epoch: "ms",
      keepFraction: true
    }) : null,
    expectedFrom: delivered ? null : expectedFrom,
    expectedTo: delivered ? null : expectedTo,
    pickup: status === "at_pickup_point",
    pickupPoint: lockerName(raw),
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    sender: unmasked(dig2(raw, "merchant", "name")),
    receiver: unmasked(dig2(raw, "consumer", "name")),
    raw
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code", { once: false });
  return trackEach2(barcodes, PLAUSIBLE, async (code) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, code, report);
  });
}
var budbee = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 4e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// budbee.entry.ts
var values = Object.values(budbee_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/budbee/index.ts must export one provider");
}
var budbee_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  budbee_entry_default as default
};
