// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/ups/index.ts
var ups_exports = {};
__export(ups_exports, {
  ups: () => ups
});
import { z as z4 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:kit/merge.ts
function freshness(parcel) {
  return Math.max(epoch(parcel.deliveredAt), ...parcel.history.map((event) => epoch(event.at)));
}
function mergeSnapshots(answers, fill) {
  let primary;
  for (const { parcel } of answers) {
    if (primary === void 0 || freshness(parcel) > freshness(primary)) {
      primary = parcel;
    }
  }
  if (primary === void 0) {
    return null;
  }
  const base = primary;
  const parcels = answers.map((answer) => answer.parcel);
  const seen = /* @__PURE__ */ new Set();
  const history2 = [];
  for (const event of parcels.flatMap((parcel) => parcel.history)) {
    const key = `${event.at}\0${event.rawStatus}`;
    if (!seen.has(key)) {
      seen.add(key);
      history2.push(event);
    }
  }
  history2.sort((a, b) => epoch(a.at) - epoch(b.at));
  const filled = {};
  for (const key of fill) {
    const window = key === "expectedFrom" || key === "expectedTo";
    filled[key] = window && base.delivered ? null : base[key] ?? parcels.find((parcel) => parcel[key] !== null)?.[key] ?? null;
  }
  return {
    ...base,
    ...filled,
    history: history2,
    raw: Object.fromEntries(answers.map((answer) => [answer.backend, answer.parcel.raw]))
  };
}

// open-parcels-kit:kit/oauth.ts
import { createHash } from "node:crypto";
async function oauthToken(http, url, request) {
  const response = await http.request(url, {
    method: "POST",
    headers: {
      accept: "application/json",
      ...request.json === true ? { "content-type": "application/json" } : {},
      ...request.headers
    },
    body: request.json === true ? JSON.stringify(request.grant) : new URLSearchParams(request.grant)
  });
  if (request.refused?.includes(response.status) === true || isOAuthRefusal(response)) {
    throw new SignInRejectedError(
      request.refusedMessage ?? `${request.carrier} refused the sign-in.`
    );
  }
  if (response.status !== 200) {
    throw new TransientError(`${request.carrier} answered HTTP ${response.status}.`);
  }
  const body = readObject(response, request.carrier);
  const accessToken = text(body["access_token"]);
  if (accessToken === null) {
    throw new UnexpectedResponseError(`${request.carrier} answered without an access token.`);
  }
  const expiresIn = num(body["expires_in"]);
  return {
    accessToken,
    refreshToken: text(body["refresh_token"]),
    expiresInMs: expiresIn === null ? null : expiresIn * 1e3,
    body
  };
}
function bindingOf(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

// open-parcels-kit:kit/units.ts
var KG_PER = {
  g: 1e-3,
  kg: 1,
  lb: 0.45359237,
  oz: 0.028349523125
};
function weightKg(value, unit, options = {}) {
  if (value === null || value === void 0 || !Number.isFinite(value)) {
    return null;
  }
  if (options.positive !== false && value <= 0) {
    return null;
  }
  const kg = unit === "g" ? value / 1e3 : unit === "kg" ? value : value * KG_PER[unit];
  if (options.digits === void 0) {
    return kg;
  }
  const scale = 10 ** options.digits;
  return Math.round(kg * scale) / scale;
}

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var RateLimitedError2 = server.RateLimitedError;
var RequestTimeoutError2 = server.RequestTimeoutError;
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var asTracked2 = server.asTracked;
var carrierKey2 = server.carrierKey;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var epoch = server.epoch;
var isOAuthRefusal = server.isOAuthRefusal;
var isObject2 = server.isObject;
var num = server.num;
var objects2 = server.objects;
var parseJsonBody2 = server.parseJsonBody;
var readJson2 = server.readJson;
var readObject = server.readObject;
var restoreJar2 = server.restoreJar;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var serializeJar2 = server.serializeJar;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/ups/email-rules.ts
var UPS_EMAIL_RULES = [
  {
    id: "parcel-ups",
    name: "UPS tracking notifications",
    kind: "parcel",
    senders: {
      addresses: ["mcinfo@ups.com", "pkginfo@ups.com", "auto-notify@ups.com"]
    },
    carrier: "ups",
    extract: {
      tracking_number: [
        {
          pattern: "\\b(?<tracking_number>1Z[0-9A-Z]{16})\\b"
        }
      ],
      arrival: [
        {
          pattern: "(?<arrival>(?:scheduled delivery|estimated delivery|delivery)[^\\n]{0,80})",
          in: ["text"]
        }
      ]
    },
    status_keywords: [
      {
        status: "delivered",
        patterns: ["package was delivered|packages were delivered"],
        in: ["subject"]
      },
      {
        status: "problem",
        patterns: ["new scheduled delivery date|exception|delivery attempt"],
        in: ["subject"]
      },
      {
        status: "out_for_delivery",
        patterns: [
          "scheduled for delivery today|follow your delivery on a live map|driver is arriving soon"
        ],
        in: ["subject"]
      }
    ],
    default_status: "in_transit",
    require: ["tracking_number"],
    tests: [
      {
        fixture: "ups-delivered.eml",
        expect: [
          {
            ruleId: "parcel-ups",
            carrier: "ups",
            trackingNumbers: ["1ZA1B2C30312345673"],
            status: "delivered"
          }
        ]
      },
      {
        fixture: "ups-new-date.eml",
        time_zone: "America/New_York",
        expect: [
          {
            ruleId: "parcel-ups",
            trackingNumbers: ["1ZA1B2C30312345673"],
            status: "problem",
            arrival: {
              from: "2026-11-20T00:00:00-05:00",
              to: "2026-11-21T00:00:00-05:00",
              allDay: true
            }
          }
        ]
      }
    ]
  }
];

// providers/ups/keys.ts
var PUBLIC_HOST = "webapis.ups.com";
var OFFICIAL_HOST = "onlinetools.ups.com";
var PUBLIC_TRACK_PATH = "/track/api/Track/GetStatus";
var COOKIE_XSRF = "X-XSRF-TOKEN-ST";
var HEADER_XSRF = "X-XSRF-TOKEN";
var NOT_FOUND_ERROR_CODE = "504";
var DEFAULT_LOCALE = "en_US";
var LOCALES = ["en_US", "en_NL"];
function publicTrackingUrl(code, locale) {
  return rulesTrackingUrl2("ups", code, locale.replace("_", "-"));
}
var BROWSER_USER_AGENT = carrierKey2("ups", "browser_user_agent");
var BROWSER_HEADERS_REASON = "UPS's public tracking sits behind a bot guard that never answers (the request hangs until it times out) unless the request carries a Chrome User-Agent with matching client-hint headers.";
var HONEST_USER_AGENT = "open-parcels/2 (+https://github.com/open-parcels/open-parcels)";
var GUARD_HEADERS = {
  "accept-encoding": "gzip, deflate, br",
  "sec-ch-ua": carrierKey2("ups", "browser_client_hint"),
  "sec-ch-ua-mobile": "?0",
  "sec-ch-ua-platform": '"macOS"',
  "user-agent": BROWSER_USER_AGENT
};
var NAVIGATION_HEADERS = {
  ...GUARD_HEADERS,
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "sec-fetch-dest": "document",
  "sec-fetch-mode": "navigate",
  "sec-fetch-site": "none"
};
var FETCH_HEADERS = {
  ...GUARD_HEADERS,
  accept: "application/json, text/plain, */*",
  "content-type": "application/json",
  "sec-fetch-dest": "empty",
  "sec-fetch-mode": "cors",
  "sec-fetch-site": "same-site",
  origin: "https://www.ups.com",
  referer: "https://www.ups.com/"
};
function acceptLanguage(locale) {
  const [language = "en", country] = locale.split("_");
  return country === void 0 ? `${language},${language};q=0.9` : `${language}-${country},${language};q=0.9`;
}
var PUBLIC_TIMEOUT_MS = 2e4;
var BUDGET_CAPACITY = 3;
var BUDGET_REFILL_MS = 45e5;
var MIN_CYCLE_GAP_MS = 3e5;
var BACKOFF_BASE_MS = 36e5;
var BACKOFF_CAP_MS = 216e5;
var TRACKED_CODE_SOFT_LIMIT = 10;
var MIN_OVERDUE_INTERVALS = 3;
var TOKEN_MARGIN_MS = 6e4;

// providers/ups/budget.ts
function fullBudget(rules, now) {
  return { tokens: rules.capacity, updatedAt: now };
}
function accrue(budget, rules, now) {
  const elapsed = now - budget.updatedAt;
  if (elapsed < 0) {
    return { tokens: budget.tokens, updatedAt: now };
  }
  if (elapsed < rules.refillMs) {
    return budget;
  }
  const earned = Math.floor(elapsed / rules.refillMs);
  const tokens = Math.min(rules.capacity, budget.tokens + earned);
  const updatedAt = tokens >= rules.capacity ? now : budget.updatedAt + earned * rules.refillMs;
  return { tokens, updatedAt };
}
function spend(budget, rules, now) {
  const current = accrue(budget, rules, now);
  if (current.tokens < 1) {
    return null;
  }
  return { tokens: current.tokens - 1, updatedAt: Math.max(current.updatedAt, now) };
}
function charge(budget, rules, now) {
  return spend(budget, rules, now) ?? { tokens: 0, updatedAt: now };
}
function exhaust(now) {
  return { tokens: 0, updatedAt: now };
}
function msUntilToken(budget, rules, now) {
  const current = accrue(budget, rules, now);
  return current.tokens >= 1 ? 0 : Math.max(0, current.updatedAt + rules.refillMs - now);
}
function restoreBudget(stored, rules, now) {
  if (stored === null || typeof stored !== "object") {
    return fullBudget(rules, now);
  }
  const { tokens, updatedAt } = stored;
  if (typeof tokens !== "number" || typeof updatedAt !== "number" || updatedAt <= 0 || tokens < 0) {
    return fullBudget(rules, now);
  }
  return { tokens: Math.min(rules.capacity, tokens), updatedAt };
}

// providers/ups/status.ts
function upsStatus(vocabulary, key) {
  const mapped = rulesStatus2("ups", { code: `${vocabulary}:${key}` });
  if (mapped === null) {
    return { status: null, unknown: true };
  }
  return { status: mapped.status === "unknown" ? null : mapped.status, unknown: false };
}

// providers/ups/public-normalize.ts
function mapAndReport(deps, vocabulary, key) {
  if (key === null) {
    return null;
  }
  const { status, unknown } = upsStatus(vocabulary, key);
  if (unknown) {
    deps.reportUnknown(`${vocabulary}_code`, key);
  }
  return status;
}
function currentMilestone(raw) {
  const current = text(asObject2(raw["currentMilestone"])["nameKey"]);
  if (current !== null) {
    return current;
  }
  const flagged = objects2(raw["milestones"]).find((m) => m["isCurrent"] === true);
  const fromFlagged = text(flagged?.["nameKey"]);
  if (fromFlagged !== null) {
    return fromFlagged;
  }
  const newest = objects2(raw["shipmentProgressActivities"])[0];
  return text(asObject2(newest?.["milestoneName"])["nameKey"]);
}
var GMT_DATE = /^(\d{4})(\d{2})(\d{2})$/;
var CLOCK = /^(\d{2}):(\d{2}):(\d{2})$/;
function gmtInstant(date, time, offset = "Z") {
  const day = GMT_DATE.exec(text(date) ?? "");
  const clock = CLOCK.exec(text(time) ?? "");
  if (day === null || clock === null) {
    return null;
  }
  const parsed = Date.parse(`${day[1] ?? ""}-${day[2] ?? ""}-${day[3] ?? ""}T${clock[0]}${offset}`);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}
function location(activity) {
  const place2 = asObject2(activity["location"]);
  return text(place2["city"]) ?? text(place2["location"]) ?? text(activity["location"]);
}
function history(deps, raw) {
  const events = [];
  for (const activity of objects2(raw["shipmentProgressActivities"])) {
    const at = gmtInstant(activity["gmtDate"], activity["gmtTime"]);
    if (at === null) {
      continue;
    }
    const milestone = text(asObject2(activity["milestoneName"])["nameKey"]);
    const scan = text(activity["actCode"]);
    const status = milestone !== null ? mapAndReport(deps, "milestone", milestone) : mapAndReport(deps, "scan", scan);
    events.push({ at, status, rawStatus: milestone ?? scan ?? "", location: location(activity) });
  }
  return events.sort((a, b) => epoch(a.at) - epoch(b.at));
}
function plannedWindow(raw) {
  const offset = text(asObject2(raw["shipmentGMTInfo"])["shipToGMTOffset"]);
  if (offset === null || !/^[+-]\d{2}:\d{2}$/.test(offset)) {
    return { from: null, to: null };
  }
  const from = gmtInstant(raw["sdd"], raw["sdst"], offset);
  const to = gmtInstant(raw["sdd"], raw["sdt"], offset);
  return from === null || to === null ? { from: null, to: null } : { from, to };
}
function readWeight(raw) {
  const info = asObject2(raw["additionalInformation"]);
  const value = Number(text(info["weight"]) ?? "");
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  const unit = (text(info["weightUnit"]) ?? "").toUpperCase();
  if (unit === "KGS") {
    return value;
  }
  return unit === "LBS" ? weightKg(value, "lb", { digits: 3 }) : null;
}
var KEPT_FIELDS = [
  "trackingNumber",
  "packageStatus",
  "packageStatusCode",
  "packageStatusType",
  "currentMilestone",
  "milestones",
  "sdd",
  "sdst",
  "sdt",
  "shipmentGMTInfo",
  "isDelivered",
  "additionalInformation",
  "errorCode"
];
function normalizePublic(deps, code, raw, locale) {
  const milestone = currentMilestone(raw);
  const status = mapAndReport(deps, "milestone", milestone);
  const events = history(deps, raw);
  const delivered = raw["isDelivered"] === true;
  const deliveredAt = delivered ? events.findLast((e) => e.status === "delivered")?.at ?? events.at(-1)?.at ?? null : null;
  const window = delivered ? { from: null, to: null } : plannedWindow(raw);
  return snapshot2({
    carrier: "ups",
    trackingNumber: code,
    status,
    rawStatus: milestone ?? text(raw["packageStatus"]),
    delivered,
    deliveredAt,
    expectedFrom: window.from,
    expectedTo: window.to,
    pickup: status === "at_pickup_point",
    url: publicTrackingUrl(code, locale),
    weightKg: readWeight(raw),
    history: events,
    raw: Object.fromEntries(KEPT_FIELDS.filter((k) => k in raw).map((k) => [k, raw[k]]))
  });
}

// providers/ups/official-normalize.ts
var DATE = /^(\d{4})(\d{2})(\d{2})$/;
var TIME = /^(\d{2}):?(\d{2}):?(\d{2})$/;
function instant(date, time, offset) {
  const day = DATE.exec(text(date) ?? "");
  const clock = TIME.exec(text(time) ?? "");
  if (day === null || clock === null || !/^(?:Z|[+-]\d{2}:\d{2})$/.test(offset)) {
    return null;
  }
  const at = Date.parse(
    `${day[1] ?? ""}-${day[2] ?? ""}-${day[3] ?? ""}T${clock[1] ?? ""}:${clock[2] ?? ""}:${clock[3] ?? ""}${offset}`
  );
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}
function activityTime(activity) {
  return instant(activity["gmtDate"], activity["gmtTime"], "Z");
}
function place(activity) {
  const address = asObject2(asObject2(activity["location"])["address"]);
  return text(address["city"]);
}
function statusType(activity) {
  return text(asObject2(activity["status"])["type"]);
}
function readWeight2(pkg) {
  const weight = asObject2(pkg["weight"]);
  const value = num(weight["weight"]);
  const unit = (text(asObject2(weight["unitOfMeasurement"])["code"]) ?? text(weight["unitOfMeasurement"]) ?? "").toUpperCase();
  if (value === null || value <= 0) {
    return null;
  }
  if (unit === "KGS") {
    return value;
  }
  return unit === "LBS" ? weightKg(value, "lb", { digits: 3 }) : null;
}
function normalizeOfficial(deps, code, pkg, locale) {
  const history2 = [];
  for (const activity of objects2(pkg["activity"])) {
    const at = activityTime(activity);
    const type = statusType(activity);
    if (at !== null) {
      history2.push({
        at,
        status: mapAndReport(deps, "type", type),
        rawStatus: text(asObject2(activity["status"])["description"]) ?? type ?? "",
        location: place(activity)
      });
    }
  }
  history2.sort((a, b) => epoch(a.at) - epoch(b.at));
  const latest = objects2(pkg["activity"])[0];
  const latestType = latest === void 0 ? null : statusType(latest);
  const status = mapAndReport(deps, "type", latestType);
  const delivered = status === "delivered";
  return snapshot2({
    carrier: "ups",
    trackingNumber: code,
    status,
    rawStatus: text(asObject2(pkg["currentStatus"])["description"]) ?? latestType,
    delivered,
    deliveredAt: delivered ? history2.findLast((e) => e.status === "delivered")?.at ?? null : null,
    pickup: status === "at_pickup_point",
    url: publicTrackingUrl(code, locale),
    weightKg: readWeight2(pkg),
    history: history2,
    raw: {
      trackingNumber: pkg["trackingNumber"],
      currentStatus: pkg["currentStatus"],
      deliveryDate: pkg["deliveryDate"],
      deliveryTime: pkg["deliveryTime"]
    }
  });
}

// providers/ups/official.ts
import { randomUUID } from "node:crypto";
import { z as z2 } from "zod";
var tokenSchema = z2.object({
  /** Which client id the token belongs to; a changed key starts over. */
  base: z2.string(),
  accessToken: z2.string().min(1),
  expiresAt: z2.number()
});
async function requestToken(deps, credentials) {
  const basic = Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString(
    "base64"
  );
  const tokens = await oauthToken(
    deps.http,
    new URL(`https://${OFFICIAL_HOST}/security/v1/oauth/token`),
    {
      carrier: "UPS's token endpoint",
      grant: { grant_type: "client_credentials" },
      headers: { authorization: `Basic ${basic}`, "user-agent": HONEST_USER_AGENT },
      refused: [401, 403],
      refusedMessage: "UPS refused the developer client id and secret."
    }
  );
  if (tokens.expiresInMs === null) {
    throw new UnexpectedResponseError("UPS's token response has no token.");
  }
  return {
    base: bindingOf(credentials.clientId),
    accessToken: tokens.accessToken,
    expiresAt: deps.clock.now().getTime() + Math.max(0, tokens.expiresInMs - TOKEN_MARGIN_MS)
  };
}
var OfficialSession = class {
  constructor(deps, credentials, stored) {
    this.deps = deps;
    this.credentials = credentials;
    this.#token = stored?.base === bindingOf(credentials.clientId) ? stored : null;
  }
  deps;
  credentials;
  #token;
  #renewed = false;
  /** The token to persist, if one was issued. */
  get token() {
    return this.#token;
  }
  async #bearer() {
    if (this.#token === null || this.deps.clock.now().getTime() >= this.#token.expiresAt) {
      this.#token = await requestToken(this.deps, this.credentials);
    }
    return this.#token.accessToken;
  }
  async #get(code) {
    const url = new URL(
      `https://${OFFICIAL_HOST}/api/track/v1/details/${encodeURIComponent(code)}`
    );
    url.searchParams.set("locale", "en_US");
    url.searchParams.set("returnSignature", "false");
    return this.deps.http.request(url, {
      headers: {
        accept: "application/json",
        authorization: `Bearer ${await this.#bearer()}`,
        transId: randomUUID().replace(/-/g, ""),
        transactionSrc: "open-parcels",
        "user-agent": HONEST_USER_AGENT
      }
    });
  }
  /** The package UPS reports for one number; null when it does not know it. */
  async track(code) {
    let response = await this.#get(code);
    if (response.status === 401 && !this.#renewed) {
      this.#renewed = true;
      this.#token = null;
      response = await this.#get(code);
    }
    if (response.status === 401 || response.status === 403) {
      throw new SignInRejectedError("UPS refused a freshly issued access token.");
    }
    if (response.status === 404) {
      return null;
    }
    if (response.status !== 200) {
      throw new TransientError(`UPS's Tracking API answered HTTP ${response.status}.`);
    }
    const shipment = objects2(
      asObject2(asObject2(readJson2(response, "UPS's Tracking API"))["trackResponse"])["shipment"]
    )[0];
    const packages = objects2(shipment?.["package"]);
    const asked = packages.find((pkg) => text(pkg["trackingNumber"])?.toUpperCase() === code);
    if (asked !== void 0) {
      return asked;
    }
    if (packages.length > 1) {
      throw new UnexpectedResponseError("UPS answered with packages that are not the one asked.");
    }
    return packages[0] ?? null;
  }
};

