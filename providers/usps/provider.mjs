// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/usps/index.ts
var usps_exports = {};
__export(usps_exports, {
  usps: () => usps
});
import { z as z4 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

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
var BoundSession = class {
  constructor(store, schema, signedInWith) {
    this.store = store;
    this.schema = schema;
    this.base = bindingOf(signedInWith);
  }
  store;
  schema;
  base;
  /** The stored value when it belongs to this sign-in and fits the schema, else null. */
  load() {
    const stored = this.store.load();
    if (typeof stored !== "object" || stored === null || !("base" in stored)) {
      return null;
    }
    if (stored.base !== this.base) {
      return null;
    }
    const parsed = this.schema.safeParse(stored);
    return parsed.success ? parsed.data : null;
  }
  save(value) {
    return this.store.save({ ...value, base: this.base });
  }
};

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var cleanText2 = server.cleanText;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isOAuthRefusal = server.isOAuthRefusal;
var isObject2 = server.isObject;
var isTimeZone2 = server.isTimeZone;
var isoTime2 = server.isoTime;
var num = server.num;
var objects2 = server.objects;
var parseJsonBody2 = server.parseJsonBody;
var readJson2 = server.readJson;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var wallTimeAt2 = server.wallTimeAt;
var zonedIso2 = server.zonedIso;

// providers/usps/client.ts
var API_HOST = "apis.usps.com";
function storedToken(value) {
  if (!isObject2(value)) {
    return null;
  }
  const accessToken = text(value["accessToken"]);
  const expiresAt = value["expiresAt"];
  return accessToken !== null && typeof expiresAt === "number" ? { accessToken, expiresAt } : null;
}
var UspsClient = class {
  constructor(http, session, credentials, now, logger) {
    this.http = http;
    this.session = session;
    this.credentials = credentials;
    this.now = now;
    this.logger = logger;
    this.#token = storedToken(session.load());
  }
  http;
  session;
  credentials;
  now;
  logger;
  /** One renewal per run (a client lives for one run), never one per tracked code. */
  #renewed = false;
  /** Read from the session once per run. */
  #token;
  async #accessToken(force) {
    const cached = this.#token;
    if (!force && cached !== null && this.now() < cached.expiresAt) {
      return cached.accessToken;
    }
    const tokens = await oauthToken(this.http, new URL(`https://${API_HOST}/oauth2/v3/token`), {
      carrier: "USPS",
      grant: {
        client_id: this.credentials.consumerKey,
        client_secret: this.credentials.consumerSecret,
        grant_type: "client_credentials"
      },
      json: true,
      refusedMessage: "USPS refused the consumer key."
    });
    const { accessToken } = tokens;
    const scope = text(asObject2(tokens.body)["scope"]);
    if (scope !== null && !scope.toLowerCase().split(/\s+/).includes("tracking")) {
      throw new SignInRejectedError(
        "This USPS consumer key does not have the Tracking API enabled."
      );
    }
    const lifetime = tokens.expiresInMs ?? 0;
    const token = { accessToken, expiresAt: this.now() + Math.max(0, lifetime - 6e4) };
    this.#token = token;
    await this.session.save(token);
    this.logger.debug({}, "USPS issued a new access token.");
    return accessToken;
  }
  /** One parcel's detail payload, or null when USPS does not know the number. */
  async parcel(barcode) {
    const url = new URL(`https://${API_HOST}/tracking/v3/tracking/${encodeURIComponent(barcode)}`);
    url.searchParams.set("expand", "DETAIL");
    for (const force of [false, true]) {
      const token = await this.#accessToken(force);
      const response = await this.http.request(url, {
        headers: { accept: "application/json", authorization: `Bearer ${token}` }
      });
      if (response.status === 401 && !force && !this.#renewed) {
        this.#renewed = true;
        continue;
      }
      if (response.status === 401 || response.status === 403) {
        throw new SignInRejectedError(
          `USPS refused the tracking request (HTTP ${response.status}).`
        );
      }
      if (response.status === 404) {
        return null;
      }
      expectStatus2(response, "USPS", 200);
      const payload = readJson2(response, "USPS");
      if (!isObject2(payload)) {
        throw new UnexpectedResponseError("USPS did not answer with a tracking object.");
      }
      return payload;
    }
    throw new SignInRejectedError("USPS refused a freshly issued token.");
  }
};

