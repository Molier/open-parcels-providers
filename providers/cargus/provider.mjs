// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/cargus/index.ts
var cargus_exports = {};
__export(cargus_exports, {
  cargus: () => cargus
});
import { z as z3 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var CookieJar2 = server.CookieJar;
var InvalidConfigError = server.InvalidConfigError;
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var isOAuthRefusal = server.isOAuthRefusal;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var mayHaveMorePages2 = server.mayHaveMorePages;
var newestFirst2 = server.newestFirst;
var parseJsonBody2 = server.parseJsonBody;
var ruleTextStatus2 = server.ruleTextStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unescapeHtml2 = server.unescapeHtml;
var unknownReporter2 = server.unknownReporter;

// providers/cargus/account.ts
import { createHash, randomBytes as randomBytes2, randomUUID as randomUUID2 } from "node:crypto";
import { z as z2 } from "zod";

// providers/cargus/shared.ts
import { createCipheriv, randomBytes, randomInt, randomUUID } from "node:crypto";
var CARRIER_ID = "cargus";
var API_HOST = "cmacwabackend.azurewebsites.net";
var API_BASE = `https://${API_HOST}/api`;
var PORTAL = "https://mycargus.cargus.ro";
var ZONE = "Europe/Bucharest";
var HISTORY_LIMIT = 20;
var MAX_BYTES = 1024 * 1024;
function appHeaders(message) {
  const key = Buffer.from(carrierKey2(CARRIER_ID, "header_key"), "hex");
  const iv = randomBytes(16);
  const cipher = createCipheriv(`aes-${String(key.length * 8)}-cbc`, key, iv);
  const sealed = Buffer.concat([cipher.update(message, "utf8"), cipher.final()]);
  return { k: sealed.toString("base64"), seed: iv.toString("hex"), s: "M" };
}
var anonymousMessage = () => randomUUID().replaceAll("-", "").slice(0, 12);
function portalPhoneKey(phone) {
  const plus = phone.startsWith("+");
  const digits = phone.replace(/^\+/, "").padEnd(7, "0");
  const [k0 = "0", k1 = "0", k2 = "0", k3 = "0"] = String(randomInt(0, 1e3) * 9 + 1750).slice(0, 4).split("");
  const noise = randomUUID().replaceAll("-", "").repeat(2);
  const secret = `${digits.slice(0, 1)}${k0}${digits.slice(1, 3)}${k1}${digits.slice(3, 5)}${k2}${digits.slice(5, 7)}${k3}${digits.slice(7)}`.padEnd(20, "X").concat(plus ? "Y" : "X");
  let mixed = secret.split("").map((char, index) => noise.slice(index * 2, index * 2 + 2) + char).join("");
  mixed = `${mixed.slice(0, 6)}${k2}${mixed.slice(6, 8)}${k3}${mixed.slice(8)}`;
  const at = Number(k1);
  return `${mixed.slice(0, at)}${k0}${mixed.slice(at)}${k1}`;
}
function readBody(response, what) {
  const body = response.body.replace(/^\uFEFF/, "").trim();
  if (response.status === 204 || body === "") {
    return null;
  }
  if (body.startsWith("<")) {
    throw new UnexpectedResponseError(`${what} answered with a web page.`);
  }
  const parsed = parseJsonBody2(body);
  if (parsed === null) {
    throw new UnexpectedResponseError(`${what} did not answer with JSON.`);
  }
  return parsed;
}
async function shortTrace(http, code) {
  const url = new URL(`${API_BASE}/Awbs/ShortTrace`);
  url.searchParams.set("BarCode", code);
  url.searchParams.set("lang", "EN");
  const response = await http.request(url, {
    headers: { accept: "application/json", ...appHeaders(anonymousMessage()) },
    maxBytes: MAX_BYTES
  });
  if (response.status !== 200 && response.status !== 204) {
    throw new TransientError(`Cargus tracking answered HTTP ${response.status}.`);
  }
  const payload = readBody(response, "Cargus tracking");
  if (payload === null) {
    return null;
  }
  if (!isObject2(payload) || text(payload["awbBarcode"]) !== code) {
    throw new UnexpectedResponseError("Cargus answered about another parcel.");
  }
  return payload;
}
var wordingStatus = (value) => value === null ? null : ruleTextStatus2(CARRIER_ID, value.replace(/\s+/g, " ").trim());
function events(trace) {
  const seen = /* @__PURE__ */ new Set();
  const result = [];
  for (const event of asArray2(trace["events"]).filter(isObject2)) {
    const at = isoTime2(event["date"], { naive: { zone: ZONE } });
    const rawStatus = text(event["event"]);
    const key = JSON.stringify([
      event["date"],
      event["event"],
      event["countyName"],
      event["localityName"]
    ]);
    if (at === null || rawStatus === null || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push({
      at,
      rawStatus,
      status: wordingStatus(rawStatus),
      location: text(event["localityName"])
    });
  }
  return newestFirst2(result);
}
function publicUrl(code) {
  return rulesTrackingUrl2(CARRIER_ID, code);
}
function traceSnapshot(trace, report, extra = {}) {
  const history = events(trace);
  const summary = text(trace["statusMessage"]);
  const summaryStatus = wordingStatus(summary);
  const firstMapped = history.findIndex((event) => event.status !== null);
  for (const event of history.slice(0, firstMapped === -1 ? history.length : firstMapped)) {
    report(event.rawStatus);
  }
  let status = firstMapped === -1 ? summaryStatus : history[firstMapped]?.status ?? null;
  if (firstMapped > 0 && summaryStatus === "delivered") {
    status = "delivered";
  }
  if (history.length === 0 && summary !== null && summaryStatus === null) {
    report(summary);
  }
  const delivered = status === "delivered";
  const code = text(trace["awbBarcode"]) ?? "";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: history[0]?.rawStatus ?? summary,
    delivered,
    deliveredAt: delivered ? history.find((event) => event.status === "delivered")?.at ?? history[0]?.at ?? null : null,
    url: publicUrl(code),
    history: history.slice(0, HISTORY_LIMIT),
    raw: trace,
    ...extra
  });
}

