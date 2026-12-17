// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/mondial_relay/index.ts
var mondial_relay_exports = {};
__export(mondial_relay_exports, {
  mondialRelay: () => mondialRelay
});
import { z as z2 } from "zod";
import {
  carrierKey as carrierKey2,
  defineCarrier,
  InvalidConfigError,
  recipientPostcode,
  SignInRejectedError as SignInRejectedError2,
  postcodeSchema,
  trackEach
} from "open-parcels/provider";

// providers/mondial_relay/account.ts
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  asArray as asList,
  asObject,
  BoundSession,
  carrierKey,
  isObject,
  isoTime as isoTime2,
  num,
  oauthToken,
  parseJsonBody,
  pastedRedirect,
  ruleStatus as ruleStatus2,
  SignInRejectedError,
  snapshot,
  TransientError,
  UnexpectedResponseError,
  unknownReporter,
  text
} from "open-parcels/provider";

// providers/mondial_relay/shared.ts
import { isoTime, ruleStatus } from "open-parcels/provider";
var CARRIER_ID = "mondial_relay";
var TRACKING_HOST = "www.mondialrelay.be";
var PAGE_URL = `https://${TRACKING_HOST}/nl-be/shipment-tracking`;
var API_URL = `https://${TRACKING_HOST}/api/tracking`;
var CARRIER_TZ = "Europe/Paris";
var PICKUP_POINT_MODE = "24R";
var STEP_AVAILABLE = 4;
var STEP_DELIVERED = 5;
var HISTORY_LIMIT = 20;
function stepStatus(step) {
  return ruleStatus(CARRIER_ID, `step:${String(step)}`);
}
var ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?/;
function parseTime(value, zone) {
  if (typeof value !== "string" || !ISO_PATTERN.test(value)) {
    return null;
  }
  const iso = isoTime(value, {
    naive: zone === null ? "utc" : { zone },
    dateOnly: false,
    keepFraction: true
  });
  return iso === null ? null : Date.parse(iso);
}
function isoAt(ms) {
  return ms === null ? null : new Date(ms).toISOString();
}