// providers/ups/public.ts
var BotGuardError = class extends TransientError {
  constructor(message, hung) {
    super(message);
    this.hung = hung;
  }
  hung;
  name = "BotGuardError";
};
var trackUrl = (locale) => {
  const url = new URL(`https://${PUBLIC_HOST}${PUBLIC_TRACK_PATH}`);
  url.searchParams.set("loc", locale);
  return url;
};
async function guarded(what, send) {
  try {
    return await send();
  } catch (error) {
    if (error instanceof RequestTimeoutError2) {
      throw new BotGuardError(`UPS's ${what} never answered (bot guard).`, true);
    }
    throw error;
  }
}
async function xsrf(jar) {
  const cookies = await jar.getCookies(`https://${PUBLIC_HOST}/`);
  const value = cookies.find((cookie) => cookie.key === COOKIE_XSRF)?.value;
  return value === void 0 || value === "" ? null : value;
}
async function bootstrap(deps, jar, locale) {
  const response = await guarded(
    "session start",
    () => deps.http.request(trackUrl(locale), {
      headers: { ...NAVIGATION_HEADERS, "accept-language": acceptLanguage(locale) },
      jar,
      timeoutMs: PUBLIC_TIMEOUT_MS
    })
  );
  if (response.status === 403) {
    throw new BotGuardError("UPS's bot guard refused the session start (HTTP 403).", false);
  }
  if (response.status !== 200) {
    throw new TransientError(`UPS's session start answered HTTP ${response.status}.`);
  }
  const token = await xsrf(jar);
  if (token === null) {
    deps.logger.warn(
      { bytes: response.body.length },
      "UPS answered the session start without a CSRF cookie."
    );
    throw new BotGuardError("UPS answered with a challenge page instead of a session.", false);
  }
  return token;
}
async function post(deps, { jar, locale, counter }, token, code) {
  counter.sent += 1;
  const response = await guarded(
    "tracking lookup",
    () => deps.http.request(trackUrl(locale), {
      method: "POST",
      headers: {
        ...FETCH_HEADERS,
        "accept-language": acceptLanguage(locale),
        [HEADER_XSRF]: token
      },
      body: JSON.stringify({
        Locale: locale,
        TrackingNumber: [code],
        isBarcodeScanned: false,
        Requester: "quic",
        ClientUrl: "https://www.ups.com/track",
        returnToValue: "",
        AssociatedBcdnNumber: null
      }),
      jar,
      timeoutMs: PUBLIC_TIMEOUT_MS
    })
  );
  return { status: response.status, body: response.body };
}
function readDetail(status, body) {
  if (status === 403) {
    throw new BotGuardError("UPS's bot guard refused the lookup (HTTP 403).", false);
  }
  if (status !== 200) {
    throw new TransientError(`UPS's tracking lookup answered HTTP ${status}.`);
  }
  const payload = parseJsonBody2(body);
  if (!isObject2(payload)) {
    throw new BotGuardError("UPS answered the lookup with a page instead of data.", false);
  }
  const details = payload["trackDetails"];
  if (!Array.isArray(details) || details.length === 0) {
    throw new UnexpectedResponseError("UPS's lookup carried no trackDetails.");
  }
  const detail = asObject2(details[0]);
  const errorCode = text(detail["errorCode"]);
  if (errorCode === NOT_FOUND_ERROR_CODE) {
    return null;
  }
  if (errorCode !== null) {
    throw new UnexpectedResponseError(`UPS's lookup answered error code ${errorCode}.`);
  }
  return detail;
}
async function lookUpPublic(deps, jar, code, locale, counter) {
  const session = { jar, locale, counter };
  const token = await xsrf(jar) ?? await bootstrap(deps, jar, locale);
  let answer = await post(deps, session, token, code);
  if (answer.status === 401) {
    deps.logger.info({}, "UPS session expired; starting a new one. This costs a second request.");
    const renewed = await bootstrap(deps, jar, locale);
    answer = await post(deps, session, renewed, code);
    if (answer.status === 401) {
      throw new TransientError("UPS refused a freshly started session (HTTP 401).");
    }
  }
  return readDetail(answer.status, answer.body);
}

