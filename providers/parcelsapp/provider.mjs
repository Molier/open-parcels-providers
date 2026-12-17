// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/parcelsapp/index.ts
var parcelsapp_exports = {};
__export(parcelsapp_exports, {
  parcelsApp: () => parcelsApp
});
import { z } from "zod";
import {
  defineCarrier,
  emptyAnswer,
  isObject,
  isoTime,
  newestFirst,
  objects,
  readJson,
  RecheckLog,
  sessionObject,
  snapshot,
  text,
  TransientError,
  unknownReporter
} from "open-parcels/provider";
var CARRIER_ID = "parcelsapp";
var API = "https://parcelsapp.com/api/v5/trackings";
var RECHECK_MS = 3 * 60 * 60 * 1e3;
var PER_RUN = 20;
var PENDING_MS = 25 * 60 * 1e3;
var PENDING_AGAIN_MS = 2 * 60 * 1e3;
var configSchema = z.object({
  country: z.string().regex(/^[A-Za-z]{2}$/u).optional().describe(
    "Destination country (two letters, such as DE) for numbers that need one; empty: Home's country."
  ).meta({ title: "Destination country" })
});
var secretSchema = z.object({
  apiKey: z.string().min(1).describe("Your API key from parcelsapp.com (Parcels API), sent as a bearer token.").meta({ title: "API key" })
});
var STATUSES = {
  transit: "in_transit",
  arrived: "in_transit",
  pickup: "at_pickup_point",
  delivered: "delivered",
  returned: "returning",
  cancelled: "problem",
  archive: null
};
function statusOf(raw, report) {
  if (raw === null) return null;
  const key = raw.toLowerCase();
  if (!Object.hasOwn(STATUSES, key)) {
    report(key);
    return null;
  }
  return STATUSES[key] ?? null;
}
function eventTime(event) {
  const local = text(event["date"]);
  if (local === null) return null;
  const offset = text(event["utcOffset"]);
  return isoTime(offset === null ? local : `${local}${offset}`, { naive: "utc" });
}
function asksForInput(state) {
  return Array.isArray(state["require_fields"]) && state["require_fields"].length > 0;
}
function history(shipment) {
  const events = [];
  for (const event of objects(shipment["states"])) {
    if (asksForInput(event)) continue;
    const at = eventTime(event);
    const rawStatus = text(event["status"]);
    if (at === null || rawStatus === null) continue;
    events.push({ at, rawStatus, status: null, location: text(event["location"]) });
  }
  return newestFirst(events);
}
function toSnapshot(shipment, code, report) {
  const events = history(shipment);
  if (events.length === 0 && objects(shipment["states"]).some(asksForInput)) {
    return emptyAnswer(CARRIER_ID, code);
  }
  const status = statusOf(text(shipment["status"]), report);
  if (events.length === 0 && status === null) return null;
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: events[0]?.rawStatus ?? null,
    deliveredAt: status === "delivered" ? events[0]?.at ?? null : null,
    history: events
  });
}
function readResults(payload, into) {
  if (!isObject(payload)) return true;
  for (const result of objects(payload["results"])) {
    const code = text(result["tracking_number"]);
    if (code !== null && text(result["state"]) === "completed" && isObject(result["shipment"])) {
      into.set(code, result["shipment"]);
    }
  }
  return payload["done"] === true;
}
async function call(context, url, body) {
  const response = await context.http.request(url, {
    method: body === void 0 ? "GET" : "POST",
    headers: {
      accept: "application/json",
      authorization: `Bearer ${context.secret.apiKey}`,
      ...body === void 0 ? {} : { "content-type": "application/json" }
    },
    ...body === void 0 ? {} : { body: JSON.stringify(body) },
    timeoutMs: 3e4
  });
  if (response.status === 401 || response.status === 403) {
    throw new TransientError(`The Parcels API refused the key (HTTP ${response.status}).`);
  }
  if (response.status === 402) {
    throw new TransientError(
      `The Parcels API is not taking requests now (HTTP ${response.status}).`
    );
  }
  if (response.status === 404) return { status: 404, payload: null };
  if (response.status !== 200 && response.status !== 201 && response.status !== 202) {
    throw new TransientError(`The Parcels API answered HTTP ${response.status}.`);
  }
  return { status: response.status, payload: readJson(response, "Parcels API") };
}
function snapshotsOf(codes, results, report) {
  const snapshots = [];
  for (const code of codes) {
    const shipment = results.get(code);
    const found = shipment === void 0 ? null : toSnapshot(shipment, code, report);
    if (found !== null) snapshots.push(found);
  }
  return snapshots;
}
function pendingOf(value) {
  if (!isObject(value)) return null;
  const id = text(value["id"]);
  const at = typeof value["at"] === "number" ? value["at"] : null;
  const codes = Array.isArray(value["codes"]) ? value["codes"] : [];
  if (id === null || at === null) return null;
  return { id, at, codes: codes.filter((code) => typeof code === "string") };
}
async function track(context, trackingNumbers) {
  const now = context.clock.now().getTime();
  const state = sessionObject(context.session);
  const log = RecheckLog.from(state["checked"]);
  const report = unknownReporter(context, "status");
  const snapshots = [];
  const answered = [];
  const pending = pendingOf(state["pending"]);
  if (pending !== null && now - pending.at < PENDING_MS) {
    const earlier = await call(context, new URL(`${API}/${encodeURIComponent(pending.id)}`));
    if (earlier.status !== 404) {
      const results = /* @__PURE__ */ new Map();
      readResults(earlier.payload, results);
      const wanted = pending.codes.filter((code) => trackingNumbers.includes(code));
      answered.push(...wanted);
      snapshots.push(...snapshotsOf(wanted, results, report));
    }
  }
  const asked = log.due(trackingNumbers, now, RECHECK_MS, context.forced).slice(0, PER_RUN);
  let next = null;
  if (asked.length > 0) {
    const country = context.config.country?.toUpperCase() ?? context.home?.country ?? null;
    const first = await call(context, new URL(API), {
      language: "en",
      shipments: asked.map((code) => ({
        tracking_number: code,
        ...country === null ? {} : { destination_country: country }
      }))
    });
    const results = /* @__PURE__ */ new Map();
    const done = readResults(first.payload, results);
    snapshots.push(...snapshotsOf(asked, results, report));
    const requestId = isObject(first.payload) ? text(first.payload["request_id"]) : null;
    if (!done && requestId !== null) {
      next = { id: requestId, at: now, codes: asked.filter((code) => !results.has(code)) };
    }
    log.record(asked, now, trackingNumbers);
  }
  await context.session.save({ ...state, checked: log.toJSON(), pending: next });
  return {
    snapshots,
    complete: false,
    asked: [.../* @__PURE__ */ new Set([...answered, ...asked])],
    // A request still processing is read on the next run: soon, not on the usual schedule.
    ...next === null ? {} : { askAgainInMs: PENDING_AGAIN_MS }
  };
}
var parcelsApp = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "api_key" },
  http: { limits: { "parcelsapp.com": { intervalMs: 2e3, burst: 2 } } },
  track
});

// parcelsapp.entry.ts
var values = Object.values(parcelsapp_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/parcelsapp/index.ts must export one provider");
}
var parcelsapp_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  parcelsapp_entry_default as default
};
