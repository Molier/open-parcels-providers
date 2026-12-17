// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/swiss_post/index.ts
var swiss_post_exports = {};
__export(swiss_post_exports, {
  resetWordingCache: () => resetWordingCache,
  swissPost: () => swissPost
});
import { z as z2 } from "zod";
import {
  carrierPattern,
  asObject as asObject4,
  defineCarrier,
  RateLimitedError,
  SignInRejectedError as SignInRejectedError2,
  readJson as readJson2,
  trackEach
} from "open-parcels/provider";

// providers/swiss_post/account.ts
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  asObject as asObject2,
  BoundSession,
  carrierKey,
  isOAuthRefusal,
  isObject,
  isoTime as isoTime2,
  mayHaveMorePages,
  num,
  parseJsonBody,
  pastedRedirect,
  requiredList,
  ruleStatus as ruleStatus2,
  SignInRejectedError,
  snapshot as snapshot2,
  TransientError,
  UnexpectedResponseError,
  unknownReporter,
  text as text2,
  rulesTrackingUrl as rulesTrackingUrl2
} from "open-parcels/provider";

// providers/swiss_post/parse.ts
import {
  ruleStatus,
  asObject,
  isoTime,
  snapshot,
  text,
  weightKg,
  rulesTrackingUrl
} from "open-parcels/provider";
var LOCAL_TIME = { naive: { zone: "Europe/Zurich" }, epoch: "ms" };
var CARRIER_ID = "swiss_post";
var DIRECTIONS = ["*", "INLAND", "IMPORT", "EXPORT"];
function eventWording(texts, event) {
  const parts = (text(event["eventCode"]) ?? "").split(".");
  const [kind, , product, number] = parts;
  if (parts.length < 4 || kind === void 0 || product === void 0 || number === void 0) {
    return null;
  }
  const detail = [text(event["subEventDetailCode"]), text(event["subEventId"])].filter(
    (part) => part !== null
  );
  const suffixes = detail.length > 0 ? [`.${detail.join(".")}`, ""] : [""];
  const keys = [product, "ALL_PROD", "*"].flatMap(
    (candidate) => suffixes.flatMap(
      (suffix) => DIRECTIONS.map((direction) => `${kind}.*.${candidate}.${number}.${direction}${suffix}`)
    )
  );
  for (const key of keys) {
    const wording = texts.get(key);
    if (wording !== void 0 && wording !== "") {
      return wording;
    }
  }
  return null;
}
function history(events2, texts) {
  const result = [];
  for (const event of events2) {
    const at = isoTime(event["timestamp"], LOCAL_TIME);
    const rawStatus = eventWording(texts, event) ?? text(event["eventCode"]);
    if (at !== null && rawStatus !== null) {
      result.push({ at, status: null, rawStatus, location: null });
    }
  }
  return result.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function window(raw) {
  const range = asObject(raw["deliveryRange"]);
  const from = isoTime(range["start"], LOCAL_TIME) ?? isoTime(raw["calculatedDeliveryDate"], LOCAL_TIME);
  const to = isoTime(range["end"], LOCAL_TIME);
  return { from, to: to === from ? null : to };
}
function receiver(raw) {
  const addressee = asObject(raw["addressee"]);
  const place = [text(addressee["zip"]), text(addressee["city"])].filter((p) => p !== null);
  return place.length === 0 ? null : place.join(" ");
}
function readWeight(raw) {
  const grams = asObject(raw["physicalProperties"])["weight"];
  return typeof grams === "number" ? weightKg(Math.round(grams), "g", { positive: false }) : null;
}
function shipmentSnapshot(raw, events2, texts, report) {
  const code = text(raw["globalStatus"]);
  const status = ruleStatus(CARRIER_ID, code);
  if (code !== null && status === null) {
    report(code);
  }
  const delivered = raw["delivered"] === true || status === "delivered";
  const { from, to } = window(raw);
  const officeZip = text(raw["deliveryPostOfficeZip"]);
  const pickup = !delivered && (officeZip !== null || text(raw["avis"]) !== null);
  const barcode = text(raw["shipmentNumber"]) ?? "";
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(raw["status"]) ?? code,
    delivered,
    deliveredAt: delivered ? isoTime(raw["deliveryDate"], LOCAL_TIME) : null,
    expectedFrom: delivered ? null : from,
    expectedTo: delivered ? null : to,
    pickup,
    pickupPoint: pickup ? officeZip : null,
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    sender: text(raw["sender"]),
    receiver: receiver(raw),
    weightKg: readWeight(raw),
    history: history(events2, texts),
    raw
  });
}