// providers/ups/state.ts
import { z as z3 } from "zod";
var BUDGET_RULES = { capacity: BUDGET_CAPACITY, refillMs: BUDGET_REFILL_MS };
var storedSchema = z3.object({
  budget: z3.unknown(),
  failures: z3.number().int().nonnegative().catch(0),
  standdownUntil: z3.number().nullable().catch(null),
  lastPublicAt: z3.number().nullable().catch(null),
  codes: z3.record(z3.string(), z3.object({ lastFetch: z3.number(), status: z3.string().nullable() })).catch({}),
  warnedSoftLimit: z3.boolean().catch(false),
  jar: z3.unknown(),
  token: tokenSchema.nullable().catch(null)
});
function loadState(stored, now) {
  const parsed = storedSchema.safeParse(stored);
  if (!parsed.success) {
    return {
      budget: restoreBudget(null, BUDGET_RULES, now),
      failures: 0,
      standdownUntil: null,
      lastPublicAt: null,
      codes: {},
      warnedSoftLimit: false,
      jar: null,
      token: null
    };
  }
  const data = parsed.data;
  return {
    ...data,
    budget: restoreBudget(data.budget, BUDGET_RULES, now),
    codes: data.codes,
    jar: data.jar ?? null
  };
}
function standdownMs(failures) {
  return Math.max(Math.min(BACKOFF_BASE_MS * 2 ** failures, BACKOFF_CAP_MS), BUDGET_REFILL_MS);
}
var PRIORITY = [
  "out_for_delivery",
  "problem",
  "returning",
  "in_transit",
  "registered",
  "unknown",
  null,
  "at_pickup_point"
];
function fetchQueue(state, codes, now) {
  const maxOverdue = Math.max(MIN_OVERDUE_INTERVALS, codes.length + 1);
  const key = (code) => {
    const seen = state.codes[code];
    if (seen === void 0) {
      return [0, 0, 0, 0];
    }
    const overdue = Math.min(Math.floor((now - seen.lastFetch) / BUDGET_REFILL_MS), maxOverdue);
    const rank = PRIORITY.indexOf(seen.status);
    return [1, -overdue, rank === -1 ? PRIORITY.length : rank, seen.lastFetch];
  };
  const keyed = codes.map((code) => ({ code, key: key(code) }));
  keyed.sort((a, b) => {
    for (let i = 0; i < 4; i += 1) {
      const diff = (a.key[i] ?? 0) - (b.key[i] ?? 0);
      if (diff !== 0) {
        return diff;
      }
    }
    return 0;
  });
  return keyed.map((entry) => entry.code);
}

