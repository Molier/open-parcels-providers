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
import { z } from "zod";
import {
  carrierPattern,
  CaptchaError,
  defineCarrier,
  snapshot,
  UnexpectedResponseError,
  asObject,
  isObject,
  objects,
  readObject,
  rulesStatus,
  text,
  isoTime,
  expectStatus,
  trackEach,
  unknownReporter,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "early_bird";
var HOST = "earlybird.se";
var ZONE = "Europe/Stockholm";
var REPORT_LENGTH = 80;
var PLAUSIBLE = carrierPattern("early_bird");
var clean = (value) => text(value)?.replace(/\s+/g, " ") ?? "";
function classify(sentence) {
  const hit = rulesStatus(CARRIER_ID, { text: sentence.toLowerCase(), fields: { use: "status" } });
  return hit === null ? { known: false, status: null } : { known: true, status: hit.status === "unknown" ? null : hit.status };
}
var mentionsLocker = (lowered) => rulesStatus(CARRIER_ID, { text: lowered, fields: { use: "locker" } }) !== null;
async function lookUp(http, code) {
  const response = await http.request(new URL(`https://${HOST}/api/tracking`), {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ trackingNumber: code, locale: "en" })
  });
  if (response.headers.get("x-vercel-mitigated") !== null) {
    throw new CaptchaError("Early Bird put a browser challenge in front of the tracking.");
  }
  const payload = readObject(response, "Early Bird tracking");
  const errorCode = payload["code"];
  if (response.status === 404 && errorCode === "tracking_not_found" || response.status === 400 && errorCode === "invalid_tracking_number") {
    return null;
  }
  expectStatus(response, "Early Bird tracking");
  if (payload["type"] !== "timeline" && payload["type"] !== "external_link") {
    throw new UnexpectedResponseError("Early Bird answered with an unknown reply type.");
  }
  return payload;
}
function timeline(raw) {
  const events = objects(raw["events"]);
  return events.length > 0 || !isObject(raw["status"]) ? events : [raw["status"]];
}
function history(events) {
  const result = [];
  for (const event of events) {
    const at = isoTime(event["occurredAt"], {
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
  const headline = text(asObject(raw["status"])["text"]) ?? text(events[0]?.["text"]);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: headline,
    deliveredAt: status === "delivered" ? isoTime(source?.["occurredAt"], {
      naive: { zone: ZONE },
      epoch: "auto",
      epochStrings: true
    }) : null,
    pickup: status === "at_pickup_point" || lowered.some(mentionsLocker),
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    history: history(events),
    raw
  });
}
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_text");
  return trackEach(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : toSnapshot(raw, tracked, report);
  });
}
var earlyBird = defineCarrier({
  id: CARRIER_ID,
  configSchema: z.looseObject({}),
  secretSchema: z.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// early_bird.entry.ts
var values = Object.values(early_bird_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/early_bird/index.ts must export one provider");
}
var early_bird_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  early_bird_entry_default as default
};