// providers/usps/email-rules.ts
var USPS_EMAIL_RULES = [
  {
    id: "parcel-usps",
    name: "USPS tracking notifications",
    kind: "parcel",
    senders: {
      addresses: ["auto-reply@usps.com"]
    },
    carrier: "usps",
    extract: {
      tracking_number: [
        {
          pattern: "\\b(?<tracking_number>9[2345]\\d{18,24})\\b"
        }
      ],
      arrival: [
        {
          pattern: "(?<arrival>expected delivery[^\\n]{0,80})"
        }
      ]
    },
    status_keywords: [
      {
        status: "delivered",
        patterns: ["item delivered"],
        in: ["subject"]
      },
      {
        status: "problem",
        patterns: ["delivery exception|delivery attempt"],
        in: ["subject"]
      },
      {
        status: "at_pickup_point",
        patterns: ["available for pickup"]
      },
      {
        status: "out_for_delivery",
        patterns: ["out for delivery"]
      }
    ],
    default_status: "in_transit",
    require: ["tracking_number"],
    tests: [
      {
        fixture: "usps-out-for-delivery.eml",
        time_zone: "America/Los_Angeles",
        expect: [
          {
            ruleId: "parcel-usps",
            carrier: "usps",
            trackingNumbers: ["9400111200000001234565"],
            status: "out_for_delivery",
            arrival: {
              from: "2026-11-18T00:00:00-08:00",
              to: "2026-11-18T21:00:00-08:00",
              allDay: false
            }
          }
        ]
      }
    ]
  }
];

// providers/usps/informed.ts
import { z as z2 } from "zod";

// providers/usps/keys.ts
var INFORMED = {
  am: "https://verified.usps.com/am",
  clientId: carrierKey2("usps", "informed_client_id"),
  redirectUri: "https://informeddelivery.usps.com/portal/callback"
};