// providers/ups/tracking.ts
function normalizeCode(code) {
  return code.replace(/\s+/g, "").toUpperCase();
}
var PLAUSIBLE = /^[A-Z0-9]{8,35}$/;
function holdReason(state, now) {
  if (state.standdownUntil !== null && now < state.standdownUntil) {
    return "standing down after a failed lookup";
  }
  if (state.lastPublicAt !== null && now - state.lastPublicAt < MIN_CYCLE_GAP_MS) {
    return "too soon after the last lookup";
  }
  return null;
}
function warnAboutQueue(context, state, waiting) {
  if (waiting <= TRACKED_CODE_SOFT_LIMIT) {
    state.warnedSoftLimit = false;
    return;
  }
  if (!state.warnedSoftLimit) {
    state.warnedSoftLimit = true;
    context.logger.warn(
      { waiting, hoursPerRound: Math.round(waiting * BUDGET_REFILL_MS / 36e5) },
      "UPS allows about one public lookup per 75 minutes; with this many parcels each refreshes rarely."
    );
  }
}
function recordFailure(state, error, now) {
  state.failures += 1;
  if (error instanceof BotGuardError && error.hung) {
    state.budget = exhaust(now);
  }
  const asked = error instanceof RateLimitedError2 ? (error.retryAfterSeconds ?? 0) * 1e3 : 0;
  state.standdownUntil = now + Math.max(asked, standdownMs(state.failures));
}
async function askPublic(context, state, codes, locale) {
  const now = context.clock.now().getTime();
  const hold = holdReason(state, now);
  const queue = fetchQueue(state, codes, now);
  warnAboutQueue(context, state, queue.length);
  const head = queue[0];
  if (hold !== null || head === void 0) {
    context.logger.debug({ reason: hold }, "UPS public tracking not asked this run.");
    return null;
  }
  const spent = spend(state.budget, BUDGET_RULES, now);
  if (spent === null) {
    const waitMs = msUntilToken(state.budget, BUDGET_RULES, now);
    context.logger.debug({ waitMs }, "UPS request budget spent; not asking this run.");
    return null;
  }
  state.budget = spent;
  state.lastPublicAt = now;
  state.codes[head] = { lastFetch: now, status: state.codes[head]?.status ?? null };
  const jar = restoreJar2(state.jar);
  const counter = { sent: 0 };
  try {
    const detail = await lookUpPublic(context, jar, head, locale, counter);
    state.failures = 0;
    state.standdownUntil = null;
    return { code: head, detail };
  } catch (error) {
    recordFailure(state, error, now);
    throw error;
  } finally {
    for (let extra = counter.sent - 1; extra > 0; extra -= 1) {
      state.budget = charge(state.budget, BUDGET_RULES, now);
    }
    state.jar = serializeJar2(jar);
  }
}
async function askOfficial(session, context, codes, locale, answers) {
  const result = await trackEach2(codes, PLAUSIBLE, async (code) => {
    const pkg = await session.track(code);
    if (pkg !== null) {
      answers.get(code)?.push({
        backend: "official",
        parcel: normalizeOfficial(context, code, pkg, locale)
      });
    }
    return null;
  });
  return result.asked;
}
async function trackCodes(context, credentials, barcodes, locale) {
  const codes = [...new Set(barcodes.map(normalizeCode))].filter((c) => PLAUSIBLE.test(c));
  const state = loadState(context.session.load(), context.clock.now().getTime());
  state.codes = Object.fromEntries(Object.entries(state.codes).filter(([c]) => codes.includes(c)));
  const answers = new Map(codes.map((code) => [code, []]));
  const official = credentials === null ? null : new OfficialSession(context, credentials, state.token);
  let askedPublic = null;
  let askedOfficial;
  try {
    if (official !== null) {
      askedOfficial = await askOfficial(official, context, codes, locale, answers);
    }
    try {
      const fromPublic = await askPublic(context, state, codes, locale);
      askedPublic = fromPublic?.code ?? null;
      if (fromPublic !== null && fromPublic.detail !== null) {
        const parcel = normalizePublic(context, fromPublic.code, fromPublic.detail, locale);
        answers.get(fromPublic.code)?.unshift({ backend: "public", parcel });
      }
    } catch (error) {
      if (official === null) {
        throw error;
      }
      context.logger.warn(
        { error: String(error) },
        "UPS public tracking failed; using the official API alone."
      );
    }
  } finally {
    state.token = official?.token ?? state.token;
    await context.session.save(state);
  }
  const snapshots = [];
  for (const [code, list] of answers) {
    const merged = mergeSnapshots(list, ["expectedFrom", "expectedTo", "weightKg"]);
    if (merged !== null) {
      const tracked = new Set(barcodes.filter((barcode) => normalizeCode(barcode) === code));
      snapshots.push(...[...tracked].map((barcode) => asTracked2(merged, barcode)));
      const seen = state.codes[code];
      if (seen !== void 0) {
        seen.status = merged.status;
      }
    }
  }
  await context.session.save(state);
  const complete = official !== null && askedOfficial === void 0 || codes.length === 1 && askedPublic === codes[0];
  if (official !== null && askedOfficial === void 0) {
    return { snapshots, complete };
  }
  const asked = barcodes.filter((barcode) => {
    const code = normalizeCode(barcode);
    return code === askedPublic || askedOfficial?.includes(code) === true || !PLAUSIBLE.test(code);
  });
  return { snapshots, complete, asked };
}

