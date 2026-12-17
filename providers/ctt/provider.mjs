// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/ctt/index.ts
var ctt_exports = {};
__export(ctt_exports, {
  ctt: () => ctt
});
import { z } from "zod";
import {
  carrierPattern,
  asArray as asArray2,
  asObject as asObject3,
  carrierKey,
  defineCarrier,
  isObject as isObject3,
  isoTime as isoTime2,
  newestFirst as newestFirst2,
  ruleStatus as ruleStatus2,
  snapshot as snapshot2,
  text as text3,
  trackEach,
  unknownReporter,
  rulesTrackingUrl as rulesTrackingUrl2
} from "open-parcels/provider";

// providers/ctt/express.ts
import {
  asArray,
  asObject,
  expectStatus,
  isObject,
  isoTime as kitIsoTime,
  newestFirst,
  parseLocal,
  readJson,
  ruleStatus,
  snapshot,
  text,
  UnexpectedResponseError,
  rulesTrackingUrl
} from "open-parcels/provider";
var isoTime = (value) => kitIsoTime(value, { naive: "utc", epoch: "ms", keepFraction: true });
var EXPRESS_HOST = "wct.cttexpress.com";
var expressStatus = (code, report) => code === null ? null : ruleStatus("ctt", `express:${code}`, report);
function isExpressCode(code) {
  return /^\d+$/.test(code);
}
async function lookUpExpress(http, code) {
  const url = new URL(`https://${EXPRESS_HOST}/p_track_redis_v2.php`);
  url.searchParams.set("sc", code);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  expectStatus(response, "CTT Express");
  if (response.body.trim() === "") {
    return null;
  }
  const body = readJson(response, "CTT Express");
  const history = asObject(asObject(body)["data"])["shipping_history"];
  if (!isObject(body) || body["error"] !== null && body["error"] !== void 0) {
    throw new UnexpectedResponseError("CTT Express reported an error.");
  }
  if (!isObject(history) || !Array.isArray(history["events"])) {
    throw new UnexpectedResponseError("CTT Express answered without events.");
  }
  return history;
}
function expressSnapshot(raw, code, report) {
  const events = asArray(raw["events"]).filter(isObject).map((event) => ({ event, at: isoTime(event["event_date"]) })).sort((a, b) => Date.parse(a.at ?? "") - Date.parse(b.at ?? ""));
  const statusEvents = events.filter(({ event }) => event["type"] === "STATUS");
  const newest = statusEvents.at(-1);
  const newestCode = newest === void 0 ? null : text(newest.event["code"]);
  const status = expressStatus(newestCode, () => {
    report(newestCode ?? "");
  });
  const delivered = status === "delivered";
  const revised = events.filter(({ event }) => event["code"] === "71_INAT").map(({ event }) => text(asObject(event["detail"])["delivery_date"])).findLast((day) => day !== null);
  const planned = delivered || status === "returning" || revised === void 0 ? null : parseLocal(revised, "Europe/Madrid");
  const history = statusEvents.flatMap(({ event, at }) => {
    const rawStatus = text(event["description"]) ?? text(event["code"]);
    return at === null || rawStatus === null ? [] : [
      {
        at,
        rawStatus,
        status: expressStatus(text(event["code"])),
        location: null
      }
    ];
  });
  return snapshot({
    carrier: "ctt",
    trackingNumber: code,
    status,
    rawStatus: newest === void 0 ? null : text(newest.event["description"]),
    delivered,
    deliveredAt: delivered ? newest?.at ?? null : null,
    expectedFrom: planned,
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" && newest !== void 0 ? text(asObject(newest.event["detail"])["delivery_location"]) : null,
    url: rulesTrackingUrl("ctt", code, "es"),
    history: newestFirst(history),
    raw
  });
}

