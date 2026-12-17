// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/seventeen_track/index.ts
var seventeen_track_exports = {};
__export(seventeen_track_exports, {
  seventeenTrack: () => seventeenTrack
});
import { z } from "zod";
import {
  defineCarrier,
  emptyAnswer,
  isObject as isObject2,
  isoTime,
  newestFirst,
  objects as objects2,
  RecheckLog,
  sessionObject,
  snapshot,
  text as text2,
  trackBatches
} from "open-parcels/provider";

// providers/seventeen_track/api.ts
import {
  isObject,
  num,
  objects,
  readJson,
  SignInRejectedError,
  text,
  TransientError
} from "open-parcels/provider";
var HOST = "api.17track.net";
var API = `https://${HOST}/track/v2.2`;
var BATCH = 40;
function isQuotaRejection(rejection) {
  return rejection.code === -18019908 || /quota/iu.test(rejection.message);
}
function isAlreadyRegistered(rejection) {
  return rejection.code === -18019901;
}
function isNotRegistered(rejection) {
  return rejection.code === -18019902;
}
var KEY_REFUSED = /* @__PURE__ */ new Set([-18010002, -18010005]);
function failure(payload) {
  const errors = objects(isObject(payload["data"]) ? payload["data"]["errors"] : void 0);
  const codes = [payload["code"], ...errors.map((error) => error["code"])].map((code) => num(code));
  if (codes.some((code) => code !== null && KEY_REFUSED.has(code))) {
    throw new SignInRejectedError("17TRACK refused the API key. Enter it again.");
  }
  throw new TransientError(`17TRACK refused the request (code ${String(payload["code"])}).`);
}
async function call(context, path, body) {
  const response = await context.http.request(new URL(`${API}/${path}`), {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "17token": context.secret.apiKey
    },
    body: JSON.stringify(body)
  });
  if (response.status === 401 || response.status === 403) {
    throw new SignInRejectedError("17TRACK refused the API key. Enter it again.");
  }
  if (response.status !== 200) {
    throw new TransientError(`17TRACK answered HTTP ${response.status}.`);
  }
  const payload = readJson(response, "17TRACK");
  if (!isObject(payload)) throw new TransientError("17TRACK answered without a JSON object.");
  if (payload["code"] !== 0) failure(payload);
  return isObject(payload["data"]) ? payload["data"] : {};
}
function answerOf(data) {
  return {
    accepted: objects(data["accepted"]),
    rejected: objects(data["rejected"]).map((entry) => {
      const error = isObject(entry["error"]) ? entry["error"] : {};
      return {
        number: text(entry["number"]) ?? "",
        code: num(error["code"]),
        message: text(error["message"]) ?? ""
      };
    })
  };
}
function registrationsLeft(quota) {
  const remain = num(quota["quota_remain"]) ?? 0;
  const daily = num(quota["max_track_daily"]);
  const today = num(quota["today_used"]) ?? 0;
  return Math.max(0, Math.min(remain, daily === null ? remain : daily - today));
}

