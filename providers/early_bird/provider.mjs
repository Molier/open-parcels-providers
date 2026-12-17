// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/early_bird/index.ts
var early_bird_exports = {};
__export(early_bird_exports, {
  earlyBird: () => earlyBird
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var CaptchaError2 = server.CaptchaError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var objects2 = server.objects;
var readObject = server.readObject;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/early_bird/index.ts
var CARRIER_ID = "early_bird";
var HOST = "earlybird.se";
var ZONE = "Europe/Stockholm";
var REPORT_LENGTH = 80;
var PLAUSIBLE = carrierPattern2("early_bird");
var clean = (value) => text(value)?.replace(/\s+/g, " ") ?? "";
function classify(sentence) {
  const hit = rulesStatus2(CARRIER_ID, { text: sentence.toLowerCase(), fields: { use: "status" } });
  return hit === null ? { known: false, status: null } : { known: true, status: hit.status === "unknown" ? null : hit.status };
}
var mentionsLocker = (lowered) => rulesStatus2(CARRIER_ID, { text: lowered, fields: { use: "locker" } }) !== null;
async function lookUp(http, code) {
  const response = await http.request(new URL(`https://${HOST}/api/tracking`), {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ trackingNumber: code, locale: "en" })
  });
  if (response.headers.get("x-vercel-mitigated") !== null) {
    throw new CaptchaError2("Early Bird put a browser challenge in front of the tracking.");
  }
  const payload = readObject(response, "Early Bird tracking");
  const errorCode = payload["code"];
  if (response.status === 404 && errorCode === "tracking_not_found" || response.status === 400 && errorCode === "invalid_tracking_number") {
    return null;
  }
  expectStatus2(response, "Early Bird tracking");
  if (payload["type"] !== "timeline" && payload["type"] !== "external_link") {
    throw new UnexpectedResponseError("Early Bird answered with an unknown reply type.");
  }
  return payload;
}
function timeline(raw) {
  const events = objects2(raw["events"]);
  return events.length > 0 || !isObject2(raw["status"]) ? events : [raw["status"]];
}
function history(events) {
  const result = [];
  for (const event of events) {
    const at = isoTime2(event["occurredAt"], {
      naive: { zone: ZONE },
      epoch: "auto",
      epochStrings: true
    });
    const rawStatus = clean(event["text"]);
    if (at !== null && rawStatus !== "") {
      result.push({ at, rawStatus, status: classify(rawStatus).status, location: null });
    }
  }
  return result;
}
function toSnapshot(raw, barcode, report) {
  const events = timeline(raw);
  let status = null;
  let source = null;
  if (raw["type"] === "external_link") {
    status = "in_transit";
  } else {
    for (const event of events) {
      const sentence = clean(event["text"]);
      const { known, status: mapped } = classify(sentence);
      if (!known && sentence !== "") {
        report(sentence.slice(0, REPORT_LENGTH));
      }
      if (mapped !== null) {
        status = mapped;
        source = event;
        break;
      }
    }
  }
  const lowered = events.map((event) => clean(event["text"]).toLowerCase());
  const headline = text(asObject2(raw["status"])["text"]) ?? text(events[0]?.["text"]);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: headline,
    deliveredAt: status === "delivered" ? isoTime2(source?.["occurredAt"], {
      naive: { zone: ZONE },
      epoch: "auto",
      epochStrings: true
    }) : null,
    pickup: status === "at_pickup_point" || lowered.some(mentionsLocker),
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history: history(events),
    raw
  });
}
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_text");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, tracked, report);
  });
}
var earlyBird = defineCarrier2({
  id: CARRIER_ID,
  configSchema: z2.looseObject({}),
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// early_bird.entry.ts
var values = Object.values(early_bird_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/early_bird/index.ts must export one provider");
}
var early_bird_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  early_bird_entry_default as default
};