// providers/ctt/portal.ts
import {
  asObject as asObject2,
  expectStatus as expectStatus2,
  isObject as isObject2,
  readJson as readJson2,
  text as text2,
  TransientError,
  UnexpectedResponseError as UnexpectedResponseError2
} from "open-parcels/provider";
var PORTAL_HOST = "appserver.ctt.pt";
var BASE = `https://${PORTAL_HOST}/CustomerArea`;
var SCREEN = `${BASE}/screenservices/CustomerArea/CustomerArea/PublicArea_Detail`;
var SCRIPT_PATH = "/CustomerArea/scripts/CustomerArea.CustomerArea.PublicArea_Detail.mvc.js";
var TRACK_ACTION = "DataActionGetObjectEventsByInputObjectCode";
var MAINTENANCE_ACTION = "DataActionCheckIPLocked";
var SCRIPT_MAX_BYTES = 6 * 1024 * 1024;
var state = {
  moduleVersion: null,
  apiVersions: /* @__PURE__ */ new Map(),
  cookie: null,
  csrf: null
};
function ok(response, what) {
  expectStatus2(response, `CTT ${what}`, 200);
}
async function moduleVersion(http) {
  if (state.moduleVersion === null) {
    const response = await http.request(new URL(`${BASE}/moduleservices/moduleversioninfo`));
    ok(response, "version info");
    const token = text2(asObject2(readJson2(response, "CTT version info"))["versionToken"]);
    if (token === null) {
      throw new UnexpectedResponseError2("CTT version info has no token.");
    }
    state.moduleVersion = token;
  }
  return state.moduleVersion;
}
async function screenScript(http, version) {
  const manifest = await http.request(new URL(`${BASE}/moduleservices/moduleinfo?${version}`));
  ok(manifest, "manifest");
  const urlVersions = asObject2(
    asObject2(asObject2(readJson2(manifest, "CTT manifest"))["manifest"])["urlVersions"]
  );
  const token = text2(urlVersions[SCRIPT_PATH]);
  if (token === null) {
    throw new UnexpectedResponseError2("CTT manifest does not list the tracking screen.");
  }
  const script = await http.request(new URL(`https://${PORTAL_HOST}${SCRIPT_PATH}?${token}`), {
    maxBytes: SCRIPT_MAX_BYTES
  });
  ok(script, "screen script");
  return script.body;
}
async function apiVersion(http, action) {
  const cached = state.apiVersions.get(action);
  if (cached !== void 0) {
    return cached;
  }
  const script = await screenScript(http, await moduleVersion(http));
  for (const match of script.matchAll(
    /callDataAction\(\s*"([^"]+)"\s*,\s*"[^"]*"\s*,\s*"([^"]+)"/g
  )) {
    const [, name = "", version2 = ""] = match;
    if (!state.apiVersions.has(name)) state.apiVersions.set(name, version2);
  }
  const version = state.apiVersions.get(action);
  if (version === void 0) {
    throw new UnexpectedResponseError2(`CTT screen script has no version for ${action}.`);
  }
  return version;
}
function adoptSession(response) {
  for (const header of response.headers.getSetCookie()) {
    const match = /^nr2Users=([^;]*)/.exec(header);
    if (match?.[1] === void 0) {
      continue;
    }
    const fields = decodeURIComponent(match[1]).split(";").map((segment) => segment.split("="));
    const csrf = fields.find(([key]) => key === "crf")?.[1];
    if (csrf === void 0 || csrf === "") {
      return false;
    }
    state.cookie = match[1];
    state.csrf = csrf;
    return true;
  }
  return false;
}
async function callAction(http, action, variables, retries = { session: true, version: true }) {
  const body = {
    versionInfo: {
      moduleVersion: await moduleVersion(http),
      apiVersion: await apiVersion(http, action)
    },
    viewName: "CustomerArea.PublicArea_Detail",
    screenData: { variables }
  };
  const response = await http.request(new URL(`${SCREEN}/${action}`), {
    method: "POST",
    headers: {
      "content-type": "application/json; charset=UTF-8",
      accept: "application/json",
      ...state.cookie === null || state.csrf === null ? {} : { cookie: `nr2Users=${state.cookie}`, "x-csrftoken": state.csrf }
    },
    body: JSON.stringify(body)
  });
  if (response.status === 403) {
    if (retries.session && adoptSession(response)) {
      return callAction(http, action, variables, { ...retries, session: false });
    }
    throw new TransientError("CTT refused the anonymous session.");
  }
  ok(response, "tracking");
  const payload = readJson2(response, "CTT tracking");
  if (!isObject2(payload)) {
    throw new UnexpectedResponseError2("CTT tracking did not answer with an object.");
  }
  const versionInfo = asObject2(payload["versionInfo"]);
  if (versionInfo["hasModuleVersionChanged"] === true || versionInfo["hasApiVersionChanged"] === true) {
    if (!retries.version) {
      throw new UnexpectedResponseError2("CTT still reports stale versions after a refresh.");
    }
    state.moduleVersion = null;
    state.apiVersions.clear();
    return callAction(http, action, variables, { ...retries, version: false });
  }
  return payload;
}
async function lookUpPortal(http, code) {
  const payload = await callAction(http, TRACK_ACTION, {
    ObjectCodeInput: code,
    SearchInput: code,
    IsFromPublicArea: true,
    IPClient: ""
  });
  const record = asObject2(payload["data"])["ObjectEventsFromQuery"];
  if (isObject2(record) && record["Found"] === true) {
    return record;
  }
  const check = await callAction(http, MAINTENANCE_ACTION, {});
  if (asObject2(check["data"])["IsMaintenance"] === true) {
    throw new TransientError("CTT tracking is in maintenance.");
  }
  return null;
}

