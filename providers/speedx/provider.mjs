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
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  TransientError,
  UnexpectedResponseError,
  readJson,
  trackEach
} from "open-parcels/provider";

// providers/speedx/flight.ts
function valueEnd(text2, start) {
  let depth = 0;
  let inString = false;
  for (let index = start; index < text2.length; index += 1) {
    const char = text2[index];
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
function eventsIn(text2) {
  const marker = '"events":';
  const at = text2.indexOf(marker);
  if (at < 0) {
    return null;
  }
  const start = text2.indexOf("[", at + marker.length);
  if (start < 0 || text2.slice(at + marker.length, start).trim() !== "") {
    return null;
  }
  const end = valueEnd(text2, start);
  if (end < 0) {
    return null;
  }
  try {
    const value = JSON.parse(text2.slice(start, end));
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
    for (const text2 of chunkStrings(script)) {
      const events = eventsIn(text2);
      if (events !== null) {
        return events;
      }
    }
  }
  return null;
}

// providers/speedx/parse.ts
import {
  ruleStatus,
  isTimeZone,
  isoTime,
  snapshot,
  text,
  rulesTrackingUrl
} from "open-parcels/provider";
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
  return ruleStatus(CARRIER_ID, key);
}
function eventTime(event) {
  const zone = text(event["timeZone"]);
  return isoTime(event["localTs"], {
    naive: zone !== null && isTimeZone(zone) ? { zone } : "reject"
  });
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
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    history,
    raw: { eventCode: newest["eventCode"], category: newest["category"] }
  });
}

// providers/speedx/index.ts
var HOST = "tracking.speedx.io";
var CODE_PATTERN = carrierPattern("speedx");
var configSchema = z.looseObject({});
var secretSchema = z.null();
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
  return trackEach(barcodes, CODE_PATTERN, async (barcode) => {
    const events = await lookUp(context.http, barcode);
    return events === null ? null : eventsSnapshot(events, barcode, report);
  });
}
var speedx = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/speedx/index.ts must export one provider");
}
var speedx_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  speedx_entry_default as default
};
