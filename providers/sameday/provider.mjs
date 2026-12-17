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
import { z } from "zod";
import {
  carrierPattern,
  asObject as asObject2,
  defineCarrier,
  readJson,
  trackEach,
  TransientError,
  UnexpectedResponseError
} from "open-parcels/provider";

// providers/sameday/parse.ts
import {
  ruleStatus,
  asArray,
  asObject,
  isoTime,
  newestFirst,
  snapshot,
  text,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "sameday";
var COUNTRIES = ["ro", "hu", "bg"];
var TIME = { naive: { zone: "Europe/Bucharest" }, epoch: "ms" };
function mapCode(code) {
  return ruleStatus(CARRIER_ID, code);
}
function entries(raw) {
  const result = [];
  for (const item of asArray(raw["awbHistory"])) {
    const event = asObject(item);
    const at = isoTime(event["statusDate"], TIME);
    if (at !== null) {
      result.push({ at, code: text(event["statusStateId"]), raw: event });
    }
  }
  return newestFirst(result);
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
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: latest === void 0 ? null : text(latest.raw["statusState"]) ?? code,
    deliveredAt: status === "delivered" ? latest?.at ?? null : null,
    pickup: atPoint,
    pickupPoint: atPoint && latest !== void 0 ? location(latest.raw) : null,
    url: rulesTrackingUrl(CARRIER_ID, barcode, country),
    history,
    raw
  });
}

// providers/sameday/index.ts
var AWB_PATTERN = carrierPattern("sameday");
var configSchema = z.looseObject({
  /** Which national host to ask: Romania, Hungary or Bulgaria. Default Romania. */
  country: z.enum(COUNTRIES).optional().meta({ title: "Country" })
});
var secretSchema = z.null();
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
  const body = asObject2(readJson(response, "Sameday"));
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
  return trackEach(barcodes, AWB_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode, country);
    return raw === null ? null : awbSnapshot(raw, barcode, country, report);
  });
}
var sameday = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/sameday/index.ts must export one provider");
}
var sameday_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  sameday_entry_default as default
};
