// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/shopee_xpress/index.ts
var shopee_xpress_exports = {};
__export(shopee_xpress_exports, {
  shopeeXpress: () => shopeeXpress
});
import { z } from "zod";
import {
  carrierPattern,
  asObject as asObject2,
  defineCarrier,
  isObject,
  readJson,
  trackEach,
  TransientError,
  UnexpectedResponseError
} from "open-parcels/provider";

// providers/shopee_xpress/parse.ts
import {
  echoRef,
  ruleStatus,
  asArray,
  asObject,
  epochIso,
  newestFirst,
  snapshot,
  text,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "shopee_xpress";
var MARKETS = {
  BR: { host: "spx.com.br", language: "br", locale: "pt-BR" },
  ID: { host: "spx.co.id", language: "en", locale: "id" },
  MY: { host: "spx.com.my", language: "ms", locale: "ms" },
  PH: { host: "spx.ph", language: "en-ph", locale: "en-PH" },
  TH: { host: "spx.co.th", language: "th", locale: "th" },
  VN: { host: "spx.vn", language: "en", locale: "vi" }
};
var MARKET_IDS = Object.keys(MARKETS);
var STRINGS = { numbers: false };
function epochSeconds(value) {
  return typeof value === "number" && value > 0 ? epochIso(value, "s") : null;
}
function milestone(record) {
  const code = record["milestone_code"];
  return typeof code === "number" ? code : null;
}
function mapRecord(record) {
  const code = milestone(record);
  return code === null ? null : ruleStatus(CARRIER_ID, `milestone:${String(code)}`);
}
function describe(record) {
  return text(record["buyer_description"], STRINGS) ?? text(record["description"], STRINGS) ?? text(record["tracking_name"], STRINGS) ?? text(record["tracking_code"], STRINGS);
}
function records(raw) {
  return asArray(asObject(raw["sls_tracking_info"])["records"]).map((record) => asObject(record));
}
function orderSnapshot(raw, requested, market, report) {
  const all = records(raw);
  const newest = all[0] ?? {};
  const code = milestone(newest);
  const status = mapRecord(newest);
  if (code !== null && status === null) {
    report(String(code));
  }
  const entries = [];
  for (const record of all) {
    const at = epochSeconds(record["actual_time"]);
    const rawStatus = describe(record);
    if (record["display_flag"] === 1 && at !== null && rawStatus !== null) {
      entries.push({ at, status: mapRecord(record), rawStatus, location: null });
    }
  }
  const history = newestFirst(entries);
  const delivered = status === "delivered";
  const estimate = asObject(raw["edd_info"]);
  const echoed = text(asObject(raw["order_info"])["spx_tn"], STRINGS);
  return snapshot({
    carrier: CARRIER_ID,
    // Filed under the code tracked; the carrier's own number (a re-label) is only a reference.
    trackingNumber: requested,
    externalRef: echoRef(echoed, requested),
    status,
    rawStatus: describe(newest),
    deliveredAt: delivered ? epochSeconds(newest["actual_time"]) : null,
    expectedFrom: delivered ? null : epochSeconds(estimate["edd_min"]),
    expectedTo: delivered ? null : epochSeconds(estimate["edd_max"]),
    receiver: text(asObject(raw["sls_tracking_info"])["receiver_name"], STRINGS),
    url: rulesTrackingUrl(CARRIER_ID, echoed ?? requested, MARKETS[market].locale),
    history,
    raw
  });
}

// providers/shopee_xpress/index.ts
var CODE_PATTERN = carrierPattern("shopee_xpress");
var configSchema = z.looseObject({
  /** The market the parcels were sent in; a code only resolves on its own market's host. */
  market: z.enum(MARKET_IDS).meta({ title: "Market" })
});
var secretSchema = z.null();
async function lookUp(http, code, market) {
  const { host, language } = MARKETS[market];
  const url = new URL(`https://${host}/shipment/order/open/order/get_order_info`);
  url.searchParams.set("spx_tn", code);
  url.searchParams.set("language_code", language);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError(`Shopee Xpress answered HTTP ${response.status}.`);
  }
  const body = asObject2(readJson(response, "Shopee Xpress"));
  if (typeof body["retcode"] !== "number") {
    throw new UnexpectedResponseError("Shopee Xpress answered without a result code.");
  }
  if (body["retcode"] !== 0) {
    return null;
  }
  const data = body["data"];
  if (!isObject(data)) {
    throw new UnexpectedResponseError("Shopee Xpress answered success without data.");
  }
  return data;
}
async function track(context, barcodes) {
  const market = context.config.market;
  const unanswered = /* @__PURE__ */ new Set();
  const report = (code) => {
    context.reportUnknown("milestone_code", code);
  };
  const result = await trackEach(barcodes, CODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode, market);
    if (raw === null) {
      unanswered.add(barcode);
      return null;
    }
    return orderSnapshot(raw, barcode, market, report);
  });
  const really = result.asked === void 0 ? null : new Set(result.asked);
  const skipped = (barcode) => really !== null && CODE_PATTERN.test(barcode) && !really.has(barcode);
  const asked = barcodes.filter((barcode) => !unanswered.has(barcode) && !skipped(barcode));
  return { snapshots: result.snapshots, complete: asked.length === barcodes.length, asked };
}
var PUBLIC = { intervalMs: 6e3, burst: 2 };
var shopeeXpress = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      ...Object.fromEntries(MARKET_IDS.map((id) => [MARKETS[id].host, PUBLIC])),
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// shopee_xpress.entry.ts
var values = Object.values(shopee_xpress_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/shopee_xpress/index.ts must export one provider");
}
var shopee_xpress_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  shopee_xpress_entry_default as default
};