// providers/cargus/account.ts
var B2C_HOST = "mycargus.b2clogin.com";
var policy = () => carrierKey2(CARRIER_ID, "b2c_policy");
var b2c = () => `https://${B2C_HOST}/myCargus.onmicrosoft.com/${policy()}`;
var REDIRECT_URI = `${PORTAL}/authentication/login-callback`;
var REFRESH_MARGIN_MS = 3e5;
var SHIPMENT_TYPES = [0, 1, 2, 3, 4];
var tokensSchema = z2.object({
  access: z2.string().min(1),
  refresh: z2.string().min(1),
  expiresAt: z2.number(),
  variant: z2.enum(["web", "app"]).optional()
});
var scope = () => `${carrierKey2(CARRIER_ID, "api_scope")} offline_access openid profile`;
var browserAgent = () => carrierKey2(CARRIER_ID, "browser_user_agent");
var b64url = (bytes) => bytes.toString("base64url");
var quoted = (value) => encodeURIComponent(value).replaceAll("%3D", "=");
var RefreshRefused = class extends Error {
  name = "RefreshRefused";
};
function tokensFrom(response, now, previousRefresh) {
  const payload = parseJsonBody2(response.body);
  const access = isObject2(payload) ? text(payload["access_token"]) : null;
  const refresh2 = isObject2(payload) ? text(payload["refresh_token"]) ?? previousRefresh : null;
  if (access === null || refresh2 === null || refresh2 === void 0) {
    throw new UnexpectedResponseError("MyCargus answered a token request without tokens.");
  }
  const lifetime = isObject2(payload) ? Number(payload["expires_in"]) : Number.NaN;
  return {
    access,
    refresh: refresh2,
    expiresAt: now + (Number.isFinite(lifetime) && lifetime > 0 ? lifetime : 3600) * 1e3
  };
}
function setting(page, name) {
  const decoded = unescapeHtml2(page).replaceAll("\\u0026", "&").replaceAll("\\/", "/");
  return new RegExp(`["']${name}["']\\s*:\\s*["']([^"']+)["']`).exec(decoded)?.[1] ?? null;
}
async function signIn(http, credentials, now) {
  const verifier = b64url(randomBytes2(32));
  const state = b64url(randomBytes2(24));
  const jar = new CookieJar2();
  const browser = { "user-agent": browserAgent(), "accept-language": "ro-RO,ro;q=0.9,en;q=0.7" };
  const authorize = new URL(`${b2c()}/oauth2/v2.0/authorize`);
  authorize.search = new URLSearchParams({
    client_id: carrierKey2(CARRIER_ID, "client_id"),
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: scope(),
    state,
    nonce: b64url(randomBytes2(16)),
    prompt: "login",
    code_challenge: b64url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    "client-request-id": randomUUID2(),
    response_mode: "query"
  }).toString();
  const page = await http.request(authorize, {
    headers: { ...browser, accept: "text/html" },
    jar,
    redirect: "follow"
  });
  const tx = setting(page.body, "transId");
  const csrf = setting(page.body, "csrf") ?? (await jar.getCookies(`https://${B2C_HOST}/`)).find((c) => c.key === "x-ms-cpim-csrf")?.value ?? null;
  if (page.status !== 200 || tx === null || csrf === null) {
    throw new UnexpectedResponseError("The MyCargus sign-in page has no form state.");
  }
  const asserted = await http.request(
    new URL(`${b2c()}/SelfAsserted?tx=${quoted(tx)}&p=${policy()}`),
    {
      method: "POST",
      headers: {
        ...browser,
        accept: "application/json",
        "x-requested-with": "XMLHttpRequest",
        "x-csrf-token": csrf,
        origin: `https://${B2C_HOST}`,
        referer: page.url
      },
      body: new URLSearchParams({
        request_type: "RESPONSE",
        signInName: credentials.username,
        password: credentials.password
      }),
      jar,
      redirect: "manual"
    }
  );
  if (asserted.status >= 500) {
    throw new TransientError(`MyCargus sign-in answered HTTP ${asserted.status}.`);
  }
  if (asserted.status !== 200) {
    throw new UnexpectedResponseError(`MyCargus sign-in answered HTTP ${asserted.status}.`);
  }
  const assertedStatus = text(asObject2(parseJsonBody2(asserted.body))["status"]);
  if (assertedStatus === "400") {
    throw new SignInRejectedError("MyCargus rejected the e-mail address or password.");
  }
  if (assertedStatus !== "200") {
    throw new UnexpectedResponseError("MyCargus's sign-in form answered without its status.");
  }
  const confirmed = await http.request(
    new URL(
      `${b2c()}/api/CombinedSigninAndSignup/confirmed?rememberMe=false&csrf_token=${encodeURIComponent(csrf)}&tx=${quoted(tx)}&p=${policy()}`
    ),
    { headers: { ...browser, accept: "text/html", referer: page.url }, jar, redirect: "manual" }
  );
  const location = confirmed.headers.get("location") ?? "";
  const back = URL.canParse(location) ? new URL(location) : null;
  const code = back?.searchParams.get("code") ?? null;
  if (code === null || back?.searchParams.get("state") !== state) {
    throw new UnexpectedResponseError("MyCargus asked for a sign-in step this service cannot do.");
  }
  const token = await http.request(new URL(`${b2c()}/oauth2/v2.0/token`), {
    method: "POST",
    headers: { "user-agent": browserAgent(), accept: "application/json" },
    body: new URLSearchParams({
      client_id: carrierKey2(CARRIER_ID, "client_id"),
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: REDIRECT_URI,
      scope: scope()
    })
  });
  if (token.status !== 200) {
    throw new TransientError(`MyCargus token exchange answered HTTP ${token.status}.`);
  }
  return tokensFrom(token, now);
}
async function refresh(http, tokens, now) {
  const response = await http.request(new URL(`${b2c()}/oauth2/v2.0/token`), {
    method: "POST",
    headers: { "user-agent": browserAgent(), accept: "application/json" },
    body: new URLSearchParams({
      client_id: carrierKey2(CARRIER_ID, "client_id"),
      grant_type: "refresh_token",
      refresh_token: tokens.refresh,
      scope: scope()
    })
  });
  if (isOAuthRefusal(response)) {
    throw new RefreshRefused("refresh refused");
  }
  if (response.status !== 200) {
    throw new TransientError(`MyCargus token refresh answered HTTP ${response.status}.`);
  }
  return { ...tokensFrom(response, now, tokens.refresh), variant: tokens.variant };
}
var AWB_KEYS = ["awbBarCode", "awbBarcode", "barCode", "barcode", "awb"];
function awbOf(row) {
  for (const key of AWB_KEYS) {
    const value = text(row[key]);
    if (value !== null) {
      return value;
    }
  }
  return null;
}
function rowsOf(payload) {
  if (payload === null) {
    return [];
  }
  if (Array.isArray(payload)) {
    return payload.filter(isObject2);
  }
  const holder = asObject2(payload);
  const key = ["data", "items", "awbs", "result", "results"].find(
    (name) => Array.isArray(holder[name])
  );
  return key === void 0 ? null : asArray2(holder[key]).filter(isObject2);
}
var CargusAccount = class {
  constructor(http, credentials, phone, now, stored) {
    this.http = http;
    this.credentials = credentials;
    this.phone = phone;
    this.now = now;
    const parsed = tokensSchema.safeParse(stored);
    this.#tokens = parsed.success ? parsed.data : null;
  }
  http;
  credentials;
  phone;
  now;
  #tokens;
  #changed = false;
  /** One renewal per run (an account object lives for one run), not one per request. */
  #renewed = false;
  async save(session) {
    if (this.#changed && this.#tokens !== null) {
      await session.save(this.#tokens);
    }
  }
  #store(tokens) {
    this.#tokens = tokens;
    this.#changed = true;
    return tokens.access;
  }
  async #access(force) {
    const tokens = this.#tokens;
    if (!force && tokens !== null && tokens.expiresAt - REFRESH_MARGIN_MS > this.now()) {
      return tokens.access;
    }
    if (tokens !== null) {
      try {
        return this.#store(await refresh(this.http, tokens, this.now()));
      } catch (error) {
        if (!(error instanceof RefreshRefused)) {
          throw error;
        }
      }
    }
    return this.#store(await signIn(this.http, this.credentials, this.now()));
  }
  #headers(variant, token) {
    const common = { accept: "application/json", authorization: `Bearer ${token}` };
    if (variant === "app") {
      return { ...common, ...appHeaders(this.phone) };
    }
    return {
      ...common,
      K: portalPhoneKey(this.phone),
      Source: carrierKey2(CARRIER_ID, "source_header"),
      origin: PORTAL,
      referer: `${PORTAL}/`,
      "user-agent": browserAgent()
    };
  }
  /** One signed-in GET. A 401 renews the token once per run; a 400/403 tries the other variant once. */
  async get(path, params) {
    const url = new URL(`${API_BASE}/${path}`);
    url.search = new URLSearchParams(params).toString();
    const first = this.#tokens?.variant ?? "web";
    const variants = first === "web" ? ["web", "app"] : ["app", "web"];
    let token = await this.#access(false);
    for (let index = 0; index < variants.length; ) {
      const variant = variants[index] ?? "web";
      const response = await this.http.request(url, {
        headers: this.#headers(variant, token),
        maxBytes: 1024 * 1024
      });
      if (response.status === 401 && !this.#renewed) {
        this.#renewed = true;
        token = await this.#access(true);
        continue;
      }
      if (response.status === 400 || response.status === 403) {
        index += 1;
        continue;
      }
      if (response.status !== 200 && response.status !== 204) {
        throw new TransientError(`MyCargus ${path} answered HTTP ${response.status}.`);
      }
      if (this.#tokens !== null && this.#tokens.variant !== variant) {
        this.#store({ ...this.#tokens, variant });
      }
      return readBody(response, `MyCargus ${path}`);
    }
    throw new TransientError(
      `MyCargus refused ${path} with both header variants; check the phone number.`
    );
  }
  /** Every inbox row, one per AWB, across the list types. Any list failing fails the read. */
  async inbox() {
    const rows = /* @__PURE__ */ new Map();
    let complete = true;
    for (const type of SHIPMENT_TYPES) {
      const envelope = await this.get("Awbs/AwbList", { shipmentType: String(type), lang: "EN" });
      const found = rowsOf(envelope);
      if (found === null) {
        throw new UnexpectedResponseError("The MyCargus inbox has an unexpected shape.");
      }
      complete &&= !mayHaveMorePages2(envelope, found.length);
      for (const row of found) {
        const awb = awbOf(row);
        if (awb === null) {
          complete = false;
        } else if (!rows.has(awb)) {
          rows.set(awb, row);
        }
      }
    }
    return { rows: [...rows.values()], complete };
  }
};