// providers/swiss_post/account.ts
var LOGIN_HOST = "login.swissid.ch";
var APP_HOST = "app.post.ch";
var REDIRECT_URI = `https://${APP_HOST}/mainapp/auth/callback`;
var SCOPE = "openid profile email address phone";
var MARGIN_MS = 12e4;
var clientId = () => carrierKey(CARRIER_ID, "app_client_id");
async function postToken(http, form) {
  const response = await http.request(new URL(`https://${LOGIN_HOST}/idp/oauth2/access_token`), {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({ client_id: clientId(), ...form })
  });
  if (isOAuthRefusal(response)) {
    throw new SignInRejectedError("SwissID refused the sign-in; sign in again.");
  }
  if (response.status === 400 || response.status === 401) {
    throw new UnexpectedResponseError(
      `SwissID's token endpoint answered HTTP ${response.status} without an OAuth error.`
    );
  }
  if (response.status !== 200) {
    throw new TransientError(`SwissID's token endpoint answered HTTP ${response.status}.`);
  }
  const body = asObject2(parseJsonBody(response.body));
  const idToken = text2(body["id_token"]);
  const refresh = text2(body["refresh_token"]);
  if (idToken === null || refresh === null) {
    throw new UnexpectedResponseError("SwissID's token answer is missing a token.");
  }
  return { idToken, refresh };
}
function expiresAt(jwt) {
  const claims = asObject2(
    parseJsonBody(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString())
  );
  return (num(claims["exp"]) ?? 0) * 1e3;
}
var flowState = z.object({ verifier: z.string(), state: z.string() });
function accountSignIn() {
  return pastedRedirect({
    id: "account",
    label: "Swiss Post account (SwissID, in your browser)",
    kinds: ["account"],
    start: () => {
      const verifier = randomBytes(48).toString("base64url");
      const state = randomBytes(24).toString("base64url");
      const url = new URL(`https://${LOGIN_HOST}/idp/oauth2/authorize`);
      url.search = new URLSearchParams({
        response_type: "code",
        client_id: clientId(),
        redirect_uri: REDIRECT_URI,
        scope: SCOPE,
        state,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
        prompt: "login"
      }).toString();
      return Promise.resolve({ url: url.toString(), state: { verifier, state } });
    },
    finish: async (context, raw, pasted) => {
      const expected = flowState.parse(raw);
      const value = pasted.trim();
      const url = URL.canParse(value) ? new URL(value) : null;
      const code = url?.searchParams.get("code") ?? null;
      if (url === null || `${url.origin}${url.pathname}` !== REDIRECT_URI || code === null || url.searchParams.get("state") !== expected.state) {
        throw new SignInRejectedError("The pasted address is not this sign-in's callback.");
      }
      const tokens = await postToken(context.http, {
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        code_verifier: expected.verifier
      });
      return { refreshToken: tokens.refresh, deviceId: randomUUID() };
    }
  });
}
var storedSchema = z.object({
  refreshToken: z.string().min(1),
  idToken: z.string().nullable()
});
async function overview(context, secret) {
  const session = new BoundSession(context.session, storedSchema, secret.refreshToken);
  let stored = session.load() ?? { refreshToken: secret.refreshToken, idToken: null };
  const renew = async () => {
    const tokens = await postToken(context.http, {
      grant_type: "refresh_token",
      refresh_token: stored.refreshToken,
      scope: SCOPE
    });
    stored = { refreshToken: tokens.refresh, idToken: tokens.idToken };
    await session.save(stored);
    return tokens.idToken;
  };
  const send = async (token) => context.http.request(new URL(`https://${APP_HOST}/mobserv/v1/mailpiece/tracking/overview`), {
    headers: {
      authorization: `Bearer ${token}`,
      "x-device-id": secret.deviceId,
      accept: "application/json"
    }
  });
  const current = stored.idToken;
  const fresh = current !== null && context.clock.now().getTime() < expiresAt(current) - MARGIN_MS;
  let response = await send(fresh ? current : await renew());
  if ((response.status === 401 || response.status === 403) && fresh) {
    response = await send(await renew());
  }
  if (response.status === 401) {
    throw new SignInRejectedError("Swiss Post refused a freshly renewed session.");
  }
  if (response.status !== 200) {
    throw new TransientError(`Swiss Post's inbox answered HTTP ${response.status}.`);
  }
  const payload = parseJsonBody(response.body);
  if (!isObject(payload)) {
    throw new UnexpectedResponseError("Swiss Post's inbox answered without a JSON object.");
  }
  return payload;
}
var epochTime = (value) => isoTime2(value, { naive: "utc", epoch: "ms" });
function accountSnapshot(raw, report) {
  const barcode = text2(raw["mailpieceId"]);
  if (barcode === null || text2(raw["mailpieceType"])?.toUpperCase() === "LETTER") {
    return null;
  }
  const code = text2(raw["mailpieceStatusType"]);
  const status = code === null ? null : ruleStatus2(CARRIER_ID, `account:${code}`, () => {
    report(code);
  });
  const delivered = status === "delivered";
  const pickup = status === "at_pickup_point";
  const address = asObject2(raw["deliveryAddress"]);
  const range = asObject2(address["timeRange"]);
  const from = epochTime(range["from"]);
  const to = epochTime(range["to"]);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    direction: raw["userIsSender"] === true ? "sending" : "receiving",
    status,
    rawStatus: code,
    delivered,
    deliveredAt: delivered ? epochTime(raw["statusTimestamp"]) : null,
    expectedFrom: delivered || pickup ? null : from,
    expectedTo: delivered || pickup || to === from ? null : to,
    pickup,
    pickupPoint: pickup ? text2(asObject2(address["pickupOffice"])["name"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    sender: text2(raw["summaryDescription"]),
    raw: { mailpieceStatusType: code, userIsSender: raw["userIsSender"] ?? null }
  });
}
async function fetchSwissPostAccount(context, secret) {
  const payload = await overview(context, secret);
  const report = unknownReporter(context, "status_code");
  const entries = ["inProgress", "completed"].flatMap(
    (key) => requiredList(payload, key, "Swiss Post's inbox")
  );
  let complete = true;
  const snapshots = [];
  for (const entry of entries) {
    if (!isObject(entry)) {
      complete = false;
      continue;
    }
    const parcel = accountSnapshot(entry, report);
    if (parcel !== null) {
      snapshots.push(parcel);
    } else if (text2(entry["mailpieceType"])?.toUpperCase() !== "LETTER") {
      complete = false;
    }
  }
  return { snapshots, complete: complete && !mayHaveMorePages(payload, entries.length) };
}

