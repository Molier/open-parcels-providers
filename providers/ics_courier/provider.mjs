// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/ics_courier/index.ts
var ics_courier_exports = {};
__export(ics_courier_exports, {
  icsCourier: () => icsCourier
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
var isoTime2 = server.isoTime;
var rulesStatus2 = server.rulesStatus;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unescapeHtml2 = server.unescapeHtml;
var zonedIso2 = server.zonedIso;

// providers/ics_courier/tracking.ts
var CARRIER_ID = "ics_courier";
var TRACKING_HOST = "www1.icscourier.ca";
var SOAP_NAMESPACE = "http://www.icscourier.ca/";
var SOAP_ACTION = `${SOAP_NAMESPACE}TracePackgeWithSequence`;
var TIME_ZONE = "America/Toronto";
var BARCODE_PATTERN = carrierPattern2("ics_courier");
function escapeXml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
function envelope(barcode) {
  return `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><TracePackgeWithSequence xmlns="${SOAP_NAMESPACE}"><TrackNums><string>${escapeXml(barcode)}</string></TrackNums><DetailInfo>false</DetailInfo></TracePackgeWithSequence></soap:Body></soap:Envelope>`;
}
var PREFIX = String.raw`(?:[\w.-]+:)?`;
var RECORD = new RegExp(
  String.raw`<${PREFIX}TrackingInfoWithSeq(?:\s[^>]*)?>((?:(?!<${PREFIX}TrackingInfoWithSeq[\s>/]).)*?)</${PREFIX}TrackingInfoWithSeq>`,
  "gs"
);
var LEAF = new RegExp(String.raw`<${PREFIX}(\w+)(?:\s[^>]*)?>([^<]*)</${PREFIX}\1>`, "g");
function parseRecords(body) {
  if (/<!DOCTYPE/i.test(body)) {
    throw new UnexpectedResponseError("ICS Courier answered with a DTD.");
  }
  if (new RegExp(`<${PREFIX}Fault[\\s>]`).test(body)) {
    throw new UnexpectedResponseError("ICS Courier answered with a SOAP fault.");
  }
  if (!new RegExp(`<${PREFIX}Envelope[\\s>]`).test(body)) {
    throw new UnexpectedResponseError("ICS Courier did not answer with a SOAP envelope.");
  }
  const records = [];
  for (const match of body.matchAll(RECORD)) {
    const fields = {};
    for (const leaf of (match[1] ?? "").matchAll(LEAF)) {
      fields[leaf[1] ?? ""] = unescapeHtml2(leaf[2] ?? "").trim();
    }
    if (Object.keys(fields).length > 0) {
      records.push(fields);
    }
  }
  return records;
}
function isNotFound(record) {
  return (record["Status"] ?? "").trim().toLowerCase() === "not found" && !record["Code"];
}
async function lookUp(http, barcode) {
  const response = await http.request(
    new URL(`https://${TRACKING_HOST}/icsapicnswebservice/service.asmx`),
    {
      method: "POST",
      headers: { "content-type": "text/xml; charset=utf-8", soapaction: `"${SOAP_ACTION}"` },
      body: envelope(barcode),
      maxBytes: 512 * 1024
    }
  );
  expectStatus2(response, "ICS Courier tracking", 200);
  const records = parseRecords(response.body);
  if (records.length === 0) {
    throw new UnexpectedResponseError("ICS Courier answered without a tracking record.");
  }
  const events = records.filter((record) => !isNotFound(record));
  return events.length === 0 ? null : events;
}
function recordTime(value) {
  const local = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/.exec(
    value ?? ""
  );
  if (local !== null) {
    return zonedIso2(
      {
        year: Number(local[1]),
        month: Number(local[2]),
        day: Number(local[3]),
        hour: Number(local[4]),
        minute: Number(local[5]),
        second: Number(local[6] ?? 0)
      },
      TIME_ZONE
    );
  }
  return isoTime2(value, { naive: "reject" });
}
function describe(record) {
  const status = record["Status"] ?? "";
  const code = text(record["Code"]);
  if (status.includes(":")) {
    const head = (status.split(":")[0] ?? "").trim().replace(/\s+at$/i, "");
    return text(head) ?? code;
  }
  return code;
}
function sequence(record) {
  const value = Number.parseInt(record["Sequence"] ?? "", 10);
  return Number.isNaN(value) ? 0 : value;
}
function ordered(records) {
  const seen = /* @__PURE__ */ new Set();
  const unique = records.filter((record) => {
    const key = [record["Sequence"], record["Code"], record["StatusDate"]].join("|");
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
  const time = (record) => {
    const iso = recordTime(record["StatusDate"]);
    return iso === null ? Number.NEGATIVE_INFINITY : Date.parse(iso);
  };
  return unique.sort((a, b) => sequence(a) - sequence(b) || time(a) - time(b));
}
function trackingSnapshot(barcode, records, report) {
  const events = ordered(records);
  const reported = /* @__PURE__ */ new Set();
  const mapCode = (code) => {
    const key = code === void 0 || code === "" ? "(empty)" : code;
    const status2 = rulesStatus2("ics_courier", { code: key })?.status ?? null;
    if (status2 === null && !reported.has(key)) {
      reported.add(key);
      report("status_code", key);
    }
    return status2;
  };
  const history = [];
  for (const record of events) {
    const at = recordTime(record["StatusDate"]);
    const rawStatus = describe(record);
    if (at !== null && rawStatus !== null) {
      history.push({ at, rawStatus, status: mapCode(record["Code"]), location: null });
    }
  }
  history.reverse();
  const latest = events.at(-1);
  const status = latest === void 0 ? null : mapCode(latest["Code"]);
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: latest === void 0 ? null : describe(latest),
    delivered,
    deliveredAt: delivered ? recordTime(latest?.["StatusDate"]) : null,
    history,
    raw: { records }
  });
}

// providers/ics_courier/index.ts
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function track(context, barcodes) {
  const report = (kind, key) => {
    context.reportUnknown(kind, key);
  };
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const records = await lookUp(context.http, barcode);
    return records === null ? null : trackingSnapshot(barcode, records, report);
  });
}
var icsCourier = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// ics_courier.entry.ts
var values = Object.values(ics_courier_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/ics_courier/index.ts must export one provider");
}
var ics_courier_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  ics_courier_entry_default as default
};