// providers/cargus/index.ts
var PLAUSIBLE = carrierPattern2(CARRIER_ID);
var ZONE2 = "Europe/Bucharest";
var SUMMARY_KEYS = ["statusMessage", "status", "statusName", "lastStatus"];
var configSchema = z3.looseObject({
  /** The account's phone number; the signed-in backend wants it on every request. */
  phone: z3.string().trim().transform((value) => (value.startsWith("+") ? "+" : "") + value.replace(/\D/g, "")).pipe(z3.string().regex(/^\+?\d{9,15}$/)).optional().meta({ title: "Phone number" })
});
var secretSchema = z3.object({
  username: z3.string().min(1).meta({ title: "Username" }),
  password: z3.string().min(1).meta({ title: "Password" })
}).nullable();
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_text");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code) => {
    const trace = await shortTrace(context.http, code);
    return trace === null ? null : traceSnapshot(trace, report);
  });
}
function outgoing(row) {
  const value = row["isSender"];
  return value === true || typeof value === "string" && value.toLowerCase() === "true";
}
function window(row, parcel) {
  const none = { expectedFrom: null, expectedTo: null };
  const day = text(row["date1"])?.slice(0, 10) ?? (parcel.status === "out_for_delivery" ? parcel.history[0]?.at.slice(0, 10) : void 0);
  if (parcel.delivered || day === void 0) {
    return none;
  }
  const at = (value) => {
    const clock = text(value);
    return clock === null || /^00:00(:00)?$/.test(clock) ? null : isoTime2(`${day}T${clock}`, { naive: { zone: ZONE2 } });
  };
  const expectedFrom = at(row["arrivingTimeFrom"]);
  const expectedTo = at(row["arrivingTimeTo"]);
  return {
    expectedFrom,
    expectedTo: expectedTo !== null && (expectedFrom === null || expectedTo > expectedFrom) ? expectedTo : null
  };
}
var DETAIL_LIMIT = 25;
async function fetchAccount(context) {
  if (context.secret === null) {
    throw new SignInRejectedError("The MyCargus account needs an e-mail address and password.");
  }
  const phone = context.config.phone;
  if (phone === void 0) {
    throw new InvalidConfigError("The MyCargus account needs the account's phone number.");
  }
  const report = unknownReporter2(context, "status_text");
  const account = new CargusAccount(
    context.http,
    context.secret,
    phone,
    () => context.clock.now().getTime(),
    context.session.load()
  );
  const snapshots = [];
  let complete;
  try {
    const inbox = await account.inbox();
    complete = inbox.complete;
    for (const [index, row] of inbox.rows.entries()) {
      const awb = awbOf(row) ?? "";
      const summary = SUMMARY_KEYS.map((key) => text(row[key])).find((value) => value !== null);
      const found = index < DETAIL_LIMIT ? await shortTrace(context.http, awb) : null;
      const trace = found ?? {
        awbBarcode: awb,
        statusMessage: summary ?? null,
        events: []
      };
      const parcel = traceSnapshot(trace, report, {
        direction: outgoing(row) ? "sending" : "receiving"
      });
      snapshots.push({ ...parcel, ...window(row, parcel), raw: { inbox: row, trace } });
    }
  } finally {
    await account.save(context.session);
  }
  return { snapshots, complete };
}
var cargus = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: [
    { type: "credentials", kinds: ["account"] },
    { type: "none", kinds: ["tracking"] }
  ],
  http: {
    limits: {
      [API_HOST]: { intervalMs: 5e3, burst: 2 },
      [B2C_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track,
  fetchAccount
});

// cargus.entry.ts
var values = Object.values(cargus_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/cargus/index.ts must export one provider");
}
var cargus_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  cargus_entry_default as default
};