// providers/mondial_relay/account.ts
var ACCOUNT_HOST = "account.inpost-group.com";
var BFF_HOST = "mobile-app-bff.mondialrelay.app";
var REDIRECT_URI = `https://${ACCOUNT_HOST}/callback`;
var PAGE_SIZE = 20;
var MAX_PAGES = 25;
var MARGIN_MS = 6e4;
var TRACING_TIME = { naive: { zone: "Europe/Paris" }, epoch: "auto" };
var MARKET_LANGUAGES = {
  FR: "fr-FR",
  BE: "fr-BE",
  NL: "nl-NL",
  ES: "es-ES",
  PT: "pt-PT"
};
var clientId = () => carrierKey(CARRIER_ID, "account_client_id");
function signatureHeaders(now, nonce = randomUUID()) {
  const stamp = String(Math.floor(now.getTime() / 1e3));
  const inner = createHash("sha256").update(`${carrierKey(CARRIER_ID, "account_signing_value")}${nonce}${stamp}`).digest("hex");
  return {
    "X-MR-Param1": nonce,
    "X-MR-Param2": stamp,
    "X-MR-API-KEY": createHash("sha256").update(inner).digest("hex")
  };
}
async function postToken(http, form) {
  const tokens = await oauthToken(http, new URL(`https://${ACCOUNT_HOST}/oauth2/token`), {
    carrier: "Mondial Relay's token endpoint",
    grant: { client_id: clientId(), ...form },
    refusedMessage: "The Mondial Relay sign-in was refused."
  });
  return {
    access: tokens.accessToken,
    refresh: tokens.refreshToken,
    lifetimeMs: tokens.expiresInMs ?? 9e5
  };
}
var flowState = z.object({ verifier: z.string(), state: z.string() });
function accountSignIn() {
  return pastedRedirect({
    id: "account",
    label: "Mondial Relay account (sign in in your browser)",
    kinds: ["account"],
    start: (context) => {
      const market = context.config.market ?? "FR";
      const verifier = randomBytes(48).toString("base64url");
      const state = randomBytes(24).toString("base64url");
      const url = new URL(`https://${ACCOUNT_HOST}/oauth2/authorize`);
      url.search = new URLSearchParams({
        response_type: "code",
        client_id: clientId(),
        redirect_uri: REDIRECT_URI,
        scope: "openid",
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
        state,
        nonce: randomBytes(24).toString("base64url"),
        response_mode: "query",
        brand: "mr",
        lang: MARKET_LANGUAGES[market] ?? "fr-FR",
        supported_markets: market
      }).toString();
      return Promise.resolve({ url: url.toString(), state: { verifier, state } });
    },
    finish: async (context, raw, pasted) => {
      const expected = flowState.parse(raw);
      const trimmed = pasted.trim();
      const url = URL.canParse(trimmed) ? new URL(trimmed) : null;
      if (url === null || `${url.origin}${url.pathname}` !== REDIRECT_URI) {
        throw new SignInRejectedError(`The pasted address does not start with ${REDIRECT_URI}.`);
      }
      const code = url.searchParams.get("code");
      if (code === null || url.searchParams.get("state") !== expected.state) {
        throw new SignInRejectedError("The pasted address does not belong to this sign-in.");
      }
      const tokens = await postToken(context.http, {
        grant_type: "authorization_code",
        redirect_uri: REDIRECT_URI,
        code_verifier: expected.verifier,
        code
      });
      if (tokens.refresh === null) {
        throw new UnexpectedResponseError("Mondial Relay granted no offline access.");
      }
      return { refreshToken: tokens.refresh, deviceId: randomUUID() };
    }
  });
}
var storedSchema = z.object({
  refreshToken: z.string().min(1),
  accessToken: z.string().nullable(),
  expiresAt: z.number()
});
var Backend = class {
  constructor(context, secret) {
    this.context = context;
    this.secret = secret;
    this.#session = new BoundSession(context.session, storedSchema, secret.refreshToken);
    this.#stored = this.#session.load() ?? {
      refreshToken: secret.refreshToken,
      accessToken: null,
      expiresAt: 0
    };
  }
  context;
  secret;
  #session;
  #stored;
  #renewed = false;
  async #renew() {
    if (this.#renewed) {
      throw new SignInRejectedError("Mondial Relay refused a freshly renewed session.");
    }
    this.#renewed = true;
    const tokens = await postToken(this.context.http, {
      grant_type: "refresh_token",
      refresh_token: this.#stored.refreshToken
    });
    this.#stored = {
      ...this.#stored,
      refreshToken: tokens.refresh ?? this.#stored.refreshToken,
      accessToken: tokens.access,
      expiresAt: this.context.clock.now().getTime() + tokens.lifetimeMs
    };
    await this.#session.save(this.#stored);
    return tokens.access;
  }
  async get(path, query) {
    const url = new URL(`https://${BFF_HOST}/api/${path}`);
    url.search = new URLSearchParams(query).toString();
    const send = async (token) => this.context.http.request(url, {
      headers: {
        accept: "application/json",
        authorization: `Bearer ${token}`,
        "user-agent": carrierKey(CARRIER_ID, "account_user_agent"),
        "device-uid": this.secret.deviceId,
        "accept-language": "en",
        "X-OriginApp": "MR",
        ...signatureHeaders(this.context.clock.now())
      }
    });
    const { accessToken, expiresAt } = this.#stored;
    const fresh = accessToken !== null && this.context.clock.now().getTime() < expiresAt - MARGIN_MS;
    let response = await send(fresh ? accessToken : await this.#renew());
    if (response.status === 401 && !this.#renewed) {
      response = await send(await this.#renew());
    }
    if (response.status === 401) {
      throw new SignInRejectedError("Mondial Relay refused a freshly renewed session.");
    }
    if (response.status === 403) {
      throw new TransientError("Mondial Relay refused the request signature.");
    }
    if (response.status !== 200) {
      throw new TransientError(`Mondial Relay ${path} answered HTTP ${response.status}.`);
    }
    const payload = parseJsonBody(response.body);
    if (!isObject(payload) || !Array.isArray(payload["list"])) {
      throw new UnexpectedResponseError(`Mondial Relay ${path} answered without a list.`);
    }
    return payload;
  }
  async list(path) {
    const items = [];
    for (let page = 0; ; page += 1) {
      const envelope = await this.get(path, {
        pageIndex: String(page),
        pageSize: String(PAGE_SIZE)
      });
      items.push(...asList(envelope["list"]).filter(isObject));
      const total = num(envelope["totalPages"]);
      if (total === null || !Number.isInteger(total) || total < 0) {
        throw new UnexpectedResponseError(`Mondial Relay ${path} answered without a page count.`);
      }
      if (total > MAX_PAGES) {
        throw new UnexpectedResponseError(
          `Mondial Relay ${path} has ${total} pages, more than the ${MAX_PAGES} read.`
        );
      }
      if (page >= total - 1) {
        return items;
      }
    }
  }
};
function accountSnapshot(raw, direction, report) {
  const expedition = asObject(raw["expedition"]);
  const barcode = text(expedition["shipmentId"]) ?? text(expedition["tracingCode"]);
  if (barcode === null) {
    return null;
  }
  const step = text(expedition["stepSection"]);
  let status = step === null ? null : ruleStatus2(CARRIER_ID, `section:${step}`, () => {
    report(step);
  });
  const delivered = status === "delivered";
  if (!delivered && expedition["hasProblem"] === true) {
    status = "problem";
  }
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    direction,
    status,
    rawStatus: step,
    delivered,
    // The app's dates may come without an offset; they are the markets' local (Paris) time.
    deliveredAt: delivered ? isoTime2(expedition["tracingDate"], TRACING_TIME) : null,
    sender: text(expedition["brandLabel"]),
    raw: { expedition: { stepSection: step, hasProblem: expedition["hasProblem"] ?? null } }
  });
}
async function fetchAccountParcels(context, secret) {
  const backend = new Backend(context, secret);
  const report = unknownReporter(context, "step");
  const snapshots = [];
  let complete = true;
  for (const [path, direction] of [
    ["parcels-list-received", "receiving"],
    ["parcels-list-shipped", "sending"]
  ]) {
    const seen = /* @__PURE__ */ new Set();
    for (const item of await backend.list(path)) {
      const uid = text(asObject(item["expedition"])["shipmentUid"]);
      if (uid !== null && seen.has(uid)) {
        continue;
      }
      if (uid !== null) {
        seen.add(uid);
      }
      const parcel = accountSnapshot(item, direction, report);
      if (parcel === null) {
        complete = false;
      } else {
        snapshots.push(parcel);
      }
    }
  }
  return { snapshots, complete };
}

