// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/dynalogic/index.ts
var dynalogic_exports = {};
__export(dynalogic_exports, {
  dynalogic: () => dynalogic
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";
var GENERIC_POSTCODE = /^[A-Z0-9 -]{3,10}$/i;
var CLEANERS = {
  upper: (value) => value.trim().toUpperCase(),
  compact: (value) => value.replace(/\s+/g, "").toUpperCase(),
  spaced: (value) => value.trim().toUpperCase().replace(/\s+/g, " ")
};
function postcodeSchema(options = {}) {
  const pattern = options.pattern ?? GENERIC_POSTCODE;
  const clean = options.clean ?? "trim";
  if (clean === "none") return z.string().regex(pattern);
  if (clean === "trim") return z.string().trim().regex(pattern);
  return z.string().transform(CLEANERS[clean]).pipe(z.string().regex(pattern));
}

// open-parcels-api:api
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var num = server.num;
var objects2 = server.objects;
var readObject = server.readObject;
var recipientPostcode2 = server.recipientPostcode;
var ruleFieldsStatus2 = server.ruleFieldsStatus;
var rulesStatus2 = server.rulesStatus;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;
var zonedIso2 = server.zonedIso;

// providers/dynalogic/index.ts
var CARRIER_ID = "dynalogic";
var HOST = "api.dynagroup.nl";
var ZONE = "Europe/Amsterdam";
var POSTCODE = postcodeSchema({ clean: "compact", pattern: /^[1-9]\d{3}([A-Z]{2})?$/ });
var configSchema = z2.object({
  /** Orders are looked up by order number and the recipient's postcode, e.g. `1234AB`. */
  postalCode: POSTCODE.optional().meta({ title: "Postcode" })
});
var ACTIVITY_TEXT_KEYS = ["Description", "ActivityDescription", "Text", "Name", "Status"];
var ADDRESSEE_NAME_KEYS = ["Name1", "Company", "Name", "FullName", "CompanyName"];
var PLAUSIBLE = carrierPattern2("dynalogic");
function statusOf(parts, report) {
  const fields = {};
  for (const [name, value] of Object.entries(parts)) {
    if (value === null) {
      continue;
    }
    if (rulesStatus2(CARRIER_ID, { code: `${name}:${value}` }) === null) {
      report(`${name}:${value}`);
    } else {
      fields[name] = value;
    }
  }
  return Object.keys(fields).length === 0 ? null : ruleFieldsStatus2(CARRIER_ID, fields);
}
function numeric(value) {
  const n = num(value);
  return n === null ? null : String(n);
}
function timestamp(value) {
  const raw = text(value);
  const compact = raw === null ? null : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(raw);
  if (compact === null) {
    return isoTime2(raw, { naive: { zone: ZONE }, epoch: "auto", epochStrings: true });
  }
  const n = (index) => Number(compact[index]);
  return zonedIso2(
    { year: n(1), month: n(2), day: n(3), hour: n(4), minute: n(5), second: n(6) },
    ZONE
  );
}
async function lookUp(http, code, postalCode) {
  const url = new URL(
    `https://${HOST}/track-middleware/v1/transportorder/full/ordernumber/${encodeURIComponent(code)}/zipcode/${encodeURIComponent(postalCode.toLowerCase())}`
  );
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status === 404) {
    return null;
  }
  expectStatus2(response, "Dynalogic tracking");
  return readObject(response, "Dynalogic tracking");
}
function history(order) {
  const events = [];
  for (const activity of objects2(order["Activities"])) {
    const at = timestamp(activity["ExecutedDateTime"]);
    const rawStatus = ACTIVITY_TEXT_KEYS.map((key) => text(activity[key])).find((value) => value !== null) ?? null;
    if (at !== null && rawStatus !== null) {
      events.push({ at, rawStatus, status: null, location: null });
    }
  }
  return newestFirst2(events);
}
function receiver(order) {
  const addressee = order["Addressee"];
  if (typeof addressee === "string") {
    return text(addressee);
  }
  const block = asObject2(addressee);
  return ADDRESSEE_NAME_KEYS.map((key) => text(block[key])).find((name) => name !== null) ?? null;
}
function toSnapshot(raw, barcode, report) {
  const status = statusOf(
    {
      scenario: text(raw["Scenario"])?.toUpperCase() ?? null,
      step: numeric(raw["ActiveStep"]),
      result: numeric(raw["TransportResultCode"])
    },
    report
  );
  const parts = [raw["Scenario"], raw["ActiveStep"], raw["TransportResultCode"]].map(
    (part) => text(part) ?? "?"
  );
  const order = asObject2(raw["OrderData"]);
  const events = history(order);
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: parts.every((part) => part === "?") ? null : parts.join("/"),
    deliveredAt: delivered ? events[0]?.at ?? null : null,
    sender: text(order["CustomerName"]),
    receiver: receiver(order),
    history: events,
    raw
  });
}
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status");
  const postcode = recipientPostcode2(context, context.config.postalCode, "Dynalogic", POSTCODE);
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const raw = await lookUp(context.http, code, postcode);
    return raw === null ? null : toSnapshot(raw, tracked, report);
  });
}
var dynalogic = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// dynalogic.entry.ts
var values = Object.values(dynalogic_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/dynalogic/index.ts must export one provider");
}
var dynalogic_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  dynalogic_entry_default as default
};
