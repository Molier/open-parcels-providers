// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/ceska_posta/index.ts
var ceska_posta_exports = {};
__export(ceska_posta_exports, {
  ceskaPosta: () => ceskaPosta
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

// open-parcels-kit:kit/units.ts
var KG_PER = {
  g: 1e-3,
  kg: 1,
  lb: 0.45359237,
  oz: 0.028349523125
};
function weightKg(value, unit, options = {}) {
  if (value === null || value === void 0 || !Number.isFinite(value)) {
    return null;
  }
  if (options.positive !== false && value <= 0) {
    return null;
  }
  const kg = unit === "g" ? value / 1e3 : unit === "kg" ? value : value * KG_PER[unit];
  if (options.digits === void 0) {
    return kg;
  }
  const scale = 10 ** options.digits;
  return Math.round(kg * scale) / scale;
}

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var RateLimitedError2 = server.RateLimitedError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var dayWindow2 = server.dayWindow;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var joinParts2 = server.joinParts;
var newestFirst2 = server.newestFirst;
var num = server.num;
var parseLocal2 = server.parseLocal;
var requestJson2 = server.requestJson;
var ruleStatus2 = server.ruleStatus;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var unknownReporter2 = server.unknownReporter;

// providers/ceska_posta/events.ts
var ZONE = "Europe/Prague";
var CARRIER_ID = "ceska_posta";
var NOT_FOUND = /* @__PURE__ */ new Set(["-3", "-4"]);
var notAState = (id) => ruleStatus2(CARRIER_ID, id) === "unknown";
function rank(id) {
  const mapped = rulesStatus2(CARRIER_ID, { code: id });
  return mapped?.stage === void 0 ? void 0 : [mapped.stage, mapped.status];
}
function normalizeEvents(backbone, enrichment) {
  const fromHistory = asArray2(asObject2(asObject2(backbone)["states"])["state"]).filter(isObject2);
  const fromPage = asArray2(asObject2(enrichment)["packageStates"]).filter(isObject2);
  if (fromHistory.length === 0) {
    return fromPage.map((event) => ({
      id: text(event["stateId"]) ?? "",
      date: text(event["date"]),
      time: text(event["time"]),
      text: text(event["text"])
    }));
  }
  const times = /* @__PURE__ */ new Map();
  for (const event of fromPage) {
    const time = text(event["time"]);
    const key = `${text(event["stateId"]) ?? ""}|${text(event["date"]) ?? ""}`;
    if (time !== null && !times.has(key)) {
      times.set(key, time);
    }
  }
  return fromHistory.map((event) => {
    const id = text(event["id"]) ?? "";
    const date = text(event["date"]);
    return { id, date, time: times.get(`${id}|${date ?? ""}`) ?? null, text: text(event["text"]) };
  });
}
function deriveStatus(events, report) {
  let best = null;
  for (const event of events) {
    if (event.id === "" || notAState(event.id) || NOT_FOUND.has(event.id)) {
      continue;
    }
    const ranked = rank(event.id);
    if (ranked === void 0) {
      report(event.id);
    } else if (best === null || ranked[0] > best[0]) {
      best = ranked;
    }
  }
  return best?.[1] ?? null;
}
function lastStatusText(events) {
  return events.filter((e) => !notAState(e.id) && e.text !== null).at(-1)?.text ?? null;
}
function buildHistory(events) {
  const history = [];
  for (const event of events) {
    if (event.id === "" || notAState(event.id) || event.date === null) {
      continue;
    }
    const at = parseLocal2(`${event.date.slice(0, 10)}T${event.time ?? "00:00"}`, ZONE);
    if (at !== null) {
      history.push({
        at,
        rawStatus: event.text ?? event.id,
        status: rank(event.id)?.[1] ?? null,
        location: null
      });
    }
  }
  return newestFirst2(history);
}

// providers/ceska_posta/check-digits.ts
var FORMATS = [
  // S10 (CZ)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>CZ)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/ceska_posta/index.ts
var CARRIER_ID2 = "ceska_posta";
var HISTORY_HOST = "b2c.cpost.cz";
var PACKAGE_HOST = "www.balikovna.cz";
var PLAUSIBLE = carrierPattern2("ceska_posta");
var BATCH_SIZE = 10;
var NOT_FOUND2 = /* @__PURE__ */ new Set(["-3", "-4"]);
var sameCode = (a, b) => a.replace(/\s+/g, "").toUpperCase() === b.replace(/\s+/g, "").toUpperCase();
async function readHistory(http, codes) {
  const url = new URL(`https://${HISTORY_HOST}/services/ParcelHistory/getDataAsJson`);
  url.searchParams.set("idParcel", codes.join(";"));
  url.searchParams.set("language", "en");
  const body = await requestJson2(http, url, "Česká pošta history");
  if (!Array.isArray(body)) {
    throw new UnexpectedResponseError("Česká pošta history did not answer with a list.");
  }
  const found = /* @__PURE__ */ new Map();
  for (const entry of body.filter(isObject2)) {
    const id = text(entry["id"]);
    const [only] = codes;
    const code = id === null ? codes.length === 1 ? only : void 0 : codes.find((candidate) => sameCode(candidate, id));
    if (id === null && code === void 0) {
      throw new UnexpectedResponseError("Česká pošta history answered without parcel ids.");
    }
    if (code !== void 0) {
      found.set(code, entry);
    }
  }
  return found;
}
async function readPackage(http, logger, code) {
  try {
    const url = new URL(`https://${PACKAGE_HOST}/o/cpb/package/${encodeURIComponent(code)}`);
    url.searchParams.set("lang", "en_US");
    const body = await requestJson2(http, url, "Balíkovna package");
    return isObject2(body) ? body : null;
  } catch (error) {
    if (error instanceof RateLimitedError2) {
      throw error;
    }
    logger.debug(
      { error: error instanceof Error ? error.name : "unknown" },
      "Balíkovna lookup failed."
    );
    return null;
  }
}
function isNotFound(backbone) {
  const states = asArray2(asObject2(backbone["states"])["state"]);
  return states.length === 0 || states.length === 1 && NOT_FOUND2.has(text(asObject2(states[0])["id"]) ?? "");
}
function toSnapshot(code, backbone, enrichment, report) {
  const events = normalizeEvents(backbone, enrichment);
  const status = deriveStatus(events, report);
  const delivered = status === "delivered";
  const history = buildHistory(events);
  const attributes = asObject2(backbone["attributes"]);
  const extra = asObject2(enrichment);
  const place = asObject2(extra["pickupPlace"]);
  const outDay = status === "out_for_delivery" ? events.findLast((e) => ruleStatus2(CARRIER_ID2, e.id) === "out_for_delivery")?.date ?? null : null;
  const window = dayWindow2(outDay, ZONE);
  const sender = text(extra["sender"]);
  const weight = num(attributes["weight"], { decimalComma: true });
  return snapshot2({
    carrier: CARRIER_ID2,
    trackingNumber: code,
    status,
    rawStatus: lastStatusText(events) ?? text(extra["statusMessage"]),
    delivered,
    deliveredAt: delivered ? history.find((e) => e.status === "delivered")?.at ?? null : null,
    expectedFrom: delivered ? null : window?.from ?? null,
    expectedTo: delivered ? null : window?.to ?? null,
    pickup: status === "at_pickup_point",
    pickupPoint: joinParts2(text(place["name"]), text(place["address"])),
    url: rulesTrackingUrl2(CARRIER_ID2, code),
    sender: sender === "-" ? null : sender,
    weightKg: weightKg(weight, "kg"),
    history,
    raw: { backbone, enrichment }
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code", { once: false });
  return trackBatches(barcodes, PLAUSIBLE, BATCH_SIZE, async (batch) => {
    const found = await readHistory(context.http, batch);
    const snapshots = /* @__PURE__ */ new Map();
    for (const code of batch) {
      const backbone = found.get(code) ?? null;
      if (backbone === null || isNotFound(backbone)) {
        continue;
      }
      const enrichment = await readPackage(context.http, context.logger, code);
      snapshots.set(code, toSnapshot(code, backbone, enrichment, report));
    }
    return snapshots;
  });
}
var ceskaPosta = defineCarrier2({
  id: CARRIER_ID2,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [HISTORY_HOST]: { intervalMs: 5e3, burst: 2 },
      [PACKAGE_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// ceska_posta.entry.ts
var values = Object.values(ceska_posta_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/ceska_posta/index.ts must export one provider");
}
var ceska_posta_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  ceska_posta_entry_default as default
};
