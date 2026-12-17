// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/geniki_taxydromiki/index.ts
var geniki_taxydromiki_exports = {};
__export(geniki_taxydromiki_exports, {
  genikiTaxydromiki: () => genikiTaxydromiki
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var own2 = server.own;
var readJson2 = server.readJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/geniki_taxydromiki/status.ts
var RETRACTS = { C_L2: "C_L1", C_E2: "C_E1", C_K9: "C_K8" };
var UNDO_DELIVERY = /* @__PURE__ */ new Set(["C_P4", "C_S5", "C_S8"]);
var CONTROL_CODES = /* @__PURE__ */ new Set([
  ...Object.keys(RETRACTS),
  ...Object.values(RETRACTS),
  ...UNDO_DELIVERY
]);
function mapCode(code) {
  return ruleStatus2("geniki_taxydromiki", code);
}
function decidingCode(checkpoints2) {
  const retracted = [];
  let deliveryUndone = false;
  for (const { code } of [...checkpoints2].reverse()) {
    if (code === null) {
      continue;
    }
    const target = own2(RETRACTS, code);
    if (target !== void 0) {
      retracted.push(target);
      continue;
    }
    const index = retracted.indexOf(code);
    if (index !== -1) {
      retracted.splice(index, 1);
      continue;
    }
    if (UNDO_DELIVERY.has(code)) {
      deliveryUndone = true;
      continue;
    }
    const mapped = mapCode(code);
    if (mapped !== null && !(mapped === "delivered" && deliveryUndone)) {
      return code;
    }
  }
  return null;
}
function localIso(value) {
  if (typeof value !== "string" || value.startsWith("1900-") || value.startsWith("0001-")) {
    return null;
  }
  return isoTime2(value, { naive: { zone: "Europe/Athens" }, dateOnly: false });
}

// providers/geniki_taxydromiki/index.ts
var CARRIER_ID = "geniki_taxydromiki";
var API_HOST = "taxydromiki.com";
var API_URL = `https://${API_HOST}/external_scripts/track-site.php`;
var TIMEOUT_MS = 6e4;
var RESULT_FOUND = 0;
var RESULT_NOT_FOUND = 9;
var BARCODE_PATTERN = carrierPattern2("geniki_taxydromiki");
var text3 = (value) => text(value, { numbers: false });
async function lookUp(http, barcode) {
  const response = await http.request(new URL(API_URL), {
    method: "POST",
    body: JSON.stringify({ lang: "en", voucherNo: barcode }),
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded"
    },
    timeoutMs: TIMEOUT_MS
  });
  expectStatus2(response, "Geniki Taxydromiki", 200);
  const payload = readJson2(response, "Geniki Taxydromiki");
  if (!isObject2(payload) || payload["success"] !== true) {
    throw new UnexpectedResponseError("Geniki Taxydromiki answered with an unexpected envelope.");
  }
  const entry = payload[barcode];
  const result = isObject2(entry) ? entry["TrackAndTraceResult"] : void 0;
  if (!isObject2(result)) {
    throw new UnexpectedResponseError("Geniki Taxydromiki reply lacks the requested code.");
  }
  if (result["Result"] === RESULT_NOT_FOUND) {
    return null;
  }
  if (result["Result"] !== RESULT_FOUND) {
    throw new UnexpectedResponseError("Geniki Taxydromiki returned an unexpected Result.");
  }
  return checkpoints(result).length === 0 ? null : result;
}
function checkpoints(result) {
  const container = result["Checkpoints"];
  const items = isObject2(container) ? container["Checkpoint"] : void 0;
  const list = Array.isArray(items) ? items : isObject2(items) ? [items] : [];
  const parsed = [];
  for (const item of list) {
    if (!isObject2(item)) {
      continue;
    }
    parsed.push({
      code: text3(item["StatusCode"]),
      label: text3(item["Status"]),
      at: localIso(item["StatusDate"]),
      location: text3(item["Shop"])
    });
  }
  return parsed.sort(
    (a, b) => (a.at === null ? -Infinity : Date.parse(a.at)) - (b.at === null ? -Infinity : Date.parse(b.at))
  );
}
function toSnapshot(raw, barcode, report) {
  const scans = checkpoints(raw);
  for (const scan of scans) {
    if (scan.code !== null && mapCode(scan.code) === null && !CONTROL_CODES.has(scan.code)) {
      report(scan.code);
    }
  }
  const status = mapCode(decidingCode(scans));
  const delivered = status === "delivered";
  const latest = scans.at(-1);
  let deliveredAt = null;
  if (delivered) {
    const scan = [...scans].reverse().find((s) => mapCode(s.code) === "delivered" && s.at !== null);
    deliveredAt = (raw["Status"] === "DELIVERED" ? localIso(raw["DeliveryDate"]) : null) ?? scan?.at ?? null;
  }
  const history = [];
  for (const scan of [...scans].reverse()) {
    const rawStatus = scan.label ?? scan.code;
    if (scan.at !== null && rawStatus !== null) {
      history.push({ at: scan.at, rawStatus, status: mapCode(scan.code), location: scan.location });
    }
  }
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: latest?.label ?? latest?.code ?? text3(raw["Status"]),
    delivered,
    deliveredAt,
    receiver: delivered ? text3(raw["Consignee"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history,
    raw
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code", { once: false });
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : toSnapshot(raw, barcode, report);
  });
}
var genikiTaxydromiki = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [API_HOST]: { intervalMs: 6e3, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// geniki_taxydromiki.entry.ts
var values = Object.values(geniki_taxydromiki_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/geniki_taxydromiki/index.ts must export one provider");
}
var geniki_taxydromiki_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  geniki_taxydromiki_entry_default as default
};