// providers/ctt/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // S10 (PT)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>PT)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/ctt/index.ts
var CARRIER_ID = "ctt";
var PLAUSIBLE = carrierPattern("ctt");
var stateStatus = (id, report) => id === null ? null : ruleStatus2(CARRIER_ID, `state:${id}`, report);
function cttTime(value) {
  const raw = text3(value);
  return raw === null || raw.startsWith("1900-01-01") ? null : isoTime2(raw, { naive: "utc", keepFraction: true });
}
function portalSnapshot(raw, code, report) {
  const events = asArray2(asObject3(raw["Events"])["List"]).filter(isObject3);
  const newest = events[0];
  const newestId = newest === void 0 ? null : text3(newest["StateId"]);
  const status = stateStatus(newestId, () => {
    report(newestId ?? "");
  });
  const firstWith = (wanted) => events.find((event) => stateStatus(text3(event["StateId"])) === wanted);
  const history = events.flatMap((event) => {
    const at = cttTime(event["DateTime"]);
    const rawStatus = text3(event["Event"]) ?? text3(event["State"]);
    return at === null || rawStatus === null ? [] : [
      {
        at,
        rawStatus,
        status: stateStatus(text3(event["StateId"])),
        location: text3(event["Local"])
      }
    ];
  });
  const barcode = text3(raw["ObjectCode"]) ?? code;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: newest === void 0 ? null : text3(newest["State"]),
    delivered: status === "delivered",
    deliveredAt: status === "delivered" ? cttTime(firstWith("delivered")?.["DateTime"]) : null,
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" ? text3(firstWith("at_pickup_point")?.["Local"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    sender: text3(raw["Sender"]),
    receiver: text3(raw["Recipient"]),
    history: newestFirst2(history),
    raw
  });
}
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code", { once: false });
  return trackEach(barcodes, PLAUSIBLE, async (barcode) => {
    const code = barcode.toUpperCase();
    if (isExpressCode(code)) {
      const raw2 = await lookUpExpress(context.http, code);
      return raw2 === null ? null : expressSnapshot(raw2, barcode, (c) => {
        report(`express:${c}`);
      });
    }
    const raw = await lookUpPortal(context.http, code);
    return raw === null ? null : portalSnapshot(raw, barcode, report);
  });
}
var ctt = defineCarrier({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [PORTAL_HOST]: { intervalMs: 5e3, burst: 3 },
      [EXPRESS_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    },
    userAgent: {
      value: carrierKey(CARRIER_ID, "browser_user_agent"),
      reason: "The CTT tracking hosts sit behind a firewall that rejects non-browser clients (error 1010)."
    }
  },
  track
});

// ctt.entry.ts
var values = Object.values(ctt_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/ctt/index.ts must export one provider");
}
var ctt_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  ctt_entry_default as default
};
