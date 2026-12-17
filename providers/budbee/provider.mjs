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
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  snapshot,
  UnexpectedResponseError,
  asObject,
  dig,
  isObject,
  isoTime,
  joinParts,
  requestJson,
  ruleStatus,
  unknownReporter,
  text,
  trackEach,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "budbee";
var HOST = "tracking.budbee.com";
var API = `https://${HOST}/api`;
var PLAUSIBLE = carrierPattern("budbee");
var OUTGOING_TYPES = /* @__PURE__ */ new Set(["RETURN", "ON_DEMAND_PICKUP"]);
var META_CACHE_LIMIT = 500;
var metaCache = /* @__PURE__ */ new Map();
function unwrap(body) {
  if (!isObject(body)) {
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
  return isObject(payload) ? payload : null;
}
async function readMeta(http, code) {
  const cached = metaCache.get(code);
  if (cached !== void 0) {
    return cached;
  }
  const url = new URL(`${API}/v3/orders/${encodeURIComponent(code)}/meta`);
  const meta = unwrap(await requestJson(http, url, "Budbee routing"));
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
  const body = await requestJson(http, url, "Budbee locker", { notFound: [404] });
  if (body === null) {
    return null;
  }
  if (!isObject(body)) {
    throw new UnexpectedResponseError("Budbee locker order is not an object.");
  }
  return body;
}
async function readDelivery(http, code) {
  const url = new URL(`${API}/v3/orders/${encodeURIComponent(code)}`);
  const payload = unwrap(await requestJson(http, url, "Budbee order"));
  if (payload === null) {
    return null;
  }
  const conspectus = payload["conspectus"];
  return isObject(conspectus) ? conspectus : payload;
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
  const reported = text(dig(raw, "meta", "type"));
  if (reported === "BOX" || reported === "DELIVERY") {
    return reported;
  }
  return isObject(raw["status"]) ? "DELIVERY" : "BOX";
}
function lockerName(raw) {
  for (const address of [raw["lockerAddress"], dig(raw, "lockerAttributes", "address")]) {
    if (!isObject(address)) {
      continue;
    }
    const name = unmasked(address["name"]);
    const place = joinParts(unmasked(address["street"]), unmasked(address["city"]));
    if (name !== null || place !== null) {
      return name ?? place;
    }
  }
  return null;
}
function toSnapshot(raw, code, report) {
  const type = orderType(raw);
  const statusBlock = asObject(raw["status"]);
  const rawStatus = type === "DELIVERY" ? text(statusBlock["state"]) : text(raw["status"]);
  const table = type === "BOX" ? "box" : "delivery";
  const status = ruleStatus(CARRIER_ID, rawStatus === null ? null : `${table}:${rawStatus}`, () => {
    report(`${type}:${rawStatus ?? ""}`);
  });
  const delivered = status === "delivered";
  let expectedFrom = null;
  let expectedTo;
  if (type === "BOX") {
    expectedTo = isoTime(raw["eta"] ?? dig(raw, "etaInformation", "eta"), {
      naive: "utc",
      epoch: "ms",
      keepFraction: true
    });
  } else {
    expectedFrom = isoTime(dig(raw, "consignment", "start"), {
      naive: "utc",
      epoch: "ms",
      keepFraction: true
    });
    expectedTo = isoTime(dig(raw, "consignment", "stop"), {
      naive: "utc",
      epoch: "ms",
      keepFraction: true
    });
    if (expectedTo === expectedFrom) {
      expectedTo = null;
    }
  }
  const outgoing = OUTGOING_TYPES.has(text(dig(raw, "consignment", "type")) ?? "") || rawStatus === "CollectedShippingLabel";
  const barcode = text(raw["token"]) ?? code;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    direction: outgoing ? "sending" : "receiving",
    status,
    rawStatus,
    delivered,
    deliveredAt: delivered ? isoTime(type === "BOX" ? raw["deliveredAt"] : statusBlock["date"], {
      naive: "utc",
      epoch: "ms",
      keepFraction: true
    }) : null,
    expectedFrom: delivered ? null : expectedFrom,
    expectedTo: delivered ? null : expectedTo,
    pickup: status === "at_pickup_point",
    pickupPoint: lockerName(raw),
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    sender: unmasked(dig(raw, "merchant", "name")),
    receiver: unmasked(dig(raw, "consumer", "name")),
    raw
  });
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code", { once: false });
  return trackEach(barcodes, PLAUSIBLE, async (code) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, code, report);
  });
}
var budbee = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/budbee/index.ts must export one provider");
}
var budbee_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  budbee_entry_default as default
};