// providers/usps/informed.ts
var INFORMED_API_HOST = "apis-id.usps.com";
var PACKAGES_URL = `https://${INFORMED_API_HOST}/informed-delivery/v3/dashboard/packages/search`;
var LIST_LIMIT = 100;
function mapCategory(value) {
  const folded = value?.trim().toLowerCase() ?? "";
  if (folded === "") {
    return null;
  }
  const mapped = rulesStatus2("usps", { code: `informed:${folded}` })?.status ?? null;
  return mapped === "unknown" ? null : mapped;
}
var chainSchema = z2.object({ refresh: z2.string() });
var Chain = class {
  constructor(deps, signedIn) {
    this.deps = deps;
    this.#session = new BoundSession(deps.session, chainSchema, signedIn);
    this.#refresh = this.#session.load()?.refresh ?? signedIn;
  }
  deps;
  #refresh;
  #session;
  /** A fresh access token. Only an OAuth refusal (a dead chain) means "sign in again". */
  async access() {
    const tokens = await oauthToken(this.deps.http, new URL(`${INFORMED.am}/oauth2/access_token`), {
      carrier: "USPS's token renewal",
      grant: {
        grant_type: "refresh_token",
        client_id: INFORMED.clientId,
        refresh_token: this.#refresh,
        redirect_uri: INFORMED.redirectUri
      },
      refusedMessage: "USPS's sign-in chain expired. Sign in again."
    });
    if (tokens.refreshToken === null) {
      throw new UnexpectedResponseError("USPS renewed the sign-in without tokens.");
    }
    this.#refresh = tokens.refreshToken;
    await this.#session.save({ refresh: tokens.refreshToken });
    return tokens.accessToken;
  }
};
async function search(deps, access, zip11) {
  const response = await deps.http.request(new URL(PACKAGES_URL), {
    method: "POST",
    headers: {
      authorization: `Bearer ${access}`,
      origin: "https://informeddelivery.usps.com",
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify({
      ZIP11: zip11,
      deliveryDate: usDate(deps.clock.now().getTime()),
      source: "CP",
      electronicSignatureEligible: false,
      maxInboundPackages: LIST_LIMIT,
      maxAddedPackages: LIST_LIMIT,
      campaigns: true
    })
  });
  if (response.status === 401) {
    const code = text(asObject2(parseJsonBody2(response.body))["code"]) ?? "";
    if (["", "401", "TOKEN_EXPIRED", "EXPIRED_TOKEN"].includes(code)) {
      return "expired";
    }
    throw new SignInRejectedError("USPS revoked the Informed Delivery session.");
  }
  if (response.status === 204) {
    return "no-content";
  }
  if (response.status !== 200) {
    throw new TransientError(`USPS's inbox answered HTTP ${response.status}.`);
  }
  const payload = parseJsonBody2(response.body);
  if (!isObject2(payload)) {
    throw new UnexpectedResponseError("USPS's inbox did not answer with a JSON object.");
  }
  return payload;
}
function packageList(inbox, key) {
  const value = inbox[key];
  if (value === void 0 || value === null) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new UnexpectedResponseError(`USPS's inbox sent "${key}" as something other than a list.`);
  }
  return objects2(value);
}
function usDate(epochMs) {
  const wall = wallTimeAt2(epochMs, "America/New_York");
  return `${wall.year}-${String(wall.month).padStart(2, "0")}-${String(wall.day).padStart(2, "0")}`;
}
var CLOCK = /(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?/i;
function clock(value) {
  const match = CLOCK.exec(value);
  const hour = Number(match?.[1]);
  const minute = Number(match?.[2] ?? 0);
  if (match === null || hour < 1 || hour > 12 || minute > 59) {
    return null;
  }
  return { hour: hour % 12 + (match[3]?.toLowerCase() === "p" ? 12 : 0), minute };
}
function window(day, hint, zone) {
  const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(day ?? "");
  if (date === null) {
    return { from: null, to: null };
  }
  const [year, month, dayOfMonth] = [Number(date[1]), Number(date[2]), Number(date[3])];
  const at = (time, second = 0) => zonedIso2({ year, month, day: dayOfMonth, ...time, second }, zone);
  const value = hint?.trim() ?? "";
  const between = /^between\s+(.+?)\s+and\s+(.+)$/i.exec(value);
  let start = null;
  let end = null;
  if (between !== null) {
    const [a, b] = [clock(between[1] ?? ""), clock(between[2] ?? "")];
    if (a !== null && b !== null && a.hour * 60 + a.minute < b.hour * 60 + b.minute) {
      [start, end] = [a, b];
    }
  } else if (/^by\s+/i.test(value)) {
    end = clock(value);
  }
  return {
    from: at(start ?? { hour: 0, minute: 0 }),
    to: end === null ? at({ hour: 23, minute: 59 }, 59) : at(end)
  };
}
function informedSnapshot(raw, zone, report) {
  const barcode = text(raw["trackingNumber"]);
  if (barcode === null) {
    return null;
  }
  const info = asObject2(raw["deliveryInfo"]);
  const category = text(info["statusCategory"]) ?? text(info["status"]);
  const status = mapCategory(category);
  if (category !== null && status === null) {
    report(category);
  }
  const delivered = status === "delivered";
  const planned = delivered ? { from: null, to: null } : window(
    text(info["deliveryDate"]) ?? text(raw["expectedDeliveryDate"]),
    text(info["text2"]),
    zone
  );
  return snapshot2({
    carrier: "usps",
    trackingNumber: barcode,
    status,
    rawStatus: text(info["status"]) ?? category,
    delivered,
    deliveredAt: delivered ? isoTime2(raw["eventTimestamp"], { naive: { zone } }) : null,
    expectedFrom: planned.from,
    expectedTo: planned.to,
    sender: text(raw["shipperName"]),
    url: rulesTrackingUrl2("usps", barcode),
    raw
  });
}
async function fetchInformed(deps, secret, zone) {
  const chain = new Chain(deps, secret.informed.refreshToken);
  let access = await chain.access();
  const snapshots = [];
  let complete = true;
  for (const zip11 of secret.informed.addresses) {
    let inbox = await search(deps, access, zip11);
    if (inbox === "expired") {
      access = await chain.access();
      inbox = await search(deps, access, zip11);
      if (inbox === "expired") {
        throw new SignInRejectedError("USPS refused a freshly renewed session.");
      }
    }
    if (inbox === "no-content") {
      complete = false;
      continue;
    }
    const lists = [packageList(inbox, "inboundPackages"), packageList(inbox, "addedPackages")];
    complete &&= lists.every((records) => records.length < LIST_LIMIT);
    for (const record of lists.flat()) {
      const parcel = informedSnapshot(record, zone, (category) => {
        deps.reportUnknown("informed_status", category);
      });
      if (parcel === null) {
        complete = false;
      } else if (!snapshots.some((known) => known.trackingNumber === parcel.trackingNumber)) {
        snapshots.push(parcel);
      }
    }
  }
  return { snapshots, complete };
}

// providers/usps/journey.ts
import { createHash as createHash2, randomBytes } from "node:crypto";
import { z as z3 } from "zod";
var AUTH_HEADERS = {
  "accept-api-version": "resource=2.0, protocol=1.0",
  "content-type": "application/json",
  accept: "application/json"
};
var MAX_ROUNDS = 12;
var MAX_CHALLENGES = 5;
var APPROVAL_TIMEOUT_SECONDS = 180;
var REJECTION = /recogni[sz]e|incorrect|invalid|missing|try again/i;
var PASSWORD_CALLBACKS = /* @__PURE__ */ new Set(["PasswordCallback", "ValidatedCreatePasswordCallback"]);
var NAME_CALLBACKS = /* @__PURE__ */ new Set(["NameCallback", "ValidatedCreateUsernameCallback"]);
var CODE_CALLBACKS = /* @__PURE__ */ new Set(["TextInputCallback", "OneTimePasswordCallback"]);
var CHOICE_CALLBACKS = /* @__PURE__ */ new Set(["ChoiceCallback", "ConfirmationCallback"]);
var PASSIVE_CALLBACKS = /* @__PURE__ */ new Set(["TextOutputCallback", "HiddenValueCallback"]);
function nodes(value) {
  return Array.isArray(value) ? value.filter(
    (item) => typeof item === "object" && item !== null && !Array.isArray(item)
  ) : [];
}
function output(callback, name) {
  return objects2(callback["output"]).find((item) => item["name"] === name)?.["value"];
}
function setInput(callback, value) {
  const inputs = nodes(callback["input"]);
  const first = inputs[0] ?? {};
  first["value"] = value;
  callback["input"] = inputs.length === 0 ? [first] : inputs;
}
function callbacksOf(payload) {
  return nodes(payload["callbacks"]);
}
function messages(callbacks) {
  return callbacks.filter(
    (cb) => cb["type"] === "TextOutputCallback" && String(output(cb, "messageType")) !== "4"
  ).map((cb) => cleanText2((text(output(cb, "message")) ?? "").replace(/<[^>]+>/g, " "))).map((message) => message.replace(new RegExp("\\p{Cc}|\\p{Cf}", "gu"), "")).filter((message) => message !== "");
}
function choices(callback) {
  const list = objects2(callback["output"]).find(
    (item) => item["name"] === "choices" || item["name"] === "options"
  )?.["value"];
  return asArray2(list).map(String);
}
function deviceProfile(deviceId) {
  return JSON.stringify({
    identifier: deviceId,
    metadata: {
      hardware: {},
      browser: { userAgent: "open-parcels" },
      platform: { deviceName: "open-parcels", platform: "open-parcels" }
    }
  });
}
function fill(payload, answered, deviceId, credentials) {
  const callbacks = callbacksOf(payload);
  const credentialsRound = callbacks.some((cb) => PASSWORD_CALLBACKS.has(String(cb["type"])));
  if (credentialsRound && credentials === null) {
    throw new SignInRejectedError("USPS asked for the username and password again.");
  }
  let challenge = null;
  callbacks.forEach((callback, index) => {
    const type = String(callback["type"]);
    const open = !answered.includes(index) && challenge === null;
    if (type === "SelectIdPCallback") {
      setInput(callback, "localAuthentication");
    } else if (credentialsRound && credentials !== null && NAME_CALLBACKS.has(type)) {
      setInput(callback, credentials.username);
    } else if (credentials !== null && PASSWORD_CALLBACKS.has(type)) {
      setInput(callback, credentials.password);
    } else if (type === "DeviceProfileCallback") {
      setInput(callback, deviceProfile(deviceId));
    } else if (type === "BooleanAttributeInputCallback") {
      challenge = output(callback, "required") === true && open ? index : challenge;
    } else if (NAME_CALLBACKS.has(type) || CODE_CALLBACKS.has(type) || CHOICE_CALLBACKS.has(type)) {
      challenge = open ? index : challenge;
    } else if (!PASSIVE_CALLBACKS.has(type) && type !== "PollingWaitCallback") {
      throw new UnexpectedResponseError(`USPS's sign-in asked something unknown (${type}).`);
    }
  });
  return challenge;
}
function stepFor(payload, index) {
  const callbacks = callbacksOf(payload);
  const callback = callbacks[index] ?? {};
  const own2 = cleanText2(text(output(callback, "prompt")) ?? "");
  const message = [...messages(callbacks), own2].filter((part) => part !== "").join(" ");
  const type = String(callback["type"]);
  if (CHOICE_CALLBACKS.has(type)) {
    return {
      kind: "choose_method",
      options: choices(callback).map((label, at) => ({ id: String(at), label })),
      message
    };
  }
  if (type === "BooleanAttributeInputCallback") {
    return {
      kind: "choose_method",
      options: [
        { id: "true", label: "Yes" },
        { id: "false", label: "No" }
      ],
      message
    };
  }
  return {
    kind: "otp_code",
    channel: /e-?mail/i.test(message) ? "email" : /text|sms|phone/i.test(message) ? "sms" : "other",
    destination: null,
    message
  };
}
function answer(callback, input) {
  const type = String(callback["type"]);
  if (CHOICE_CALLBACKS.has(type)) {
    setInput(callback, Number(input["choice"]));
  } else if (type === "BooleanAttributeInputCallback") {
    setInput(callback, input["choice"] === "true");
  } else {
    setInput(callback, (input["code"] ?? "").trim());
  }
}
function waitSeconds(callbacks) {
  for (const callback of callbacks) {
    const wait = Number(output(callback, "waitTime") ?? 0);
    if (callback["type"] === "PollingWaitCallback" && wait > 0) {
      return Math.max(1, Math.ceil(wait / 1e3));
    }
  }
  return null;
}
async function postRound(http, state, payload) {
  const response = await http.request(new URL(state.endpoint), {
    method: "POST",
    headers: AUTH_HEADERS,
    body: JSON.stringify(payload)
  });
  if (response.status === 401) {
    throw new SignInRejectedError("USPS did not accept the sign-in.");
  }
  if (response.status !== 200) {
    throw new TransientError(`USPS's sign-in answered HTTP ${response.status}.`);
  }
  const body = parseJsonBody2(response.body);
  if (!isObject2(body)) {
    throw new TransientError("USPS's sign-in did not answer with JSON.");
  }
  return body;
}
async function advance(http, state, credentials) {
  let payload = state.payload;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const journey = await postRound(http, state, payload);
    const tokenId = text(journey["tokenId"]);
    if (tokenId !== null) {
      return { tokenId };
    }
    const callbacks = callbacksOf(journey);
    const wait = waitSeconds(callbacks);
    const next = { ...state, payload: journey, answered: [], pending: -1 };
    if (wait !== null) {
      const step = {
        kind: "await_approval",
        message: messages(callbacks).join(" ") || "Approve the sign-in on your phone.",
        pollIntervalSeconds: wait,
        timeoutSeconds: APPROVAL_TIMEOUT_SECONDS
      };
      return { step, state: next };
    }
    if (callbacks.some((cb) => cb["type"] === "ConfirmationCallback")) {
      if (messages(callbacks).some((message) => REJECTION.test(message))) {
        throw new SignInRejectedError("USPS did not accept that. Check it and try again.");
      }
    }
    const pending = fill(journey, [], state.deviceId, round === 0 ? credentials : null);
    if (pending !== null) {
      return { step: stepFor(journey, pending), state: { ...next, pending } };
    }
    payload = journey;
  }
  throw new TransientError("USPS's sign-in did not finish.");
}
async function finish(http, state, tokenId) {
  const verifier = randomBytes(48).toString("base64url");
  const authorize = new URL(`${INFORMED.am}/oauth2/authorize`);
  for (const [key, value] of Object.entries({
    client_id: INFORMED.clientId,
    redirect_uri: INFORMED.redirectUri,
    scope: "openid profile informed-delivery",
    response_type: "code",
    code_challenge: createHash2("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    regApp: "ID"
  })) {
    authorize.searchParams.set(key, value);
  }
  const redirect = await http.request(authorize, {
    headers: { cookie: `${state.cookieName}=${tokenId}` },
    redirect: "manual"
  });
  const location = redirect.headers.get("location");
  const code = location === null ? null : new URL(location, authorize).searchParams.get("code");
  if (code === null) {
    throw new SignInRejectedError("USPS did not hand out an authorisation code.");
  }
  const tokens = await http.request(new URL(`${INFORMED.am}/oauth2/access_token`), {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: INFORMED.clientId,
      code,
      redirect_uri: INFORMED.redirectUri,
      code_verifier: verifier
    })
  });
  const body = asObject2(parseJsonBody2(tokens.body));
  const access = text(body["access_token"]);
  const refresh = text(body["refresh_token"]);
  if (tokens.status !== 200 || access === null || refresh === null) {
    throw new TransientError(`USPS's token exchange answered HTTP ${tokens.status}.`);
  }
  const profile = await http.request(new URL(`${INFORMED.am}/oauth2/userinfo`), {
    headers: { authorization: `Bearer ${access}`, accept: "application/json" }
  });
  if (profile.status !== 200) {
    throw new TransientError(`USPS's profile answered HTTP ${profile.status}.`);
  }
  const addresses = enrolledAddresses(parseJsonBody2(profile.body));
  if (addresses.length === 0) {
    throw new SignInRejectedError(
      "This USPS account has no address enrolled in Informed Delivery."
    );
  }
  return { informed: { refreshToken: refresh, addresses } };
}
function enrolledAddresses(profile) {
  const result = [];
  for (const address of objects2(asObject2(profile)["addresses"])) {
    if (!asArray2(address["granted_services"]).includes("RMIN")) {
      continue;
    }
    const parts = [
      ["ZIPCode", 5],
      ["ZIPPlus4", 4],
      ["deliveryPoint", 2]
    ].map(([key, width]) => {
      const value = text(address[key])?.trim() ?? "";
      return value === "" ? null : value.padStart(width, "0");
    });
    const zip11 = parts.every((part) => part !== null) ? parts.join("") : "";
    if (/^\d{11}$/.test(zip11)) {
      result.push(zip11);
    }
  }
  return result;
}
var journeyStateSchema = z3.object({
  endpoint: z3.string(),
  cookieName: z3.string(),
  deviceId: z3.string(),
  payload: z3.record(z3.string(), z3.unknown()),
  pending: z3.number(),
  answered: z3.array(z3.number()),
  challenges: z3.number()
});
function journeyState(raw) {
  const parsed = journeyStateSchema.safeParse(raw);
  if (!parsed.success) {
    throw new UnexpectedResponseError("The stored USPS sign-in is incomplete.");
  }
  return parsed.data;
}
async function settle(context, state, credentials) {
  const result = await advance(context.http, state, credentials);
  if ("tokenId" in result) {
    return { secret: await finish(context.http, state, result.tokenId) };
  }
  return result;
}
function informedSignIn() {
  return {
    type: "interactive",
    id: "informed_delivery",
    label: "USPS Informed Delivery (username, password and verification)",
    kinds: ["account"],
    start: () => Promise.resolve({
      step: {
        kind: "form",
        fields: [
          { name: "username", label: "USPS username", type: "text" },
          { name: "password", label: "Password", type: "password" }
        ]
      },
      state: null
    }),
    async continue(context, rawState, input) {
      if (rawState === null) {
        const username = (input["username"] ?? "").trim();
        const server2 = await context.http.request(new URL(`${INFORMED.am}/json/serverinfo/*`), {
          headers: { accept: "application/json" }
        });
        if (server2.status !== 200) {
          throw new TransientError(`USPS's sign-in answered HTTP ${server2.status}.`);
        }
        const info = asObject2(parseJsonBody2(server2.body));
        const realm = (text(info["realm"]) ?? "/alpha").replace(/^\/+|\/+$/g, "");
        const state2 = {
          endpoint: `${INFORMED.am}/json/realms/root/realms/${realm}/authenticate`,
          cookieName: text(info["cookieName"]) ?? "iPlanetDirectoryPro",
          // Stable per account: a new device on every sign-in invites extra verification.
          deviceId: createHash2("sha256").update(`open-parcels:usps:${username}`).digest("hex").slice(0, 32),
          payload: {},
          pending: -1,
          answered: [],
          challenges: 0
        };
        return settle(context, state2, { username, password: input["password"] ?? "" });
      }
      const state = journeyState(rawState);
      if (state.challenges >= MAX_CHALLENGES) {
        throw new SignInRejectedError("USPS keeps asking; start the sign-in again.");
      }
      const payload = structuredClone(state.payload);
      const callback = callbacksOf(payload)[state.pending];
      if (callback === void 0) {
        throw new UnexpectedResponseError("The stored USPS question is gone.");
      }
      answer(callback, input);
      const answered = [...state.answered, state.pending];
      const next = fill(payload, answered, state.deviceId, null);
      const moved = { ...state, payload, answered, challenges: state.challenges + 1 };
      if (next !== null) {
        return { step: stepFor(payload, next), state: { ...moved, pending: next } };
      }
      return settle(context, moved, null);
    },
    async poll(context, rawState) {
      return settle(context, journeyState(rawState), null);
    }
  };
}

