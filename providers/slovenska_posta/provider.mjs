// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/slovenska_posta/index.ts
var slovenska_posta_exports = {};
__export(slovenska_posta_exports, {
  slovenskaPosta: () => slovenskaPosta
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
var spelling = (code) => code.toUpperCase().replace(/[\s.-]/gu, "");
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

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var readJson = server.readJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;

// providers/slovenska_posta/parse.ts
var CARRIER_ID = "slovenska_posta";
var STRINGS = { numbers: false };
var LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/;
function localDate(value) {
  const raw = text(value, STRINGS);
  if (raw === null) {
    return null;
  }
  if (LOCAL_TIME.test(raw)) {
    return isoTime2(raw, { naive: { zone: "Europe/Bratislava" } });
  }
  return isoTime2(raw, { naive: "reject" });
}
function mapState(code) {
  return ruleStatus2(CARRIER_ID, code);
}
function rawStatus(event) {
  const code = text(event["stateCode"], STRINGS);
  const detail = text(event["detailDescription"], STRINGS) ?? text(event["detailCode"], STRINGS);
  return code !== null && detail !== null && detail !== code ? `${code}: ${detail}` : code ?? detail;
}
function resultSnapshot(raw, barcode, report) {
  const events = asArray2(raw["events"]).map((event) => asObject2(event));
  const found = [];
  for (const event of events) {
    const at = localDate(event["localDate"]);
    if (at !== null) {
      found.push({ at, event });
    }
  }
  const dated = newestFirst2(found);
  const history = dated.map(({ at, event }) => ({
    at,
    status: mapState(text(event["stateCode"], STRINGS)),
    rawStatus: rawStatus(event) ?? "?",
    location: text(asObject2(event["postOffice"])["name"], STRINGS)
  }));
  const latest = dated[0];
  const code = latest === void 0 ? null : text(latest.event["stateCode"], STRINGS);
  const status = mapState(code);
  if (code !== null && status === null) {
    report(code);
  }
  const atPoint = status === "at_pickup_point";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: latest === void 0 ? null : rawStatus(latest.event),
    deliveredAt: status === "delivered" ? latest?.at ?? null : null,
    pickup: atPoint,
    pickupPoint: atPoint && latest !== void 0 ? text(asObject2(latest.event["postOffice"])["name"], STRINGS) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history,
    raw
  });
}

// providers/slovenska_posta/check-digits.ts
var FORMATS = [
  // S10 (SK)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>SK)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/slovenska_posta/index.ts
var HOST = "api.posta.sk";
var BATCH_SIZE = 100;
var CODE_PATTERN = carrierPattern2("slovenska_posta");
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function lookUpBatch(http, codes) {
  const url = new URL(`https://${HOST}/tracking`);
  url.searchParams.set("q", codes.join(","));
  url.searchParams.set("l", "en");
  url.searchParams.set("p", "1");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError(`Slovenská pošta answered HTTP ${response.status}.`);
  }
  const results = asObject2(readJson(response, "Slovenská pošta"))["results"];
  if (!Array.isArray(results)) {
    throw new UnexpectedResponseError("Slovenská pošta answered without a result list.");
  }
  const byNumber = /* @__PURE__ */ new Map();
  for (const item of results) {
    const result = asObject2(item);
    const number = text(result["number"], STRINGS);
    if (number !== null && result["status"] !== "invalid_format") {
      byNumber.set(number.toUpperCase(), result);
    }
  }
  return byNumber;
}
function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackBatches(barcodes, CODE_PATTERN, BATCH_SIZE, async (chunk) => {
    const results = await lookUpBatch(context.http, chunk);
    const found = /* @__PURE__ */ new Map();
    for (const code of chunk) {
      const raw = results.get(code.toUpperCase());
      const events = raw?.["events"];
      if (raw !== void 0 && Array.isArray(events) && events.length > 0) {
        found.set(code, resultSnapshot(raw, code, report));
      }
    }
    return found;
  });
}
var slovenskaPosta = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [HOST]: { intervalMs: 1e4, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// slovenska_posta.entry.ts
var values = Object.values(slovenska_posta_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/slovenska_posta/index.ts must export one provider");
}
var slovenska_posta_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  slovenska_posta_entry_default as default
};
