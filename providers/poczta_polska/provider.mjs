// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/poczta_polska/index.ts
var poczta_polska_exports = {};
__export(poczta_polska_exports, {
  pocztaPolska: () => pocztaPolska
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
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var objects2 = server.objects;
var positive2 = server.positive;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/poczta_polska/status.ts
function codeStatus(code) {
  return ruleStatus2("poczta_polska", code);
}

// providers/poczta_polska/check-digits.ts
var FORMATS = [
  // S10 (PL)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>PL)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/poczta_polska/index.ts
var CARRIER_ID = "poczta_polska";
var ZONE = "Europe/Warsaw";
var PORTAL = new URL("https://emonitoring.poczta-polska.pl/");
var API_HOST = "uss.poczta-polska.pl";
var API_BASE = `https://${API_HOST}/uss/v2.0/tracking`;
var BARCODE = carrierPattern2("poczta_polska");
var text3 = (value) => text(value, { numbers: false });
var configSchema = z2.object({});
var secretSchema = z2.null();
async function readKey(http) {
  const response = await http.request(PORTAL, { redirect: "manual" });
  if (response.status !== 200) {
    throw new TransientError(`Poczta Polska portal answered HTTP ${response.status}.`);
  }
  const tag = /<[^>]*\bid=["']widgetTracking["'][^>]*>/i.exec(response.body)?.[0] ?? "";
  const attribute = (name) => new RegExp(`\\b${name}=["']([^"']*)["']`, "i").exec(tag)?.[1]?.trim() ?? "";
  const base = attribute("data-urltracking");
  const key = attribute("data-apikey");
  if (base === "" || key === "") {
    throw new UnexpectedResponseError("Poczta Polska portal no longer shows the tracking widget.");
  }
  if (base !== API_BASE) {
    throw new UnexpectedResponseError("Poczta Polska portal advertises an unexpected endpoint.");
  }
  return key;
}
async function post(http, barcode, key) {
  const response = await http.request(new URL(`${API_BASE}/checkmailex`), {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json", accept: "application/json", API_KEY: key },
    body: JSON.stringify({ language: "EN", number: barcode, addPostOfficeInfo: false })
  });
  if (response.status === 401) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`Poczta Polska tracking answered HTTP ${response.status}.`);
  }
  return readObject(response, "Poczta Polska tracking");
}
var usable = (mail) => objects2(mail["events"]).filter((event) => event["canceled"] !== true);
function found(payload) {
  const mail = payload["mailInfo"];
  if (!isObject2(mail)) {
    if (payload["mailStatus"] !== -1) {
      throw new UnexpectedResponseError("Poczta Polska answered without parcel details.");
    }
    return null;
  }
  const grouped = Array.isArray(mail["components"]) && mail["components"].length > 0;
  return grouped || usable(mail).length === 0 ? null : payload;
}
function toSnapshot(raw, barcode, report) {
  const mail = asObject2(raw["mailInfo"]);
  const timed = usable(mail).map((event) => ({
    event,
    at: isoTime2(event["time"], { naive: { zone: ZONE } })
  })).filter((entry) => entry.at !== null).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const history = [];
  for (const { event, at } of timed) {
    const code2 = text3(event["code"]);
    const rawStatus = text3(event["name"]) ?? code2;
    if (rawStatus !== null) {
      history.push({ at, status: codeStatus(code2), rawStatus, location: null });
    }
  }
  const latest = history[0];
  const latestEvent = timed[0]?.event;
  const code = text3(latestEvent?.["code"]);
  const status = codeStatus(code);
  if (code !== null && status === null) {
    report(code);
  }
  const delivered = status === "delivered" || mail["finished"] === true && status === null;
  const office = asObject2(latestEvent?.["postOffice"]);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(text3(raw["number"]), barcode),
    status,
    rawStatus: latest?.rawStatus ?? null,
    delivered,
    deliveredAt: delivered ? latest?.at ?? null : null,
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" ? text3(office["name"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode, "pl"),
    weightKg: positive2(mail["weight"]),
    history,
    raw
  });
}
async function lookUp(http, holder, barcode) {
  holder.key ??= await readKey(http);
  let payload = await post(http, barcode, holder.key);
  if (payload === null) {
    holder.key = await readKey(http);
    payload = await post(http, barcode, holder.key);
    if (payload === null) {
      throw new TransientError("Poczta Polska refused the widget key twice.");
    }
  }
  return found(payload);
}
function track(context, barcodes) {
  const holder = { key: null };
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackEach2(barcodes, BARCODE, async (barcode) => {
    const raw = await lookUp(context.http, holder, barcode);
    return raw === null ? null : toSnapshot(raw, barcode, report);
  });
}
var pocztaPolska = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [API_HOST]: { intervalMs: 4e3, burst: 2 },
      [PORTAL.hostname]: { intervalMs: 3e4, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// poczta_polska.entry.ts
var values = Object.values(poczta_polska_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/poczta_polska/index.ts must export one provider");
}
var poczta_polska_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  poczta_polska_entry_default as default
};