// providers/usps/check-digits.ts
var FORMATS = [
  // USPS 20
  {
    pattern: /^(?<SerialNumber>(?<ServiceType>([0-9]){2})(?<ShipperId>([0-9]){9})(?<PackageId>([0-9]){8}))(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false
    }
  },
  // USPS IMpb N
  {
    pattern: /^((?<RoutingApplicationId>420)(?<DestinationZip>([0-9]){5}(?=([0-9]){22}(?![0-9])|([0-9]){26}(?![0-9])))(?<DestinationZipPlus4>([0-9]){4}(?=([0-9]){22}(?![0-9])))?)?(?<SerialNumber>(?<ApplicationIdentifier>94)(?<ServiceType>([0-9]){3})(?=9([0-9]){8}(([0-9]){15}|([0-9]){11}|([0-9]){7})[0-9](?![0-9])|[0-8]([0-9]){5}(([0-9]){14}|([0-9]){10})[0-9](?![0-9]))(?<ShipperId>9([0-9]){8}|[0-8]([0-9]){5})(?<PackageId>([0-9]){15}|([0-9]){14}|([0-9]){11}|([0-9]){10}|([0-9]){7}))(?<CheckDigit>[0-9])$/u,
    checksum: { name: "mod10", modulo: 10, evens_multiplier: 3, odds_multiplier: 1, reverse: true }
  },
  // USPS Legacy
  {
    pattern: /^(?:(?<RoutingApplicationId>420)(?<DestinationZip>([0-9]){5})(?<DestinationZipPlus4>([0-9]){4})?)?(?<SerialNumber>(?<ApplicationIdentifier>91)?(?<ServiceType>([0-9]){2})(?<ShipperId>([0-9]){9})(?<PackageId>([0-9]){8}))(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false
    },
    prepend: { when: /^(?!9\s*1).+/u, digits: "91" }
  },
  // USPS IMpb C
  {
    pattern: /^(?:(?<RoutingApplicationId>420)(?<DestinationZip>([0-9]){5})(?<DestinationZipPlus4>([0-9]){4}(?=([0-9]){22}(?![0-9])))?)?(?<SerialNumber>(?<ApplicationIdentifier>92(?=([0-9]){3}9)|93(?=([0-9]){3}[0-8])|95)(?<ServiceType>([0-9]){3})(?=9([0-9]){8}(([0-9]){11}|([0-9]){7})[0-9](?![0-9])|[0-8]([0-9]){5}(([0-9]){14}|([0-9]){10})[0-9](?![0-9]))(?<ShipperId>9([0-9]){8}|[0-8]([0-9]){5})(?<PackageId>([0-9]){14}|([0-9]){11}|([0-9]){10}|([0-9]){7}))(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false
    }
  },
  // S10 (US)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>US)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/usps/index.ts
var LOCAL_TIME = { naive: { zone: "America/New_York" }, epoch: "ms" };
var CARRIER_ID = "usps";
function mapUsps(value) {
  if (value === null) {
    return null;
  }
  const folded = value.trim().toLowerCase();
  return ruleStatus2(CARRIER_ID, folded);
}
var BARCODE_PATTERN = carrierPattern2("usps");
var configSchema = z4.looseObject({
  /** Where the Informed Delivery addresses are; their package times carry no zone. */
  timeZone: z4.string().refine(isTimeZone2, "Not a known time zone.").optional().meta({ title: "Time zone" })
});
var secretSchema = z4.object({
  consumerKey: z4.string().min(1).optional().meta({ title: "Consumer key" }),
  consumerSecret: z4.string().min(1).optional().meta({ title: "Consumer secret" }),
  informed: z4.object({
    refreshToken: z4.string().min(1).meta({ title: "Refresh token" }),
    addresses: z4.array(z4.string().regex(/^\d{11}$/)).meta({ title: "Addresses" })
  }).optional().meta({ title: "Informed Delivery" })
});
function history(raw) {
  const events = [];
  for (const event of objects2(raw["trackingEvents"])) {
    const at = isoTime2(event["eventTimestamp"], LOCAL_TIME);
    const kind = text(event["eventType"]) ?? text(event["statusCategory"]);
    const rawStatus = text(event["eventCode"]) ?? kind;
    if (at !== null && rawStatus !== null) {
      events.push({ at, status: mapUsps(kind), rawStatus, location: null });
    }
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function uspsSnapshot(raw, barcode, report) {
  const category = text(raw["statusCategory"]) ?? text(raw["status"]);
  const status = mapUsps(category);
  if (category !== null && status === null) {
    report(category);
  }
  const events = history(raw);
  const delivered = status === "delivered";
  const code = text(raw["trackingNumber"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: text(raw["status"]) ?? category,
    delivered,
    deliveredAt: delivered ? events.find((event) => event.status === "delivered")?.at ?? null : null,
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl2(CARRIER_ID, code),
    history: events,
    raw
  });
}
async function track(context, barcodes) {
  const { consumerKey, consumerSecret } = context.secret;
  if (consumerKey === void 0 || consumerSecret === void 0) {
    throw new SignInRejectedError("Enter a USPS consumer key pair for tracking.");
  }
  const client = new UspsClient(
    context.http,
    context.session,
    { consumerKey, consumerSecret },
    () => context.clock.now().getTime(),
    context.logger
  );
  const report = (value) => {
    context.reportUnknown("status_category", value);
  };
  return await trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await client.parcel(barcode);
    return raw === null ? null : uspsSnapshot(raw, barcode, report);
  });
}
var usps = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  emailRules: USPS_EMAIL_RULES,
  configSchema,
  secretSchema,
  signIn: [informedSignIn(), { type: "api_key", kinds: ["tracking"] }],
  http: {
    limits: {
      [API_HOST]: { intervalMs: 4e3, burst: 2 },
      [INFORMED_API_HOST]: { intervalMs: 6e3, burst: 2 },
      "verified.usps.com": { intervalMs: 3e3, burst: 3 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track,
  async fetchAccount(context) {
    const informed = context.secret.informed;
    if (informed === void 0) {
      throw new SignInRejectedError("Sign in to USPS Informed Delivery first.");
    }
    return fetchInformed(context, { informed }, context.config.timeZone ?? "America/New_York");
  }
});

// usps.entry.ts
var values = Object.values(usps_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/usps/index.ts must export one provider");
}
var usps_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  usps_entry_default as default
};
