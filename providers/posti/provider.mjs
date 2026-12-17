// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/posti/index.ts
var posti_exports = {};
__export(posti_exports, {
  posti: () => posti
});
import { z as z3 } from "zod";
import {
  carrierPattern,
  defineCarrier,
  SignInRejectedError as SignInRejectedError4,
  trackEach
} from "open-parcels/provider";

// providers/posti/account.ts
import {
  SignInRejectedError as SignInRejectedError2,
  TransientError as TransientError3,
  UnexpectedResponseError as UnexpectedResponseError3,
  asObject as asObject3,
  isObject as isObject3,
  num as num2,
  objects as objects2,
  readObject as readObject2,
  text as text3
} from "open-parcels/provider";

// providers/posti/device.ts
import {
  constants,
  createHash,
  generateKeyPairSync,
  privateDecrypt,
  randomBytes,
  randomUUID,
  sign
} from "node:crypto";
import { z } from "zod";
import {
  SignInRejectedError,
  TransientError,
  UnexpectedResponseError,
  asObject,
  isObject,
  parseJsonBody,
  text
} from "open-parcels/provider";

// providers/posti/keys.ts
import { carrierKey } from "open-parcels/provider";
var POSTI_APP = {
  authService: "https://auth-service.posti.fi/api/v1",
  mfa: "https://mfa.posti.fi/api/v1",
  uasHost: "todentaminen.posti.fi",
  bankHost: "tunnistus.telia.fi",
  loginRedirect: "https://oma.posti.fi/app/login",
  appUserAgent: carrierKey("posti", "app_user_agent"),
  webViewUserAgent: carrierKey("posti", "web_view_user_agent"),
  appPackage: carrierKey("posti", "app_package")
};
var DEVICE_MODEL = "open-parcels";

