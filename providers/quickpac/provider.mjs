// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/quickpac/index.ts
var quickpac_exports = {};
__export(quickpac_exports, {
  quickpac: () => quickpac
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var objects2 = server.objects;
var readObject = server.readObject;
var ruleFieldsStatus2 = server.ruleFieldsStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/quickpac/index.ts
var CARRIER_ID = "quickpac";
var ZONE = "Europe/Zurich";
var HOST = "parcelsearch.quickpac.ch";
var BASE = `https://${HOST}/api/ParcelSearch`;
var BARCODE = carrierPattern2("quickpac");
function codeStatus(code2) {
  if (code2 === null) {
    return null;
  }
  const fields = { code: String(code2), group: String(Math.floor(code2 / 100)) };
  return ruleFieldsStatus2(CARRIER_ID, fields);
}
var configSchema = z2.object({});
var secretSchema = z2.null();
async function lookUp(http, barcode) {
  const url = new URL(`${BASE}/GetPublicTracking/${encodeURIComponent(barcode)}/de/false`);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status === 400) {
    const canary = await http.request(new URL(`${BASE}/GetTrackingStartup/de`));
    if (canary.status === 200) {
      return null;
    }
    throw new UnexpectedResponseError(
      "Quickpac's tracking route answers 400 and its start-up call fails."
    );
  }
  if (response.status !== 200) {
    throw new TransientError(`Quickpac answered HTTP ${response.status}.`);
  }
  return readObject(response, "Quickpac");
}
var STRINGS = { numbers: false };
var code = (value) => typeof value === "number" && Number.isInteger(value) ? value : null;
function toSnapshot(raw, barcode, report) {
  const events = [];
  for (const entry of objects2(raw["Protocol"])) {
    const at = isoTime2(entry["Time"], { naive: { zone: ZONE } });
    const entryCode = code(entry["Status"]);
    const rawStatus = text(entry["StatusText"], STRINGS) ?? (entryCode === null ? null : String(entryCode));
    if (at !== null && rawStatus !== null) {
      events.push({ at, status: codeStatus(entryCode), rawStatus, location: null });
    }
  }
  const history = newestFirst2(events);
  const lastCode = code(raw["LastStatusCode"]);
  const status = codeStatus(lastCode);
  if (lastCode !== null && status === null) {
    report(String(lastCode));
  }
  const delivered = status === "delivered";
  const identCode = text(raw["IdentCode"], STRINGS) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: identCode,
    status,
    rawStatus: text(raw["LastStatus"], STRINGS) ?? (lastCode === null ? null : String(lastCode)),
    delivered,
    deliveredAt: delivered ? history.find((entry) => entry.status === "delivered")?.at ?? null : null,
    // Code 2600 carries the state; the address itself sits behind a personal token.
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl2(CARRIER_ID, identCode),
    history,
    raw
  });
}
async function track(context, barcodes) {
  const report = (value) => {
    context.reportUnknown("status_code", value);
  };
  return trackEach2(barcodes, BARCODE, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : toSnapshot(raw, barcode, report);
  });
}
var quickpac = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [HOST]: { intervalMs: 4e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// quickpac.entry.ts
var values = Object.values(quickpac_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/quickpac/index.ts must export one provider");
}
var quickpac_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  quickpac_entry_default as default
};