// providers/swiss_post/session.ts
import {
  asObject as asObject3,
  readJson,
  restoreJar,
  serializeJar,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError2
} from "open-parcels/provider";
var LABEL = "Swiss Post";
var HOST = "service.post.ch";
var BASE = `https://${HOST}/ekp-web`;
var REFERER = `${BASE}/ui/`;
var TrackerSession = class _TrackerSession {
  constructor(http, jar) {
    this.http = http;
    this.jar = jar;
  }
  http;
  jar;
  #user = null;
  #csrf = null;
  static restore(http, store) {
    const saved = asObject3(store.load());
    const session = new _TrackerSession(http, restoreJar(saved["jar"]));
    session.#user = typeof saved["user"] === "string" ? saved["user"] : null;
    session.#csrf = typeof saved["csrf"] === "string" ? saved["csrf"] : null;
    return session;
  }
  async save(store) {
    await store.save({ jar: serializeJar(this.jar), user: this.#user, csrf: this.#csrf });
  }
  get(path, params = {}) {
    const url = new URL(`${BASE}${path}`);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    return this.http.request(url, {
      jar: this.jar,
      headers: { accept: "application/json", referer: REFERER }
    });
  }
  async #establish() {
    const response = await this.get("/api/user");
    if (response.status !== 200) {
      throw new TransientError2(`Swiss Post session handshake answered HTTP ${response.status}.`);
    }
    const user = asObject3(readJson(response, `${LABEL} session handshake`))["userIdentifier"];
    const csrf = response.headers.get("x-csrf-token");
    if (typeof user !== "string" || user === "" || csrf === null || csrf === "") {
      throw new UnexpectedResponseError2("Swiss Post session handshake lacked its id or token.");
    }
    this.#user = user;
    this.#csrf = csrf;
  }
  /** Registers the code in this session, then reads back what the session resolved. */
  async #lookUpOnce(code) {
    const user = this.#user ?? "";
    const url = new URL(`${BASE}/api/history`);
    url.searchParams.set("userId", user);
    const registration = await this.http.request(url, {
      method: "POST",
      jar: this.jar,
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        referer: REFERER,
        "x-csrf-token": this.#csrf ?? ""
      },
      body: JSON.stringify({ searchQuery: code })
    });
    if (registration.status === 403) {
      return "expired";
    }
    if (registration.status !== 200) {
      throw new TransientError2(`Swiss Post registration answered HTTP ${registration.status}.`);
    }
    const digest = asObject3(readJson(registration, `${LABEL} registration`))["hash"];
    if (typeof digest !== "string" || digest === "") {
      throw new UnexpectedResponseError2("Swiss Post registration returned no hash.");
    }
    const result = await this.get(`/api/history/not-included/${encodeURIComponent(digest)}`, {
      userId: user
    });
    if (result.status === 403) {
      return "expired";
    }
    if (result.status !== 200) {
      throw new TransientError2(`Swiss Post shipment answered HTTP ${result.status}.`);
    }
    const shipments = readJson(result, `${LABEL} shipment`);
    if (!Array.isArray(shipments)) {
      throw new UnexpectedResponseError2("Swiss Post shipment answer was not a list.");
    }
    return shipments;
  }
  /** The shipment list for one code; the session is set up or renewed (once) as needed. */
  async lookUp(code) {
    if (this.#user === null || this.#csrf === null) {
      await this.#establish();
    }
    const first = await this.#lookUpOnce(code);
    if (first !== "expired") {
      return first;
    }
    await this.#establish();
    const second = await this.#lookUpOnce(code);
    if (second === "expired") {
      throw new UnexpectedResponseError2("Swiss Post refused a fresh tracker session.");
    }
    return second;
  }
};

