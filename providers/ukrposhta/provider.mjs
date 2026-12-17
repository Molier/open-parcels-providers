// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/ukrposhta/index.ts
var ukrposhta_exports = {};
__export(ukrposhta_exports, {
  ukrposhta: () => ukrposhta
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var readJson2 = server.readJson;
var ruleStatus2 = server.ruleStatus;
var ruleTextStatus2 = server.ruleTextStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/ukrposhta/check-digits.ts
var FORMATS = [
  // S10 (UA)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>UA)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/ukrposhta/index.ts
var CARRIER_ID = "ukrposhta";
var API_HOST = "www.ukrposhta.ua";
var ZONE = "Europe/Kyiv";
var publicBearer = () => carrierKey2(CARRIER_ID, "public_bearer");
var BARCODE_PATTERN = carrierPattern2("ukrposhta");
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function lookUp(http, barcode) {
  const url = new URL(`https://${API_HOST}/status-tracking/0.0.1/statuses`);
  url.searchParams.set("barcode", barcode);
  url.searchParams.set("lang", "en");
  const response = await http.request(url, {
    headers: { accept: "application/json", authorization: `Bearer ${publicBearer()}` }
  });
  if (response.status === 401 || response.status === 403) {
    throw new TransientError(
      `Ukrposhta refused the public tracking request (HTTP ${response.status}).`
    );
  }
  if (response.status === 404) {
    return null;
  }
  expectStatus2(response, "Ukrposhta", 200);
  const payload = readJson2(response, "Ukrposhta");
  if (!Array.isArray(payload) || !payload.every(isObject2)) {
    throw new UnexpectedResponseError("Ukrposhta did not answer with a list of events.");
  }
  return payload.length === 0 ? null : payload;
}
function classify(events) {
  let returning = false;
  return events.map((event) => {
    const code = text(event["event"]);
    const byCode = code === null ? null : ruleStatus2(CARRIER_ID, code);
    returning ||= byCode === "returning" || ruleTextStatus2(CARRIER_ID, text(event["eventName"])) === "returning";
    const status = returning ? "returning" : byCode;
    return { event, code, status };
  });
}
function rawText(event) {
  const parts = [text(event["event"]), text(event["eventName"])].filter((part) => part !== null);
  return parts.length === 0 ? null : parts.join(" ");
}
function history(classified) {
  const events = [];
  for (const { event, status } of classified) {
    const at = isoTime2(event["date"], { naive: { zone: ZONE }, dateOnly: false });
    const rawStatus = rawText(event);
    if (at !== null && rawStatus !== null) {
      events.push({ at, status, rawStatus, location: null });
    }
  }
  return events.reverse();
}
function ukrposhtaSnapshot(events, barcode, report) {
  const classified = classify(events);
  const final = classified.at(-1);
  if (final?.status === null && final.code !== null) {
    report(/^\d+$/.test(final.code) ? final.code : "non-numeric");
  }
  const status = [...classified].reverse().find((entry) => entry.status !== null)?.status ?? null;
  const delivered = status === "delivered";
  const deliveredEvent = delivered ? [...classified].reverse().find((entry) => entry.status === "delivered") : void 0;
  const code = text(final?.event["barcode"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    // Filed under the code tracked; the carrier's own number (a re-label) is only a reference.
    trackingNumber: barcode,
    externalRef: echoRef2(code, barcode),
    status,
    rawStatus: final === void 0 ? null : rawText(final.event),
    delivered,
    deliveredAt: deliveredEvent === void 0 ? null : isoTime2(deliveredEvent.event["date"], { naive: { zone: ZONE }, dateOnly: false }),
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl2(CARRIER_ID, code),
    history: history(classified),
    raw: { trackingNumber: barcode, events }
  });
}
function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("event_code", code);
  };
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const events = await lookUp(context.http, barcode);
    return events === null ? null : ukrposhtaSnapshot(events, barcode, report);
  });
}
var ukrposhta = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [API_HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// ukrposhta.entry.ts
var values = Object.values(ukrposhta_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/ukrposhta/index.ts must export one provider");
}
var ukrposhta_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  ukrposhta_entry_default as default
};