// providers/mondial_relay/snapshot.ts
import {
  asObject as asObject2,
  localDay,
  rulesTrackingUrl,
  snapshot as snapshot2,
  text as text2
} from "open-parcels/provider";
var str = (value) => text2(value, { numbers: false });
function reachedSteps(expedition, report) {
  const steps = asObject2(expedition["SuiviParEtapes"]);
  const reached = [];
  for (const [key, value] of Object.entries(steps)) {
    const mark = asObject2(asObject2(value)["Evenement"]);
    if (Object.keys(mark).length === 0) {
      continue;
    }
    const number = Number(key);
    if (!Number.isInteger(number)) {
      report.step(key);
      continue;
    }
    reached.push({ number, key, at: parseTime(mark["Date"], CARRIER_TZ), date: mark["Date"] });
  }
  return reached.sort((a, b) => b.number - a.number);
}
function stepStatus2(number, pickup) {
  const status = stepStatus(number);
  return status === "at_pickup_point" && !pickup ? "in_transit" : status;
}
function pickupPoint(expedition, reached) {
  const events = Array.isArray(expedition["Evenements"]) ? expedition["Evenements"] : [];
  for (const wanted of [STEP_DELIVERED, STEP_AVAILABLE]) {
    const date = reached.find((step) => step.number === wanted)?.date;
    if (typeof date !== "string") {
      continue;
    }
    const match = events.map(asObject2).find((event) => event["Date"] === date);
    const name = str(asObject2(asObject2(match?.["DetailPointRelais"])["Adresse"])["Libelle"]);
    if (name !== null) {
      return name;
    }
  }
  return null;
}
function plannedWindow(expedition) {
  const estimate = parseTime(expedition["EstimatedDeliveryDate"], null);
  if (estimate === null || new Date(estimate).getUTCFullYear() <= 1) {
    return { from: null, to: null };
  }
  const day = localDay(new Date(estimate).toISOString(), CARRIER_TZ);
  return { from: day?.from ?? null, to: day?.to ?? null };
}
function history(expedition, reached, pickup) {
  const marks = reached.map((step) => ({ at: step.at, status: stepStatus2(step.number, pickup) })).filter((mark) => mark.at !== null && mark.status !== null).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  const events = Array.isArray(expedition["Evenements"]) ? expedition["Evenements"] : [];
  const result = [];
  for (const entry of events.map(asObject2)) {
    const ms = parseTime(entry["Date"], CARRIER_TZ);
    const rawStatus = str(entry["Libelle"]);
    if (ms === null || rawStatus === null) {
      continue;
    }
    const status = marks.filter((mark) => (mark.at ?? 0) <= ms).at(-1)?.status ?? null;
    result.push({
      ms,
      event: { at: new Date(ms).toISOString(), status, rawStatus, location: null }
    });
  }
  return result.sort((a, b) => b.ms - a.ms).slice(0, HISTORY_LIMIT).map((item) => item.event);
}
function publicUrl(expedition) {
  const number = str(expedition["Numero"]) ?? (typeof expedition["Numero"] === "number" ? String(expedition["Numero"]) : null);
  const brand = str(expedition["Enseigne"]);
  if (number === null || brand === null || brand.length < 2) {
    return null;
  }
  return rulesTrackingUrl(CARRIER_ID, number, void 0, { brand: brand.slice(0, 2) });
}
function trackingSnapshot(expedition, barcode, report) {
  const reached = reachedSteps(expedition, report);
  for (const step of reached) {
    if (stepStatus(step.number) === null) {
      report.step(step.key);
    }
  }
  const mode = str(expedition["DeliveryMode"]);
  const pickup = mode === PICKUP_POINT_MODE;
  if (!pickup) {
    report.deliveryMode(mode ?? "none");
  }
  const current = reached.find((step) => stepStatus(step.number) !== null);
  const status = current === void 0 ? null : stepStatus2(current.number, pickup);
  const delivered = status === "delivered";
  const window = plannedWindow(expedition);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: reached[0]?.key ?? null,
    delivered,
    deliveredAt: delivered ? isoAt(current?.at ?? null) : null,
    expectedFrom: delivered ? null : window.from,
    expectedTo: delivered ? null : window.to,
    pickup,
    pickupPoint: pickup ? pickupPoint(expedition, reached) : null,
    url: publicUrl(expedition),
    // The merchant's code is the only sender the response carries.
    sender: str(expedition["Enseigne"]),
    history: history(expedition, reached, pickup),
    raw: expedition
  });
}