// providers/swiss_post/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // S10 (CH)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>CH)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/swiss_post/index.ts
var CODE_PATTERN = carrierPattern("swiss_post");
var TEXTS_TTL_MS = 24 * 60 * 60 * 1e3;
var configSchema = z2.looseObject({
  /** Fetch each parcel's event timeline too, one extra request per parcel. Default on. */
  eventHistory: z2.boolean().optional().meta({ title: "Event history" })
});
var secretSchema = z2.object({
  refreshToken: z2.string().min(1).meta({ title: "Refresh token" }),
  deviceId: z2.string().min(1).meta({ title: "Device ID" })
}).nullable();
var textCache = null;
async function wordingTable(session, now, logger) {
  if (textCache !== null && now - textCache.at < TEXTS_TTL_MS) {
    return textCache.texts;
  }
  const texts = /* @__PURE__ */ new Map();
  try {
    const response = await session.get("/core/rest/translations/en/shipment-text-messages");
    const section = response.status === 200 ? asObject4(readJson2(response, `${LABEL} wording`))["shipment-text--"] : null;
    for (const [key, value] of Object.entries(asObject4(section))) {
      if (typeof value === "string") {
        texts.set(key, value);
      }
    }
  } catch (error) {
    if (error instanceof RateLimitedError) {
      throw error;
    }
    logger.debug(
      { error: error instanceof Error ? error.name : "unknown" },
      "Swiss Post wording unavailable."
    );
  }
  textCache = { at: now, texts };
  return texts;
}
async function events(session, identity, logger) {
  try {
    const response = await session.get(`/api/shipment/id/${encodeURIComponent(identity)}/events`);
    const payload = response.status === 200 ? readJson2(response, `${LABEL} events`) : null;
    return Array.isArray(payload) ? payload.map(asObject4) : [];
  } catch (error) {
    if (error instanceof RateLimitedError) {
      throw error;
    }
    logger.debug(
      { error: error instanceof Error ? error.name : "unknown" },
      "Swiss Post events unavailable."
    );
    return [];
  }
}
async function track(context, barcodes) {
  const session = TrackerSession.restore(context.http, context.session);
  const withHistory = context.config.eventHistory !== false;
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  try {
    return await trackEach(barcodes, CODE_PATTERN, async (barcode) => {
      const first = (await session.lookUp(barcode))[0];
      if (typeof first !== "object" || first === null) {
        return null;
      }
      const raw = first;
      const identity = raw["identity"];
      const timeline = withHistory && typeof identity === "string" ? await events(session, identity, context.logger) : [];
      const texts = timeline.length > 0 ? await wordingTable(session, context.clock.now().getTime(), context.logger) : /* @__PURE__ */ new Map();
      return shipmentSnapshot(raw, timeline, texts, report);
    });
  } finally {
    await session.save(context.session);
  }
}
function resetWordingCache() {
  textCache = null;
}
var swissPost = defineCarrier({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: [accountSignIn(), { type: "none", kinds: ["tracking"] }],
  http: {
    limits: {
      [HOST]: { intervalMs: 4e3, burst: 3 },
      [LOGIN_HOST]: { intervalMs: 1e4, burst: 2 },
      [APP_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track,
  async fetchAccount(context) {
    if (context.secret === null) {
      throw new SignInRejectedError2("Sign in to your Swiss Post account first.");
    }
    return fetchSwissPostAccount(context, context.secret);
  }
});

// swiss_post.entry.ts
var values = Object.values(swiss_post_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/swiss_post/index.ts must export one provider");
}
var swiss_post_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  swiss_post_entry_default as default
};