// providers/posti/device.ts
var deviceSchema = z.object({
  deviceId: z.string().min(1).meta({ title: "Device ID" }),
  /** PKCS#8 PEM. Stored only inside the encrypted sign-in data. */
  privateKey: z.string().min(1).meta({ title: "Private key" }),
  /** Base64; with no PIN, the salt alone gives the shared secret. */
  salt: z.string().min(1).meta({ title: "Salt" }),
  /** The account the device belongs to (the ID token's `sub`). */
  subject: z.string().min(1).meta({ title: "Subject" })
});
var DROPPED = /* @__PURE__ */ new Set(["INACTIVE_DEVICE", "NO_DEVICE_FOUND"]);
var VAULT_KEY_LENGTH = 44;
var APP_HEADERS = { "user-agent": POSTI_APP.appUserAgent };
var FORM_HEADERS = {
  ...APP_HEADERS,
  "content-type": "application/x-www-form-urlencoded",
  accept: "application/json"
};
var secretFromSalt = (salt) => createHash("sha256").update(salt).digest("hex");
function signText(privateKey, message) {
  return sign("sha256", Buffer.from(message), {
    key: privateKey,
    padding: constants.RSA_PKCS1_PSS_PADDING,
    saltLength: 32
  }).toString("base64");
}
var lastSigned = /* @__PURE__ */ new Map();
function tick(clock, deviceId) {
  const now = Math.max(
    Math.floor(clock.now().getTime() / 1e3),
    (lastSigned.get(deviceId) ?? 0) + 1
  );
  lastSigned.set(deviceId, now);
  return now;
}
function proof(device, clock) {
  const timestamp = tick(clock, device.deviceId);
  const secret = secretFromSalt(Buffer.from(device.salt, "base64"));
  return {
    device_id: device.deviceId,
    timestamp,
    device_sig: signText(device.privateKey, `device|${device.deviceId}|${String(timestamp)}`),
    user_sig: signText(
      device.privateKey,
      `user|${device.subject}|${device.deviceId}|${String(timestamp)}|${secret}|`
    )
  };
}
function openVault(device, vault) {
  let opened;
  try {
    opened = privateDecrypt(
      { key: device.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
      Buffer.from(vault, "base64")
    ).toString("ascii");
  } catch {
    throw new UnexpectedResponseError("Posti's device vault could not be opened.");
  }
  if (opened.length !== VAULT_KEY_LENGTH) {
    throw new UnexpectedResponseError("Posti's device vault held a key of an unexpected length.");
  }
  return opened;
}
function claims(token) {
  return asObject(parseJsonBody(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()));
}
function bodyOf(response) {
  const body = parseJsonBody(response.body);
  if (!isObject(body)) {
    throw new TransientError(`Posti answered HTTP ${response.status} without JSON.`);
  }
  return body;
}
function errorCode(body) {
  const error = body["error"];
  if (isObject(error)) {
    return text(error["message"]) ?? text(error["code"]);
  }
  return text(error) ?? text(body["message"]) ?? text(body["code"]);
}
async function postJson(http, url, idToken, body, extra = {}) {
  return http.request(new URL(url), {
    method: "POST",
    headers: {
      ...APP_HEADERS,
      ...extra,
      authorization: `Bearer ${idToken}`,
      "content-type": "application/json",
      accept: "application/json"
    },
    body: JSON.stringify(body)
  });
}
async function renew(http, form) {
  const response = await http.request(new URL(`${POSTI_APP.authService}/device_refresh`), {
    method: "POST",
    headers: FORM_HEADERS,
    body: form
  });
  const body = bodyOf(response);
  if (errorCode(body) === "invalid_grant") {
    throw new SignInRejectedError("Posti no longer accepts this device's renewal.");
  }
  const idToken = text(body["id_token"]);
  if (response.status !== 200 || idToken === null) {
    throw new TransientError(`Posti's token renewal answered HTTP ${response.status}.`);
  }
  return {
    idToken,
    roleTokens: Array.isArray(body["role_tokens"]) ? body["role_tokens"] : []
  };
}
function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}
async function provision(http, clock, login) {
  const subject = text(claims(login.idToken)["sub"]);
  if (subject === null) {
    throw new UnexpectedResponseError("Posti's ID token names no account.");
  }
  const { verifier, challenge } = pkce();
  const initiate = new URL(`${POSTI_APP.mfa}/provisionings/initiate`);
  initiate.searchParams.set("locale", "fi");
  initiate.searchParams.set("state", randomUUID());
  initiate.searchParams.set("code_challenge", challenge);
  const begun = bodyOf(
    await postJson(
      http,
      initiate.toString(),
      login.idToken,
      {},
      { origin: "https://mfa.posti.fi/" }
    )
  );
  const transaction = text(begun["transaction_id"]);
  const finalization = text(begun["finalization_code"]);
  if (transaction === null || finalization === null) {
    throw new TransientError("Posti did not start the device registration.");
  }
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" }
  });
  const salt = randomBytes(32);
  const shared = secretFromSalt(salt);
  const registered = await postJson(http, `${POSTI_APP.mfa}/provisionings`, login.idToken, {
    transaction_id: transaction,
    authorization_secret: shared,
    code_verifier: verifier,
    public_key: publicKey,
    device_fingerprint: randomBytes(8).toString("hex"),
    device_model: DEVICE_MODEL,
    enable_mfa: false,
    finalization_code: finalization,
    signature: signText(privateKey, shared + transaction)
  });
  const deviceId = text(bodyOf(registered)["device_id"]);
  if (![200, 201].includes(registered.status) || deviceId === null) {
    throw new TransientError(`Posti did not register the device (HTTP ${registered.status}).`);
  }
  const device = { deviceId, privateKey, salt: salt.toString("base64"), subject };
  const trusted = await postJson(
    http,
    `${POSTI_APP.mfa}/device_trust_token`,
    login.idToken,
    proof(device, clock)
  );
  const trust = text(bodyOf(trusted)["token"]);
  if (![200, 201].includes(trusted.status) || trust === null) {
    throw new TransientError(`Posti did not trust the device (HTTP ${trusted.status}).`);
  }
  const tokens = await renew(
    http,
    `refresh_token=${login.refreshToken}&device_trust_token=${trust}&id_token=${login.idToken}`
  );
  return { device, tokens };
}
async function refreshWithDevice(http, clock, device, idToken) {
  const response = await postJson(
    http,
    `${POSTI_APP.mfa}/device_refresh`,
    idToken,
    proof(device, clock)
  );
  if (response.status === 401 || response.status === 403) {
    throw new SignInRejectedError(`Posti refused the device (HTTP ${response.status}).`);
  }
  const body = bodyOf(response);
  const problem = errorCode(body);
  if (problem !== null && DROPPED.has(problem)) {
    throw new SignInRejectedError("Posti no longer trusts this device.");
  }
  const trust = text(body["device_trust_token"]);
  const vault = text(body["vault_data"]);
  if (![200, 201].includes(response.status) || trust === null || vault === null) {
    throw new TransientError(`Posti's device service answered HTTP ${response.status}.`);
  }
  return renew(http, `refresh_token=${openVault(device, vault)}&device_trust_token=${trust}`);
}