// providers/ups/check-digits.ts
var FORMATS = [
  // UPS
  {
    pattern: /^1Z(?<SerialNumber>(?<ShipperId>(?:[A-Z0-9]){6,6})(?<ServiceType>(?:[A-Z0-9]){2,2})(?<PackageId>(?:[A-Z0-9]){7,7}))(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 2,
      reverse: false
    }
  },
  // UPS Waybill
  {
    pattern: /^(?<ServiceType>([AHJKTV]){1})(?<SerialNumber>(?:[0-9]){9})(?<CheckDigit>[0-9]){1}$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 2,
      reverse: false
    }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/ups/index.ts
var secretSchema = z4.object({
  clientId: z4.string().min(1).meta({ title: "Client ID" }),
  clientSecret: z4.string().min(1).meta({ title: "Client secret" })
}).nullable();
var ups = defineCarrier2({
  id: "ups",
  checkTrackingNumber,
  emailRules: UPS_EMAIL_RULES,
  configSchema: z4.looseObject({
    /** The locale sent to UPS. It only changes display texts; the mapped keys do not depend on it. */
    locale: z4.enum(LOCALES).optional().meta({ title: "Language" })
  }),
  secretSchema,
  signIn: { type: "api_key" },
  http: {
    limits: {
      // The public tracking's real limit is a count, kept by the provider's request budget; this
      // only keeps the session start and the lookup from going out back to back.
      [PUBLIC_HOST]: { intervalMs: 5e3, burst: 1 },
      [OFFICIAL_HOST]: { intervalMs: 2e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    },
    userAgent: { value: BROWSER_USER_AGENT, reason: BROWSER_HEADERS_REASON }
  },
  async track(context, barcodes) {
    return trackCodes(
      context,
      context.secret ?? null,
      barcodes,
      context.config.locale ?? DEFAULT_LOCALE
    );
  }
});

// ups.entry.ts
var values = Object.values(ups_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/ups/index.ts must export one provider");
}
var ups_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  ups_entry_default as default
};
