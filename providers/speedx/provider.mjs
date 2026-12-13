// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/speedx/index.ts
var speedx_exports = {};
__export(speedx_exports, {
  speedx: () => speedx
});
import { randomUUID } from "node:crypto";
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
var isTimeZone2 = server.isTimeZone;
var readJson = server.readJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var zonedIso2 = server.zonedIso;

// providers/speedx/flight.ts
function valueEnd(text3, start) {
  let depth = 0;
  let inString = false;
  for (let index = start; index < text3.length; index += 1) {
    const char = text3[index];
    if (inString) {
      if (char === "\\") {
        index += 1;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === "[" || char === "{") {
      depth += 1;
    } else if (char === "]" || char === "}") {
      depth -= 1;
      if (depth === 0) {
        return index + 1;
      }
    }
  }
  return -1;
}
function eventsIn(text3) {
  const marker = '"events":';
  const at = text3.indexOf(marker);
  if (at < 0) {
    return null;
  }
  const start = text3.indexOf("[", at + marker.length);
  if (start < 0 || text3.slice(at + marker.length, start).trim() !== "") {
    return null;
  }
  const end = valueEnd(text3, start);
  if (end < 0) {
    return null;
  }
  try {
    const value = JSON.parse(text3.slice(start, end));
    return Array.isArray(value) && value.every((item) => typeof item === "object" && item !== null && !Array.isArray(item)) ? value : null;
  } catch {
    return null;
  }
}
function chunkStrings(script) {
  const body = script.split("</script>", 1)[0] ?? "";
  const close = body.lastIndexOf(")");
  try {
    const pushed = JSON.parse(body.slice(0, close < 0 ? void 0 : close).trim());
    return Array.isArray(pushed) ? pushed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}
function flightEvents(html) {
  const scripts = html.split("self.__next_f.push(").slice(1);
  if (scripts.length === 0) {
    return void 0;
  }
  for (const script of scripts) {
    for (const text3 of chunkStrings(script)) {
      const events = eventsIn(text3);
      if (events !== null) {
        return events;
      }
    }
  }
  return null;
}

// providers/speedx/parse.ts
var CARRIER_ID = "speedx";
function eventKey(event) {
  return text(event["category"]) ?? text(event["eventCode"]);
}
function mapEvent(event) {
  const key = eventKey(event);
  if (key === null) {
    return null;
  }
  const description = (text(event["eventDescription"]) ?? "").toLowerCase();
  if (key === "LAST_MILE_ENROUTE" && description.includes("out for delivery")) {
    return "out_for_delivery";
  }
  return ruleStatus2(CARRIER_ID, key);
}
var WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/;
function eventTime(event) {
  const local = text(event["localTs"]);
  if (local === null) {
    return null;
  }
  const wall = WALL.exec(local);
  if (wall === null) {
    const parsed = new Date(local);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const zone = text(event["timeZone"]);
  if (zone === null || !isTimeZone2(zone)) {
    return null;
  }
  const [, y, mo, d, h, mi, s] = wall;
  return zonedIso2(
    {
      year: Number(y),
      month: Number(mo),
      day: Number(d),
      hour: Number(h),
      minute: Number(mi),
      second: Number(s ?? 0)
    },
    zone
  );
}
function eventsSnapshot(events, barcode, report) {
  const seen = /* @__PURE__ */ new Set();
  const history = [];
  for (const event of events) {
    const identity = JSON.stringify([
      event["eventCode"],
      event["localTs"],
      event["category"],
      event["eventDescription"]
    ]);
    const at = eventTime(event);
    const rawStatus = text(event["eventCode"]) ?? eventKey(event);
    if (seen.has(identity) || at === null || rawStatus === null) {
      continue;
    }
    seen.add(identity);
    history.push({ at, status: mapEvent(event), rawStatus, location: null });
  }
  history.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const newest = events[0] ?? {};
  const key = eventKey(newest);
  const status = mapEvent(newest);
  if (key !== null && status === null) {
    report(key);
  }
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(newest["eventCode"]) ?? key,
    deliveredAt: status === "delivered" ? eventTime(newest) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history,
    raw: { eventCode: newest["eventCode"], category: newest["category"] }
  });
}

// providers/speedx/index.ts
var HOST = "tracking.speedx.io";
var CODE_PATTERN = carrierPattern2("speedx");
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
async function pageEvents(http, code) {
  const response = await http.request(new URL(`https://${HOST}/${encodeURIComponent(code)}`), {
    headers: { accept: "text/html" }
  });
  if (response.status !== 200) {
    throw new TransientError(`SpeedX page answered HTTP ${response.status}.`);
  }
  return flightEvents(response.body);
}
async function currentScan(http, code) {
  const response = await http.request(new URL(`https://${HOST}/api/tracks`), {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ trackingNumbers: [code], visitorId: randomUUID() })
  });
  if (response.status !== 200) {
    throw new TransientError(`SpeedX answered HTTP ${response.status}.`);
  }
  const payload = readJson(response, "SpeedX");
  if (!Array.isArray(payload)) {
    throw new UnexpectedResponseError("SpeedX answered without a list.");
  }
  const first = payload[0];
  return payload.length === 1 && typeof first === "object" && first !== null ? first : null;
}
async function lookUp(http, code) {
  const events = await pageEvents(http, code);
  if (events !== null && events !== void 0 && events.length > 0) {
    return events;
  }
  const current = await currentScan(http, code);
  if (current !== null) {
    return [current];
  }
  if (events === void 0) {
    throw new UnexpectedResponseError("SpeedX page no longer carries its tracking data.");
  }
  return null;
}
function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackEach2(barcodes, CODE_PATTERN, async (barcode) => {
    const events = await lookUp(context.http, barcode);
    return events === null ? null : eventsSnapshot(events, barcode, report);
  });
}
var speedx = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [HOST]: { intervalMs: 8e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// speedx.entry.ts
var values = Object.values(speedx_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/speedx/index.ts must export one provider");
}
var speedx_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  speedx_entry_default as default
};