// providers/posti/tracking.ts
import {
  own,
  asObject as asObject2,
  cleanText,
  isObject as isObject2,
  isoTime,
  newestFirst,
  num,
  objects,
  readObject,
  rulesStatus,
  snapshot,
  text as text2,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError2,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "posti";
var AUTH_HOST = "auth-service.posti.fi";
var GRAPHQL_HOST = "graphql.posti.fi";
var STRINGS = { numbers: false };
var DECIMAL = { decimalComma: true };
var INSTANT = { naive: "utc", epoch: "ms" };
var QUERY = `query ConsumerSearchShipments($code: String!) {
  consumerSearchShipments(page: 1, pageSize: 5, type: PUBLIC_SHIPMENTS, searchTerms: [$code], locale: "en") {
    totalHits
    hits {
      shipmentId
      displayId
      delivery { method result time { type timestamp timestampLatest } destination { name } }
      pickupPoint { type address { publicName city } }
      status { main subStatus exception }
      measurements { weight { unit value } }
      events { city eventDescription reasonDescription timestamp }
    }
  }
}`;
var eventKey = (description) => cleanText(description).toLowerCase().replace(/\.$/, "");
function lookUp(vocabulary, key) {
  const mapped = rulesStatus(CARRIER_ID, { code: `${vocabulary}:${key}` });
  if (mapped === null) {
    return void 0;
  }
  return mapped.status === "unknown" ? null : mapped.status;
}
async function mint(http) {
  const response = await http.request(new URL(`https://${AUTH_HOST}/api/v1/anonymous_token`), {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: "{}"
  });
  if (response.status !== 200) {
    throw new TransientError2(`Posti's anonymous token answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "Posti's anonymous token");
  const anonymous = objects(payload["role_tokens"]).find((role) => role["type"] === "anonymous");
  const authorization = text2(anonymous?.["token"], STRINGS);
  const idToken = text2(payload["id_token"], STRINGS);
  if (authorization === null || idToken === null) {
    throw new UnexpectedResponseError2("Posti's anonymous token answer has no usable token.");
  }
  return { authorization, idToken };
}
async function search(http, tokens, code) {
  const response = await http.request(new URL(`https://${GRAPHQL_HOST}/graphql`), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      authorization: tokens.authorization,
      "x-posti-token": `Bearer ${tokens.idToken}`
    },
    body: JSON.stringify({ query: QUERY, variables: { code } })
  });
  if (response.status === 401) {
    return "expired";
  }
  if (response.status !== 200) {
    throw new TransientError2(`Posti tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "Posti tracking");
  if (!isObject2(payload["data"])) {
    const unauthorized = objects(payload["errors"]).some(
      (error) => error["errorType"] === "Unauthorized"
    );
    if (unauthorized) {
      return "expired";
    }
    throw new UnexpectedResponseError2("Posti tracking answered without data.");
  }
  const result = payload["data"]["consumerSearchShipments"];
  if (!isObject2(result)) {
    throw new UnexpectedResponseError2("Posti tracking answered without search results.");
  }
  const hits = objects(result["hits"]);
  const asked = hits.find(
    (hit) => [hit["displayId"], hit["shipmentId"]].some(
      (id) => compact(text2(id, STRINGS) ?? "") === compact(code)
    )
  );
  if (asked !== void 0) {
    return asked;
  }
  return num(result["totalHits"], DECIMAL) === 1 && hits.length === 1 ? hits[0] ?? null : null;
}
var compact = (code) => code.replace(/\s+/gu, "").toUpperCase();
var PostiTracking = class {
  constructor(http) {
    this.http = http;
  }
  http;
  #tokens = null;
  #reminted = false;
  async lookUp(code) {
    this.#tokens ??= await mint(this.http);
    let result = await search(this.http, this.#tokens, code);
    if (result === "expired" && !this.#reminted) {
      this.#reminted = true;
      this.#tokens = await mint(this.http);
      result = await search(this.http, this.#tokens, code);
    }
    if (result === "expired") {
      throw new TransientError2("Posti refused a freshly minted anonymous token.");
    }
    return result;
  }
};
function weightKg(measurements) {
  const weight = asObject2(measurements["weight"]);
  const value = num(weight["value"], DECIMAL);
  const factor = own({ kg: 1, g: 1e-3 }, String(weight["unit"]).toLowerCase());
  return value === null || factor === void 0 || value <= 0 ? null : value * factor;
}
function pickupPoint(events, point) {
  const ready = events.find(
    (event) => lookUp("event", eventKey(text2(event["eventDescription"], STRINGS) ?? "")) === "at_pickup_point"
  );
  return ready === void 0 ? text2(asObject2(point["address"])["publicName"], STRINGS) : text2(ready["city"], STRINGS);
}
function receiver(delivery) {
  const name = asObject2(delivery["destination"])["name"];
  const parts = Array.isArray(name) ? name.map((part) => text2(part, STRINGS)).filter((part) => part !== null) : [text2(name, STRINGS)];
  const joined = parts.filter((part) => part !== null).join(", ");
  return joined === "" ? null : joined;
}
function trackingSnapshot(raw, code, report) {
  const events = objects(raw["events"]);
  const entries = [];
  for (const event of events) {
    const at = isoTime(event["timestamp"], INSTANT);
    const description = text2(event["eventDescription"], STRINGS);
    if (at === null || description === null) {
      continue;
    }
    const key = eventKey(description);
    const mapped = lookUp("event", key);
    if (mapped === void 0) {
      report("event_text", key);
    }
    entries.push({
      at,
      status: mapped ?? null,
      rawStatus: description,
      location: text2(event["city"], STRINGS)
    });
  }
  const history = newestFirst(entries);
  const main = text2(asObject2(raw["status"])["main"], STRINGS);
  const mainStatus = main === null ? void 0 : lookUp("main", main) ?? void 0;
  if (main !== null && mainStatus === void 0) {
    report("status_code", main);
  }
  const status = mainStatus ?? history.find((event) => event.status !== null)?.status ?? null;
  const delivered = status === "delivered";
  const time = asObject2(asObject2(raw["delivery"])["time"]);
  const expectedFrom = delivered ? null : isoTime(time["timestamp"], INSTANT);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: main ?? history[0]?.rawStatus ?? null,
    delivered,
    deliveredAt: delivered ? history[0]?.at ?? null : null,
    expectedFrom,
    expectedTo: expectedFrom === null ? null : isoTime(time["timestampLatest"], INSTANT),
    pickup: status === "at_pickup_point",
    pickupPoint: pickupPoint(events, asObject2(raw["pickupPoint"])),
    url: rulesTrackingUrl(CARRIER_ID, code),
    receiver: receiver(asObject2(raw["delivery"])),
    weightKg: weightKg(asObject2(raw["measurements"])),
    history,
    raw
  });
}

// providers/posti/account.ts
var MARGIN_SECONDS = 300;
var PAGE_SIZE = 1e3;
var QUERY2 = `query GetConsumerShipments($page: Int!, $pageSize: Int!, $locale: String) {
  consumerShipments(page: $page, pageSize: $pageSize, locale: $locale) {
    page
    totalPages
    hits {
      shipmentId
      userRole
      displayId
      displayName
      delivery { time { timestamp } destination { name city } }
      pickupPoint { address { publicName city } }
      status { main }
      measurements { weight { value } }
      events { city eventDescription timestamp }
    }
  }
}`;
function current(deps, secret) {
  const saved = asObject3(deps.session.load());
  const idToken = text3(saved["idToken"]);
  return saved["device"] === secret.device.deviceId && idToken !== null ? { idToken, roleTokens: objects2(saved["roleTokens"]) } : { idToken: secret.idToken, roleTokens: secret.roleTokens };
}
function expiresSoon(idToken, nowMs) {
  const exp = num2(claims(idToken)["exp"], { strings: false });
  return exp === null || exp * 1e3 - nowMs < MARGIN_SECONDS * 1e3;
}
async function renewed(deps, secret, tokens) {
  const fresh = await refreshWithDevice(deps.http, deps.clock, secret.device, tokens.idToken);
  const next = {
    idToken: fresh.idToken,
    roleTokens: fresh.roleTokens.length > 0 ? fresh.roleTokens : tokens.roleTokens
  };
  await deps.session.save({ device: secret.device.deviceId, ...next });
  return next;
}
async function page(deps, tokens, number) {
  const role = tokens.roleTokens.find((item) => item["type"] === "consumer");
  const roleToken = text3(role?.["token"], { numbers: false });
  if (roleToken === null) {
    return "refused";
  }
  const response = await deps.http.request(new URL(`https://${GRAPHQL_HOST}/graphql`), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      authorization: roleToken,
      "x-posti-token": `Bearer ${tokens.idToken}`
    },
    body: JSON.stringify({
      operationName: "GetConsumerShipments",
      variables: { page: number, pageSize: PAGE_SIZE, locale: "en" },
      query: QUERY2
    })
  });
  if (response.status === 401) {
    return "refused";
  }
  if (response.status !== 200) {
    throw new TransientError3(`Posti's account answered HTTP ${response.status}.`);
  }
  const payload = readObject2(response, "Posti's account");
  const found = asObject3(payload["data"])["consumerShipments"];
  if (!isObject3(found) || !Array.isArray(found["hits"])) {
    const unauthorized = objects2(payload["errors"]).some((e) => e["errorType"] === "Unauthorized");
    if (unauthorized) {
      return "refused";
    }
    throw new UnexpectedResponseError3("Posti's account answered without shipments.");
  }
  return { hits: objects2(found["hits"]), pages: num2(found["totalPages"], { strings: false }) ?? 1 };
}
var MAX_PAGES = 25;
async function allPages(deps, tokens) {
  const hits = [];
  for (let number = 1, pages = 1; number <= pages; number += 1) {
    const result = await page(deps, tokens, number);
    if (result === "refused") {
      return result;
    }
    hits.push(...result.hits);
    pages = result.pages;
    if (pages > MAX_PAGES) {
      throw new UnexpectedResponseError3(`Posti's account lists ${String(pages)} pages.`);
    }
  }
  return hits;
}
async function fetchPostiAccount(deps, secret, toSnapshot) {
  let tokens = current(deps, secret);
  const renewedForAge = expiresSoon(tokens.idToken, deps.clock.now().getTime());
  if (renewedForAge) {
    tokens = await renewed(deps, secret, tokens);
  }
  let hits = await allPages(deps, tokens);
  if (hits === "refused" && !renewedForAge) {
    tokens = await renewed(deps, secret, tokens);
    hits = await allPages(deps, tokens);
  }
  if (hits === "refused") {
    throw new SignInRejectedError2("Posti refused freshly renewed tokens.");
  }
  const snapshots = [];
  let complete = true;
  for (const hit of hits) {
    const code = text3(hit["displayId"]) ?? text3(hit["shipmentId"]);
    if (code === null) {
      complete = false;
      continue;
    }
    const outgoing = hit["userRole"] === "SENDER";
    const other = text3(hit["displayName"]);
    const parcel = toSnapshot(hit, code);
    snapshots.push({
      ...parcel,
      direction: outgoing ? "sending" : "receiving",
      // displayName is the other party: the sender of a received shipment, the receiver of a sent one.
      sender: outgoing ? null : other,
      receiver: outgoing ? other : parcel.receiver
    });
  }
  return { snapshots, complete };
}