// providers/mondial_relay/tracking.ts
import {
  carrierPattern,
  CookieJar,
  isObject as isObject2,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError2,
  readObject
} from "open-parcels/provider";
var BARCODE_PATTERN = carrierPattern("mondial_relay");
var POSTCODE_PATTERN = /^[A-Z0-9 -]{3,10}$/i;
var TOKEN_PATTERN = /id="tracking"[^>]*\btoken="([^"]+:[^"]+)"/;
function isPlausibleBarcode(barcode) {
  return BARCODE_PATTERN.test(barcode);
}
function isPlausiblePostcode(postcode) {
  return POSTCODE_PATTERN.test(postcode);
}
function checkStatus(response, what) {
  if (response.status === 403) {
    throw new UnexpectedResponseError2(`Mondial Relay refused the ${what} (HTTP 403).`);
  }
  if (response.status !== 200) {
    throw new TransientError2(`Mondial Relay ${what} answered HTTP ${response.status}.`);
  }
}
var TrackingRun = class _TrackingRun {
  constructor(http, jar, headers) {
    this.http = http;
    this.jar = jar;
    this.headers = headers;
  }
  http;
  jar;
  headers;
  static async open(http) {
    const jar = new CookieJar();
    const response = await http.request(new URL(PAGE_URL), {
      jar,
      headers: { accept: "text/html" }
    });
    checkStatus(response, "tracking page");
    const token = TOKEN_PATTERN.exec(response.body)?.[1];
    if (token === void 0) {
      throw new UnexpectedResponseError2("The Mondial Relay tracking page lacks its request value.");
    }
    return new _TrackingRun(http, jar, {
      accept: "application/json",
      referer: PAGE_URL,
      requestverificationtoken: token
    });
  }
  /**
   * The shipment for code + recipient postcode, or null when there is none. The brand stays empty
   * on purpose: a number is only unique per merchant, and the postcode picks the right parcel.
   */
  async lookUp(barcode, postcode) {
    const url = new URL(API_URL);
    url.search = new URLSearchParams({
      shipment: barcode,
      postcode,
      brand: "",
      codePays: ""
    }).toString();
    const response = await this.http.request(url, { jar: this.jar, headers: this.headers });
    checkStatus(response, "tracking lookup");
    const body = readObject(response, "Mondial Relay tracking");
    const expedition = body["Expedition"];
    if (isObject2(expedition)) {
      return expedition;
    }
    if ((expedition === null || expedition === void 0) && Array.isArray(body["status"])) {
      return null;
    }
    throw new UnexpectedResponseError2("Mondial Relay tracking answered with an unknown shape.");
  }
};

// providers/mondial_relay/index.ts
var configSchema = z2.looseObject({
  /** Renamed from `postcode` (OP-115); migration 0036 moved stored settings over. */
  postalCode: postcodeSchema({ pattern: /^[\s\S]{3,10}$/ }).optional().meta({ title: "Postcode" }),
  market: z2.enum(["FR", "BE", "NL", "ES", "PT"]).optional().meta({ title: "Market" })
});
var secretSchema = z2.object({
  refreshToken: z2.string().min(1).meta({ title: "Refresh token" }),
  deviceId: z2.string().min(1).meta({ title: "Device ID" })
}).nullable();
async function track(context, barcodes) {
  const wanted = barcodes.filter(isPlausibleBarcode);
  if (wanted.length === 0) {
    return { snapshots: [], complete: false };
  }
  const postcode = recipientPostcode(context, context.config.postalCode, "Mondial Relay");
  if (!isPlausiblePostcode(postcode)) {
    throw new InvalidConfigError("Mondial Relay's tracking needs the recipient's postcode.");
  }
  const report = {
    step: (key) => {
      context.reportUnknown("step", key);
    },
    deliveryMode: (mode) => {
      context.reportUnknown("delivery_mode", mode);
    }
  };
  const run = await TrackingRun.open(context.http);
  return trackEach(wanted, BARCODE_PATTERN, async (barcode) => {
    const expedition = await run.lookUp(barcode, postcode);
    return expedition === null ? null : trackingSnapshot(expedition, barcode, report);
  });
}
var mondialRelay = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: [accountSignIn(), { type: "none", kinds: ["tracking"] }],
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 5e3, burst: 2 },
      [ACCOUNT_HOST]: { intervalMs: 1e4, burst: 2 },
      [BFF_HOST]: { intervalMs: 4e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    },
    userAgent: {
      value: carrierKey2(CARRIER_ID, "browser_user_agent"),
      reason: "The public tracking page refuses requests that do not look like a browser."
    }
  },
  track,
  async fetchAccount(context) {
    if (context.secret === null) {
      throw new SignInRejectedError2("Sign in to your Mondial Relay account first.");
    }
    return fetchAccountParcels(context, context.secret);
  }
});

// mondial_relay.entry.ts
var values = Object.values(mondial_relay_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/mondial_relay/index.ts must export one provider");
}
var mondial_relay_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  mondial_relay_entry_default as default
};