// providers/seventeen_track/index.ts
var CARRIER_ID = "17track";
var RECHECK_MS = 6 * 60 * 60 * 1e3;
var QUOTA_MS = 12 * 60 * 60 * 1e3;
var AFTER_REGISTERING_MS = 5 * 60 * 1e3;
var secretSchema = z.object({ apiKey: z.string().min(1).meta({ title: "API key" }) });
var STATUSES = {
  NotFound: null,
  InfoReceived: "registered",
  PickedUp: "in_transit",
  Departure: "in_transit",
  Arrival: "in_transit",
  InTransit: "in_transit",
  OutForDelivery: "out_for_delivery",
  AvailableForPickup: "at_pickup_point",
  Delivered: "delivered",
  DeliveryFailure: "problem",
  Exception: "problem",
  Expired: "problem",
  Returning: "returning",
  Returned: "returning"
};
function statusOf(raw, report) {
  if (raw === null) return null;
  if (!Object.hasOwn(STATUSES, raw)) {
    report(raw);
    return null;
  }
  return STATUSES[raw] ?? null;
}
function history(info, report) {
  const tracking = isObject2(info["tracking"]) ? info["tracking"] : {};
  const events = [];
  for (const provider of objects2(tracking["providers"])) {
    for (const event of objects2(provider["events"])) {
      const at = isoTime(event["time_utc"], { naive: "utc" }) ?? isoTime(event["time_iso"], { naive: "reject" });
      const rawStatus = text2(event["description"]);
      if (at === null || rawStatus === null) continue;
      events.push({
        at,
        rawStatus,
        status: statusOf(text2(event["stage"]), report),
        location: text2(event["location"])
      });
    }
  }
  return newestFirst(events);
}
function toSnapshot(entry, report) {
  const code = text2(entry["number"]);
  const info = isObject2(entry["track_info"]) ? entry["track_info"] : null;
  if (code === null || info === null) return null;
  const latest = isObject2(info["latest_status"]) ? info["latest_status"] : {};
  const main = text2(latest["status"]);
  const events = history(info, report);
  if (main === "NotFound" && events.length === 0) return null;
  const status = statusOf(main, report) ?? events[0]?.status ?? null;
  const metrics = isObject2(info["time_metrics"]) ? info["time_metrics"] : {};
  const estimate = isObject2(metrics["estimated_delivery_date"]) ? metrics["estimated_delivery_date"] : {};
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: events[0]?.rawStatus ?? main,
    deliveredAt: status === "delivered" ? events[0]?.at ?? null : null,
    expectedFrom: isoTime(estimate["from"], { naive: "reject" }),
    expectedTo: isoTime(estimate["to"], { naive: "reject" }),
    history: events
  });
}
var stateSchema = z.object({
  /** Numbers registered at 17TRACK (registering costs quota, so each is registered once). */
  registered: z.array(z.string()).default([]),
  /** Until when no number is registered: the quota was used up or nothing was left. */
  pausedUntil: z.number().nullable().default(null),
  /** Registrations still allowed, as of `quotaAt`. */
  quotaLeft: z.number().nullable().default(null),
  quotaAt: z.number().nullable().default(null)
});
var EVERY_CODE = /^/u;
var comparable = (code) => code.replace(/\s+/gu, "").toUpperCase();
function chunks(list) {
  const out = [];
  for (let start = 0; start < list.length; start += BATCH)
    out.push(list.slice(start, start + BATCH));
  return out;
}
async function allowance(context, state, now) {
  if (state.pausedUntil !== null && state.pausedUntil > now) return 0;
  if (state.quotaAt === null || now - state.quotaAt >= QUOTA_MS || state.quotaLeft === null) {
    state.quotaLeft = registrationsLeft(await call(context, "getquota", {}));
    state.quotaAt = now;
  }
  if (state.quotaLeft <= 0) state.pausedUntil = now + QUOTA_MS;
  return state.quotaLeft;
}
async function register(context, state, wanted, now) {
  const left = wanted.length === 0 ? 0 : await allowance(context, state, now);
  if (left < wanted.length && state.quotaAt === now) {
    context.logger.warn(
      { waiting: wanted.length - left, pausedUntil: state.pausedUntil },
      "17TRACK's registration quota is used up: numbers wait for it."
    );
  }
  const known = new Set(state.registered);
  const accepted = /* @__PURE__ */ new Set();
  const refused = /* @__PURE__ */ new Set();
  for (const batch of chunks(wanted.slice(0, left))) {
    const answer = answerOf(
      await call(
        context,
        "register",
        batch.map((number) => ({ number }))
      )
    );
    for (const entry of answer.accepted) {
      const number = text2(entry["number"]);
      if (number !== null) {
        known.add(number);
        accepted.add(number);
      }
    }
    for (const rejection of answer.rejected) {
      if (isAlreadyRegistered(rejection)) known.add(rejection.number);
      if (isQuotaRejection(rejection)) state.pausedUntil = now + QUOTA_MS;
      else if (!isAlreadyRegistered(rejection)) {
        refused.add(rejection.number);
        context.logger.info(
          { code: rejection.code, reason: rejection.message },
          "17TRACK refused to register a number."
        );
      }
    }
    state.quotaLeft = Math.max(0, (state.quotaLeft ?? 0) - answer.accepted.length);
    if (state.pausedUntil !== null && state.pausedUntil > now) break;
  }
  state.registered = [...known];
  return { accepted, refused };
}
async function track(context, trackingNumbers) {
  const now = context.clock.now().getTime();
  const stored = sessionObject(context.session);
  const parsed = stateSchema.safeParse(stored["account"] ?? {});
  const state = parsed.success ? parsed.data : stateSchema.parse({});
  const log = RecheckLog.from(stored["checked"]);
  const due = log.due(trackingNumbers, now, RECHECK_MS, context.forced);
  const { accepted: justRegistered, refused } = await register(
    context,
    state,
    due.filter((code) => !state.registered.includes(code)),
    now
  );
  const ready = due.filter((code) => state.registered.includes(code) && !justRegistered.has(code));
  const report = (key) => {
    context.reportUnknown("status", key);
  };
  const dropped = /* @__PURE__ */ new Set();
  const result = await trackBatches(ready, EVERY_CODE, BATCH, async (batch) => {
    const answer = answerOf(
      await call(
        context,
        "gettrackinfo",
        batch.map((number) => ({ number }))
      )
    );
    const found = /* @__PURE__ */ new Map();
    for (const entry of answer.accepted) {
      const snapshot2 = toSnapshot(entry, report);
      if (snapshot2 !== null) found.set(comparable(snapshot2.trackingNumber), snapshot2);
    }
    for (const rejection of answer.rejected) {
      if (isNotRegistered(rejection)) dropped.add(rejection.number);
    }
    return new Map(
      batch.map((code) => [
        code,
        found.get(comparable(code)) ?? null
      ])
    );
  });
  const asked = result.asked ?? ready;
  const snapshots = [
    ...[...refused].map((code) => emptyAnswer(CARRIER_ID, code)),
    ...result.snapshots
  ];
  const tracked = new Set(trackingNumbers);
  state.registered = state.registered.filter((code) => tracked.has(code) && !dropped.has(code));
  log.record([...asked, ...refused], now, trackingNumbers);
  await context.session.save({ ...stored, account: state, checked: log.toJSON() });
  return {
    snapshots,
    complete: false,
    asked: [...asked, ...refused],
    ...justRegistered.size === 0 ? {} : { askAgainInMs: AFTER_REGISTERING_MS }
  };
}
var seventeenTrack = defineCarrier({
  id: CARRIER_ID,
  configSchema: z.looseObject({}),
  secretSchema,
  signIn: { type: "api_key" },
  // 17TRACK allows 3 requests a second; a household needs far less.
  http: {
    limits: { [HOST]: { intervalMs: 2e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// 17track.entry.ts
var values = Object.values(seventeen_track_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/seventeen_track/index.ts must export one provider");
}
var track_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  track_entry_default as default
};
