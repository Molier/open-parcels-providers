// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/aramex/index.ts
var aramex_exports = {};
__export(aramex_exports, {
  aramex: () => aramex
});
import { z } from "zod";
import {
  carrierPattern,
  readDate,
  asArray,
  asObject,
  defineCarrier,
  isObject,
  isoTime,
  newestFirst,
  readObject,
  ruleStatus,
  snapshot,
  text,
  trackEach,
  TransientError,
  zonedIso,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "aramex";
var PLAUSIBLE = carrierPattern("aramex");
var COUNTRIES = {
  // `locale` picks the country's tracking page in the shared rules.
  AU: { host: "www.aramex.com.au", locale: "en-AU", zone: "Australia/Sydney" },
  NZ: { host: "www.aramex.co.nz", locale: "en-NZ", zone: "Pacific/Auckland" }
};
function clean(value) {
  const raw = text(value);
  if (raw === null) {
    return null;
  }
  const printable = raw.replace(new RegExp("\\p{Cc}", "gu"), " ");
  return printable.replace(/\s+/g, " ").trim().slice(0, 200) || null;
}
async function lookUp(http, country, barcode) {
  const url = new URL(`https://${COUNTRIES[country].host}/umbraco/api/TrackingApi/GetTrackingData`);
  url.searchParams.set("LabelNo", barcode);
  url.searchParams.set("dataFormat", "json");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError(`Aramex tracking answered HTTP ${response.status}.`);
  }
  const result = readObject(response, "Aramex tracking")["result"];
  return isObject(result) && Array.isArray(result["Scans"]) ? result : null;
}
function scans(result, zone) {
  return asArray(result["Scans"]).flatMap((entry) => {
    const scan = asObject(entry);
    const at = isoTime(scan["RealDateTime"] ?? scan["Date"], { naive: { zone } });
    return at === null ? [] : [{ at, code: text(scan["Status"]), label: clean(scan["StatusDescription"]) }];
  });
}
function etaWindow(value, zone) {
  const day = readDate(text(value), "DMY");
  if (day === null) {
    return { from: null, to: null };
  }
  return {
    from: zonedIso(day, zone),
    to: zonedIso({ ...day, hour: 23, minute: 59, second: 59 }, zone)
  };
}
function aramexSnapshot(result, barcode, country, report) {
  const { zone, locale } = COUNTRIES[country];
  const ordered = newestFirst(
    scans(result, zone).map((scan) => ({
      at: scan.at,
      rawStatus: scan.label ?? scan.code ?? "",
      status: ruleStatus(CARRIER_ID, scan.code),
      location: null
    }))
  );
  const codes = scans(result, zone).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  for (const code of new Set(codes.map((scan) => scan.code))) {
    ruleStatus(CARRIER_ID, code, report);
  }
  const newest = codes[0];
  const status = ruleStatus(CARRIER_ID, newest?.code ?? null);
  const delivered = status === "delivered";
  const window = delivered ? { from: null, to: null } : etaWindow(result["DeliveryETADate"], zone);
  const label = text(result["LabelNumber"]) ?? barcode;
  const history = ordered.filter((event) => event.rawStatus !== "");
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: label,
    status,
    rawStatus: newest?.label ?? newest?.code ?? null,
    delivered,
    deliveredAt: delivered ? newest?.at ?? null : null,
    expectedFrom: window.from,
    expectedTo: window.to,
    url: rulesTrackingUrl(CARRIER_ID, label, locale),
    history,
    // Only what the mapping needs: the full answer carries names and addresses.
    raw: {
      country,
      LabelNumber: label,
      DeliveryETADate: result["DeliveryETADate"] ?? null,
      Scans: codes.map((scan) => ({
        at: scan.at,
        Status: scan.code,
        StatusDescription: scan.label
      }))
    }
  });
}
var configSchema = z.looseObject({
  country: z.enum(["AU", "NZ"]).default("AU").describe("Aramex Australia or Aramex New Zealand.").meta({ title: "Country" })
});
var secretSchema = z.null();
var LIMIT = { intervalMs: 5e3, burst: 2 };
var aramex = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [COUNTRIES.AU.host]: LIMIT,
      [COUNTRIES.NZ.host]: LIMIT,
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track: (context, barcodes) => trackEach(barcodes, PLAUSIBLE, async (barcode) => {
    const result = await lookUp(context.http, context.config.country, barcode);
    return result === null ? null : aramexSnapshot(result, barcode, context.config.country, (code) => {
      context.reportUnknown("status_code", code);
    });
  })
});

// aramex.entry.ts
var values = Object.values(aramex_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/aramex/index.ts must export one provider");
}
var aramex_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  aramex_entry_default as default
};
