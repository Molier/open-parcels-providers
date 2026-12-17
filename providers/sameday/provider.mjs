// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/sameday/index.ts
var sameday_exports = {};
__export(sameday_exports, {
  sameday: () => sameday
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var readJson2 = server.readJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/sameday/parse.ts
var CARRIER_ID = "sameday";
var COUNTRIES = ["ro", "hu", "bg"];
var TIME = { naive: { zone: "Europe/Bucharest" }, epoch: "ms" };
function mapCode(code) {
  return ruleStatus2(CARRIER_ID, code);
}
function entries(raw) {
  const result = [];
  for (const item of asArray2(raw["awbHistory"])) {
    const event = asObject2(item);
    const at = isoTime2(event["statusDate"], TIME);
    if (at !== null) {
      result.push({ at, code: text(event["statusStateId"]), raw: event });
    }
  }
  return newestFirst2(result);
}
function location(event) {
  return text(event["transitLocation"]) ?? text(event["county"]) ?? text(event["country"]);
}
function awbSnapshot(raw, barcode, country, report) {
  const events = entries(raw);
  const latest = events[0];
  const code = latest?.code ?? null;
  const status = mapCode(code);
  if (code !== null && status === null) {
    report(code);
  }
  const history = events.map((event) => ({
    at: event.at,
    status: mapCode(event.code),
    rawStatus: text(event.raw["statusState"]) ?? event.code ?? "?",
    location: location(event.raw)
  }));
  const atPoint = status === "at_pickup_point";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: latest === void 0 ? null : text(latest.raw["statusState"]) ?? code,
    deliveredAt: status === "delivered" ? latest?.at ?? null : null,
    pickup: atPoint,
    pickupPoint: atPoint && latest !== void 0 ? location(latest.raw) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode, country),
    history,
    raw
  });
}

// providers/sameday/index.ts
var AWB_PATTERN = carrierPattern2("sameday");
var configSchema = z2.looseObject({
  /** Which national host to ask: Romania, Hungary or Bulgaria. Default Romania. */
  country: z2.enum(COUNTRIES).optional().meta({ title: "Country" })
});
var secretSchema = z2.null();
async function lookUp(http, barcode, country) {
  const url = new URL(
    `https://api.sameday.${country}/api/public/awb/${encodeURIComponent(barcode)}/awb-history`
  );
  url.searchParams.set("_locale", country);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status === 404) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`Sameday answered HTTP ${response.status}.`);
  }
  const body = asObject2(readJson2(response, "Sameday"));
  if (!Array.isArray(body["awbHistory"])) {
    throw new UnexpectedResponseError("Sameday answered without an AWB history.");
  }
  return body["awbHistory"].length === 0 ? null : body;
}
async function track(context, barcodes) {
  const country = context.config.country ?? "ro";
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackEach2(barcodes, AWB_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode, country);
    return raw === null ? null : awbSnapshot(raw, barcode, country, report);
  });
}
var sameday = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      "api.sameday.ro": { intervalMs: 5e3, burst: 2 },
      "api.sameday.hu": { intervalMs: 5e3, burst: 2 },
      "api.sameday.bg": { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// sameday.entry.ts
var values = Object.values(sameday_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/sameday/index.ts must export one provider");
}
var sameday_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  sameday_entry_default as default
};
