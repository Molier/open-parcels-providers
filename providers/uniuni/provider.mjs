// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/uniuni/index.ts
var uniuni_exports = {};
__export(uniuni_exports, {
  uniuni: () => uniuni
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
var echoRef2 = server.echoRef;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var objects2 = server.objects;
var readJson2 = server.readJson;
var ruleStatus2 = server.ruleStatus;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/uniuni/index.ts
var CARRIER_ID = "uniuni";
var API_HOST = "delivery-api.uniuni.ca";
var publicKey = () => carrierKey2(CARRIER_ID, "public_key");
var BARCODE_PATTERN = carrierPattern2("uniuni");
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function lookUp(http, barcode) {
  const url = new URL(`https://${API_HOST}/cargo/trackinguniuninew`);
  url.searchParams.set("id", barcode);
  url.searchParams.set("key", publicKey());
  url.searchParams.set("source", "web");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200 && response.status !== 400) {
    throw new TransientError(`UniUni answered HTTP ${response.status}.`);
  }
  const payload = readJson2(response, "UniUni");
  if (response.status === 400) {
    throw new UnexpectedResponseError("UniUni refused the public tracking request.");
  }
  const records = asObject2(asObject2(payload)["data"])["valid_tno"];
  if (!Array.isArray(records)) {
    throw new UnexpectedResponseError("UniUni answered without a record list.");
  }
  const first = records.find(isObject2);
  return isObject2(first) ? first : null;
}
function mapState(code) {
  return ruleStatus2(CARRIER_ID, code);
}
function eventTime(dateTime) {
  const fromTs = typeof dateTime["ts"] === "number" ? isoTime2(dateTime["ts"], { naive: { zone: "America/Vancouver" }, epoch: "s" }) : null;
  if (fromTs !== null) {
    return fromTs;
  }
  const zone = text(dateTime["timezone"]);
  if (zone === null) {
    return null;
  }
  try {
    return isoTime2(dateTime["localTime"], { naive: { zone }, dateOnly: false });
  } catch {
    return null;
  }
}
function history(raw) {
  const events = [];
  for (const entry of objects2(raw["spath_list"])) {
    const at = eventTime(asObject2(entry["dateTime"]));
    const code = text(entry["state"]);
    const rawStatus = text(entry["description_en"]) ?? code;
    if (at !== null && rawStatus !== null) {
      events.push({ at, status: mapState(code), rawStatus, location: null });
    }
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function uniuniSnapshot(raw, barcode, report) {
  const code = text(raw["state"]);
  const status = mapState(code);
  if (code !== null && status === null) {
    report(code);
  }
  const events = history(raw);
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(text(raw["tno"]), barcode),
    status,
    rawStatus: code,
    delivered,
    // UniUni has no separate delivery time; the delivered event is the anchor.
    deliveredAt: delivered ? events.find((event) => event.status === "delivered")?.at ?? null : null,
    pickup: status === "at_pickup_point",
    history: events,
    raw
  });
}
function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("state", code);
  };
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : uniuniSnapshot(raw, barcode, report);
  });
}
var uniuni = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [API_HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// uniuni.entry.ts
var values = Object.values(uniuni_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/uniuni/index.ts must export one provider");
}
var uniuni_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  uniuni_entry_default as default
};
