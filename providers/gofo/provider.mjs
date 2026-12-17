// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/gofo/index.ts
var gofo_exports = {};
__export(gofo_exports, {
  gofo: () => gofo
});
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  expectStatus,
  isObject as isObject2,
  objects as objects2,
  readObject,
  text as text2,
  trackEach,
  unknownReporter,
  UnexpectedResponseError
} from "open-parcels/provider";

// providers/gofo/parse.ts
import {
  isObject,
  isoTime as kitIsoTime,
  newestFirst,
  num,
  objects,
  ruleStatus,
  rulesTrackingUrl,
  snapshot,
  text,
  zonedIso
} from "open-parcels/provider";
var CARRIER_ID = "gofo";
var WALL_CLOCK_ZONE = "America/Los_Angeles";
function isoTime(value, wallClock) {
  if (typeof value !== "string") {
    return null;
  }
  if (!wallClock) {
    return kitIsoTime(value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"), {
      naive: { zone: "America/Los_Angeles" }
    });
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(value);
  if (match === null) {
    return null;
  }
  const n = (index) => Number(match[index] ?? "0");
  return zonedIso(
    { year: n(1), month: n(2), day: n(3), hour: n(4), minute: n(5), second: n(6) },
    WALL_CLOCK_ZONE
  );
}
function events(raw) {
  return objects(raw["trackEventList"]);
}
function mapCode(code) {
  return code === null ? null : ruleStatus(CARRIER_ID, `process:${code}`);
}
function resolve(raw, report) {
  const last = isObject(raw["lastTrackEvent"]) ? raw["lastTrackEvent"] : events(raw)[0] ?? {};
  const code = text(last["processCode"]);
  const mapped = mapCode(code);
  if (mapped !== null) {
    return { status: mapped, rawStatus: text(last["processContent"]) ?? code };
  }
  if (code !== null) {
    report(code);
  }
  const itemStatus = text(raw["status"]);
  const fallback = itemStatus === null ? null : ruleStatus(CARRIER_ID, `item:${itemStatus}`);
  if (itemStatus !== null && fallback === null) {
    report(`status:${itemStatus}`);
  }
  return { status: fallback, rawStatus: itemStatus ?? code };
}
function publicUrl(barcode) {
  return rulesTrackingUrl(CARRIER_ID, barcode);
}
function toSnapshot(raw, barcode, options) {
  const { status, rawStatus } = resolve(raw, options.report);
  const delivered = status === "delivered";
  const history = [];
  for (const event of events(raw)) {
    const at = isoTime(event["processDate"], options.wallClock);
    const code = text(event["processCode"]);
    const label = text(event["processContent"]) ?? code;
    if (at !== null && label !== null) {
      history.push({ at, rawStatus: label, status: mapCode(code), location: null });
    }
  }
  const deliveryEvent = events(raw).find((e) => mapCode(text(e["processCode"])) === "delivered") ?? (isObject(raw["lastTrackEvent"]) ? raw["lastTrackEvent"] : {});
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus,
    delivered,
    deliveredAt: delivered ? isoTime(deliveryEvent["processDate"], options.wallClock) : null,
    pickup: status === "at_pickup_point",
    url: publicUrl(barcode),
    weightKg: num(raw["weight"]),
    history: newestFirst(history),
    raw
  });
}

// providers/gofo/index.ts
var API_HOST = "www.gofo.com";
var TRANSPORT_A = /* @__PURE__ */ new Set(["US", "CA"]);
var TRANSPORT_B_LANG = {
  IT: "it",
  FR: "fr",
  ES: "es",
  NL: "nl"
};
var BARCODE_PATTERN = carrierPattern("gofo");
function countryOf(barcode) {
  return BARCODE_PATTERN.exec(barcode)?.[1] ?? null;
}
async function post(http, path, barcode, headers) {
  const response = await http.request(new URL(`https://${API_HOST}${path}`), {
    method: "POST",
    body: JSON.stringify({ numberList: [barcode] }),
    headers: { "content-type": "application/json", accept: "application/json", ...headers }
  });
  expectStatus(response, "GOFO", 200);
  return readObject(response, "GOFO");
}
function pick(items, barcode) {
  return objects2(items).find((item) => text2(item["waybillNo"]) === barcode) ?? null;
}
async function transportA(http, barcode, country) {
  const payload = await post(
    http,
    `/${country.toLowerCase()}/cnee-api/consignee/track/query`,
    barcode,
    {
      "user-time-zone": WALL_CLOCK_ZONE
    }
  );
  const data = isObject2(payload["data"]) ? payload["data"] : {};
  if (payload["success"] !== true && payload["success"] !== 1) {
    if (data["error"] !== void 0 && data["error"] !== null) {
      return null;
    }
    throw new UnexpectedResponseError("GOFO answered with an unknown failure envelope.");
  }
  return pick(data["success"], barcode);
}
async function transportB(http, barcode, country) {
  const payload = await post(
    http,
    `/${country.toLowerCase()}/open-api/official/track/queryTrackV2`,
    barcode,
    {
      lang: TRANSPORT_B_LANG[country] ?? "en"
    }
  );
  if (payload["code"] !== 200) {
    throw new UnexpectedResponseError("GOFO answered with a failure code.");
  }
  return pick(payload["data"], barcode);
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code", { once: false });
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const country = countryOf(barcode) ?? "";
    const wallClock = TRANSPORT_A.has(country);
    let raw = null;
    if (wallClock) {
      raw = await transportA(context.http, barcode, country);
    } else if (TRANSPORT_B_LANG[country] !== void 0) {
      raw = await transportB(context.http, barcode, country);
    }
    return raw === null ? null : toSnapshot(raw, barcode, { wallClock, report });
  });
}
var gofo = defineCarrier({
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

// gofo.entry.ts
var values = Object.values(gofo_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/gofo/index.ts must export one provider");
}
var gofo_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  gofo_entry_default as default
};