// providers/posti/login.ts
import { createHash as createHash2, randomBytes as randomBytes2 } from "node:crypto";
import { z as z2 } from "zod";
import {
  own as own2,
  CookieJar,
  SignInRejectedError as SignInRejectedError3,
  TransientError as TransientError4,
  UnexpectedResponseError as UnexpectedResponseError4,
  isObject as isObject4,
  isOAuthRefusal,
  parseJsonBody as parseJsonBody2,
  restoreJar,
  serializeJar,
  text as text4,
  unescapeHtml,
  walkHtml
} from "open-parcels/provider";
var BROWSER_HEADERS = {
  "user-agent": POSTI_APP.webViewUserAgent,
  "x-requested-with": POSTI_APP.appPackage,
  "x-posti-mobile": "android",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
};
var FORM_HEADERS2 = {
  "user-agent": POSTI_APP.appUserAgent,
  "content-type": "application/x-www-form-urlencoded",
  accept: "application/json"
};
var METHOD_LINK = /\/uas\/authn\/[^\s"'<>]*?\/select\?[^\s"'<>]*/g;
var METHOD_ORDER = ["mobileid", "aktia", "danske", "nordea", "omasp", "op", "pop", "spankki"];
var METHOD_LABELS = {
  mobileid: "Mobiilivarmenne (mobile ID)",
  danske: "Danske Bank",
  op: "OP",
  omasp: "Oma Säästöpankki",
  pop: "POP Pankki",
  spankki: "S-Pankki",
  saastopankki: "Säästöpankki",
  alandsbanken: "Ålandsbanken"
};
var stateSchema = z2.object({
  verifier: z2.string(),
  jar: z2.unknown(),
  methods: z2.record(z2.string(), z2.string()).optional()
});
function page2(html) {
  const hidden = /* @__PURE__ */ new Map();
  const forms = [];
  walkHtml(html, {
    start(tag, attrs) {
      const name = attrs.get("name");
      const value = attrs.get("value");
      if (tag === "input" && name !== void 0 && value !== void 0 && !hidden.has(name)) {
        hidden.set(name, value);
      }
      const action = attrs.get("action");
      if (tag === "form" && action !== void 0 && action !== "") {
        forms.push(action);
      }
    },
    end: () => void 0,
    data: () => void 0
  });
  return { hidden, forms };
}
async function browse(http, jar, url, redirect) {
  const response = await http.request(url, {
    headers: BROWSER_HEADERS,
    jar,
    redirect,
    allowRedirect: (target) => target.protocol === "https:" && (target.hostname === "posti.fi" || target.hostname.endsWith(".posti.fi"))
  });
  if (response.status >= 400) {
    throw new TransientError4(`Posti's login page answered HTTP ${response.status}.`);
  }
  return response;
}
function methodLinks(html) {
  const links = /* @__PURE__ */ new Map();
  for (const found of html.matchAll(METHOD_LINK)) {
    const link = unescapeHtml(found[0]);
    const method = new URL(link, `https://${POSTI_APP.uasHost}`).searchParams.get("method") ?? "";
    if (method !== "" && !links.has(method)) {
      links.set(method, link);
    }
  }
  return links;
}
function options(methods) {
  const rank = (id) => {
    const at = METHOD_ORDER.indexOf(id);
    return at === -1 ? METHOD_ORDER.length : at;
  };
  return [...methods.keys()].sort((a, b) => rank(a) - rank(b)).map((id) => ({
    id,
    label: own2(METHOD_LABELS, id) ?? id.charAt(0).toUpperCase() + id.slice(1)
  }));
}
async function bankAddress(http, jar, link) {
  const response = await browse(http, jar, new URL(link, `https://${POSTI_APP.uasHost}`), "follow");
  const { hidden, forms } = page2(response.body);
  const request = hidden.get("request");
  const target = forms.find(
    (form) => URL.canParse(form) && new URL(form).hostname === POSTI_APP.bankHost
  );
  if (request === void 0 || target === void 0) {
    throw new UnexpectedResponseError4("Posti's login page did not lead to the bank.");
  }
  return `${target}${target.includes("?") ? "&" : "?"}request=${encodeURIComponent(request)}`;
}
function returnAddress(pasted) {
  const url = URL.canParse(pasted.trim()) ? new URL(pasted.trim()) : null;
  if (url?.protocol !== "https:" || url.hostname !== POSTI_APP.uasHost || !url.pathname.startsWith("/uas/return/") || !url.searchParams.has("code")) {
    throw new SignInRejectedError3("That is not the address Posti's login returns to.");
  }
  return url;
}
async function finish(http, jar, verifier, pasted) {
  const landing = page2((await browse(http, jar, returnAddress(pasted), "follow")).body).hidden;
  const code = landing.get("code");
  const state = landing.get("state");
  if (code === void 0 || state === void 0) {
    throw new SignInRejectedError3("Posti did not accept the identification. Start again.");
  }
  const callback = new URL(`${POSTI_APP.authService}/device_oidc_callback`);
  callback.searchParams.set("code", code);
  callback.searchParams.set("state", state);
  const redirect = await browse(http, jar, callback, "manual");
  const location = redirect.headers.get("location");
  const authorisation = location === null ? null : new URL(location, callback).searchParams.get("code");
  if (authorisation === null) {
    throw new SignInRejectedError3("Posti did not hand out an authorisation code.");
  }
  const response = await http.request(new URL(`${POSTI_APP.authService}/token_v2`), {
    method: "POST",
    headers: FORM_HEADERS2,
    body: new URLSearchParams({
      code: authorisation,
      code_verifier: verifier,
      grant_type: "authorization_code"
    })
  });
  if (isOAuthRefusal(response)) {
    throw new SignInRejectedError3("Posti did not hand out tokens for the login.");
  }
  const body = parseJsonBody2(response.body);
  const idToken = isObject4(body) ? text4(body["id_token"]) : null;
  const refreshToken = isObject4(body) ? text4(body["refresh_token"]) : null;
  if (response.status !== 200 || idToken === null || refreshToken === null) {
    throw new TransientError4(`Posti's token exchange answered HTTP ${response.status}.`);
  }
  return { idToken, refreshToken };
}
function bankSignIn() {
  return {
    type: "interactive",
    id: "bank_id",
    label: "OmaPosti (bank or mobile ID)",
    kinds: ["account"],
    async start(context) {
      const verifier = randomBytes2(32).toString("base64url");
      const started = await context.http.request(new URL(`${POSTI_APP.authService}/device_login`), {
        method: "POST",
        headers: FORM_HEADERS2,
        body: new URLSearchParams({
          redirect_uri: POSTI_APP.loginRedirect,
          locale: "en",
          code_challenge: createHash2("sha256").update(verifier).digest("base64url"),
          code_challenge_method: "S256"
        })
      });
      const body = parseJsonBody2(started.body);
      const loginPage = isObject4(body) ? text4(body["login_url"]) : null;
      if (started.status !== 200 || loginPage === null) {
        throw new TransientError4(`Posti's login answered HTTP ${started.status}.`);
      }
      const jar = new CookieJar();
      const methods = methodLinks(
        (await browse(context.http, jar, new URL(loginPage), "follow")).body
      );
      if (methods.size === 0) {
        throw new UnexpectedResponseError4("Posti's login page lists no identification method.");
      }
      return {
        step: {
          kind: "choose_method",
          options: options(methods),
          message: "How do you want to identify yourself to Posti?"
        },
        state: { verifier, jar: serializeJar(jar), methods: Object.fromEntries(methods) }
      };
    },
    async continue(context, rawState, input) {
      const state = stateSchema.parse(rawState);
      const jar = restoreJar(state.jar);
      if (state.methods !== void 0) {
        const link = own2(state.methods, input["choice"] ?? "");
        if (link === void 0) {
          throw new SignInRejectedError3("That identification method is not offered.");
        }
        const url = await bankAddress(context.http, jar, link);
        return {
          step: {
            kind: "open_url",
            url,
            message: "Open the address, identify yourself, and paste the address your browser ends on.",
            redirectPrefix: `https://${POSTI_APP.uasHost}/uas/return/`
          },
          state: { verifier: state.verifier, jar: serializeJar(jar) }
        };
      }
      const login = await finish(context.http, jar, state.verifier, input["pasted"] ?? "");
      const { device, tokens } = await provision(context.http, context.clock, login);
      return { secret: { device, idToken: tokens.idToken, roleTokens: tokens.roleTokens } };
    }
  };
}

// providers/posti/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // S10 (FI)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>FI)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/posti/index.ts
var BARCODE = carrierPattern("posti");
var configSchema = z3.object({});
var secretSchema = z3.object({
  device: deviceSchema.meta({ title: "Device" }),
  idToken: z3.string().min(1).meta({ title: "ID token" }),
  roleTokens: z3.array(z3.record(z3.string(), z3.unknown())).meta({ title: "Role tokens" })
}).nullable();
function track(context, barcodes) {
  const client = new PostiTracking(context.http);
  const report = (kind, key) => {
    context.reportUnknown(kind, key);
  };
  return trackEach(barcodes, BARCODE, async (barcode) => {
    const raw = await client.lookUp(barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var posti = defineCarrier({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: [bankSignIn(), { type: "none", kinds: ["tracking"] }],
  http: {
    limits: {
      [GRAPHQL_HOST]: { intervalMs: 4e3, burst: 2 },
      // A login makes four calls here within a minute; tracking mints one token per run.
      [AUTH_HOST]: { intervalMs: 15e3, burst: 4 },
      "mfa.posti.fi": { intervalMs: 5e3, burst: 3 },
      [POSTI_APP.uasHost]: { intervalMs: 3e3, burst: 3 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track,
  async fetchAccount(context) {
    if (context.secret === null) {
      throw new SignInRejectedError4("Sign in to OmaPosti first.");
    }
    return fetchPostiAccount(
      context,
      context.secret,
      (raw, code) => trackingSnapshot(raw, code, (kind, key) => {
        context.reportUnknown(kind, key);
      })
    );
  }
});

// posti.entry.ts
var values = Object.values(posti_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/posti/index.ts must export one provider");
}
var posti_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  posti_entry_default as default
};
