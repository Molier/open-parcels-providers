// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/dragonfly/index.ts
var dragonfly_exports = {};
__export(dragonfly_exports, {
  dragonfly: () => dragonfly
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var epoch = server.epoch;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var objects2 = server.objects;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/dragonfly/index.ts
var CARRIER_ID = "dragonfly";
var COUNTRIES = {
  NL: {
    host: "dragonflyshipping.nl",
    locale: "nl",
    languages: ["nl", "en"],
    zone: "Europe/Amsterdam"
  },
  AU: {
    host: "dragonflyshipping.com.au",
    locale: "en-AU",
    languages: ["en"],
    zone: "Australia/Sydney"
  },
  CA: {
    host: "intelcom.ca",
    locale: "en-CA",
    languages: ["en", "fr"],
    zone: "America/Toronto"
  }
};
var configSchema = z2.object({
  /** The country whose Dragonfly site the parcels are tracked on. */
  country: z2.enum(["NL", "AU", "CA"]).default("NL").meta({ title: "Country" })
});
var PLAUSIBLE = carrierPattern2("dragonfly");
function stepStatus(step) {
  if (typeof step !== "number" || !Number.isInteger(step)) {
    return null;
  }
  return ruleStatus2(CARRIER_ID, `step:${String(step)}`);
}
async function lookUp(http, country, code) {
  const url = new URL(`https://${country.host}/cfworker/v3/tracking/${encodeURIComponent(code)}/`);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  expectStatus2(response, "Dragonfly tracking");
  const payload = readObject(response, "Dragonfly tracking");
  const data = asObject2(payload["data"]);
  if (payload["success"] === true) {
    const result = data["result"];
    if (!isObject2(result)) {
      throw new UnexpectedResponseError("Dragonfly reported success without a parcel.");
    }
    return result;
  }
  if (data["code"] === "not_found") {
    return null;
  }
  throw new UnexpectedResponseError("Dragonfly answered with an unknown error envelope.");
}
function label(status, languages) {
  for (const source of [asObject2(status["labels"]), status]) {
    const perLanguage = asObject2(source["shortLabel"]);
    for (const language of languages) {
      const found = text(perLanguage[language]);
      if (found !== null) {
        const address = asObject2(asObject2(status["package_location"])["address"]);
        return found.replace(/\[link [^\]]*\](.+?)\[\/link\]/gi, "$1").replace(/\{([^{}]+)\}/g, (whole, key) => text(address[key]) ?? whole);
      }
    }
  }
  return null;
}
function history(raw, country) {
  const events = [];
  for (const entry of objects2(raw["status_list"])) {
    const at = isoTime2(entry["timestamp"], {
      naive: { zone: country.zone },
      epoch: "auto",
      epochStrings: true
    });
    const rawStatus = label(entry, country.languages) ?? text(entry["step"]);
    if (at !== null && rawStatus !== null) {
      events.push({ at, rawStatus, status: stepStatus(entry["step"]), location: null });
    }
  }
  return newestFirst2(events);
}
function window(raw, zone) {
  const eta = asObject2(raw["public_eta"]);
  let from = isoTime2(eta["from"] ?? raw["eta"], {
    naive: { zone },
    epoch: "auto",
    epochStrings: true
  });
  let to = isoTime2(raw["live_buffered_eta"] ?? eta["to"] ?? raw["buffered_eta"], {
    naive: { zone },
    epoch: "auto",
    epochStrings: true
  });
  if (from !== null && to !== null) {
    if (epoch(to) === epoch(from)) {
      to = null;
    } else if (epoch(to) < epoch(from)) {
      [from, to] = [to, from];
    }
  }
  return { from, to };
}
function toSnapshot(raw, barcode, country, report) {
  const latest = asObject2(raw["last_status"]);
  const step = latest["step"];
  const mapped = stepStatus(step);
  const stepText = text(step);
  if (mapped === null && stepText !== null) {
    report(`step:${stepText}`);
  }
  const delivered = latest["isDelivered"] === true || mapped === "delivered";
  const status = delivered ? "delivered" : mapped;
  const planned = window(raw, country.zone);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: label(latest, country.languages) ?? stepText,
    delivered,
    deliveredAt: delivered ? isoTime2(latest["timestamp"], {
      naive: { zone: country.zone },
      epoch: "auto",
      epochStrings: true
    }) : null,
    expectedFrom: delivered ? null : planned.from,
    expectedTo: delivered ? null : planned.to,
    pickup: latest["task_type"] === "last_mile_pickup",
    url: rulesTrackingUrl2(CARRIER_ID, barcode, country.locale),
    sender: text(raw["client_code"]),
    history: history(raw, country),
    raw
  });
}
async function track(context, barcodes) {
  const country = COUNTRIES[context.config.country];
  const report = unknownReporter2(context, "status");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const raw = await lookUp(context.http, country, code);
    return raw === null ? null : toSnapshot(raw, tracked, country, report);
  });
}
var LIMIT = { intervalMs: 5e3, burst: 2 };
var dragonfly = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: {
      [COUNTRIES.NL.host]: LIMIT,
      [COUNTRIES.AU.host]: LIMIT,
      [COUNTRIES.CA.host]: LIMIT,
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// dragonfly.entry.ts
var values = Object.values(dragonfly_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/dragonfly/index.ts must export one provider");
}
var dragonfly_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  dragonfly_entry_default as default
};
