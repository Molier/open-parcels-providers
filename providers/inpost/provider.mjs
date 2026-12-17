// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/inpost/index.ts
var inpost_exports = {};
__export(inpost_exports, {
  inpost: () => inpost
});
import { z as z2 } from "zod";
import {
  defineCarrier,
  pastedRedirect,
  SignInRejectedError as SignInRejectedError3,
  trackEach
} from "open-parcels/provider";

// providers/inpost/account-parcels.ts
import {
  asArray as asList,
  asObject,
  newestFirst,
  snapshot
} from "open-parcels/provider";

// providers/inpost/shared.ts
import {
  isoTime as kitIsoTime,
  rulesStatus,
  rulesTrackingUrl,
  text as anyText
} from "open-parcels/provider";
var CARRIER_ID = "inpost";
var TRACKING_HOST = "inposteasy.com";
var INBOX_HOST = "api-inmobile-pl.easypack24.net";
var SIGN_IN_HOST = "account.inpost-group.com";
var MARKETS = ["PL", "IT"];
var TRACKING_COUNTRIES = ["PL", "IT", "PT", "GB", "ES"];
var TRACKING_LOCALES = {
  PL: "pl",
  IT: "it",
  PT: "pt",
  GB: "en-GB",
  ES: "es"
};
function publicUrl(barcode, country) {
  return rulesTrackingUrl(CARRIER_ID, barcode, TRACKING_LOCALES[country]);
}
var text = (value) => anyText(value, { numbers: false });
var isoTime = (value) => kitIsoTime(value, { naive: { zone: "Europe/Warsaw" }, epoch: "ms" });
function lookUpCode(vocabulary, code, report) {
  if (code === null) {
    return null;
  }
  const mapped = rulesStatus(CARRIER_ID, { code: `${vocabulary}:${code.toLowerCase()}` });
  if (mapped === null) {
    report?.(code);
    return null;
  }
  return mapped.status === "unknown" ? null : mapped.status;
}

// providers/inpost/account-parcels.ts
function nameOf(customer) {
  return text(customer) ?? text(asObject(customer)["name"]);
}
function firstText(object, keys) {
  for (const key of keys) {
    const value = text(object[key]);
    if (value !== null) {
      return value;
    }
  }
  return null;
}
var LOCKER_CODES = /* @__PURE__ */ new Set([
  "openCode",
  "qrCode",
  "pickupCode",
  "unlockCode"
]);
function withoutCodes(raw) {
  const strip = (value) => {
    if (Array.isArray(value)) {
      return value.map(strip);
    }
    if (typeof value !== "object" || value === null) {
      return value;
    }
    return Object.fromEntries(
      Object.entries(value).filter(([key]) => !LOCKER_CODES.has(key)).map(([key, inner]) => [key, strip(inner)])
    );
  };
  return strip(raw);
}
function inboxHistory(raw, report) {
  const events = [];
  for (const entry of asList(raw["eventLog"])) {
    const event = asObject(entry);
    const at = isoTime(event["date"]);
    const name = text(event["name"]);
    if (at === null || name === null) {
      continue;
    }
    const status = lookUpCode("inbox", name, report);
    events.push({ at, rawStatus: name, status, location: null });
  }
  return newestFirst(events);
}
function plSnapshot(raw, report) {
  const barcode = text(raw["shipmentNumber"]);
  if (barcode === null) {
    return null;
  }
  const rawStatus = text(raw["status"]);
  const group = text(raw["statusGroup"])?.toLowerCase() ?? null;
  const status = lookUpCode("inbox", rawStatus, report) ?? lookUpCode("inbox-group", group);
  const delivered = status === "delivered";
  const operations = asObject(raw["operations"]);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus,
    delivered,
    deliveredAt: delivered ? isoTime(raw["pickUpDate"] ?? raw["returnedToSenderDate"]) : null,
    pickup: status === "at_pickup_point" || operations["collect"] === true,
    pickupPoint: firstText(asObject(raw["pickUpPoint"]), ["name", "locationDescription"]),
    url: publicUrl(barcode, "PL"),
    sender: nameOf(raw["sender"]),
    receiver: nameOf(raw["receiver"]),
    history: inboxHistory(raw, report),
    // The locker's open code and QR code must never leave the provider.
    raw: withoutCodes(raw)
  });
}
function itPickupPoint(raw) {
  const point = asObject(asObject(raw["pickUp"])["location"])["point"];
  return text(point) ?? firstText(asObject(point), ["name", "id", "description"]);
}
function itSnapshot(raw, report) {
  const barcode = text(raw["primaryParcelNumber"]);
  if (barcode === null) {
    return null;
  }
  const history = [];
  for (const entry of asList(raw["events"])) {
    const event = asObject(entry);
    const at = isoTime(event["eventTime"]);
    const code = text(event["status"]);
    const rawStatus = text(event["eventCode"]) ?? code;
    if (at === null || rawStatus === null) {
      continue;
    }
    history.push({
      at,
      rawStatus,
      status: lookUpCode("group", code, report),
      location: null
    });
  }
  const sorted = newestFirst(history);
  const latest = sorted[0];
  const status = latest?.status ?? null;
  const delivered = status === "delivered";
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: latest?.rawStatus ?? null,
    delivered,
    deliveredAt: delivered ? latest?.at ?? null : null,
    pickup: status === "at_pickup_point",
    pickupPoint: itPickupPoint(raw),
    url: publicUrl(barcode, "IT"),
    sender: text(asObject(raw["sender"])["representativeName"]),
    receiver: text(asObject(raw["receiver"])["representativeName"]),
    history: sorted,
    // The same as the Polish inbox: locker codes never leave the provider.
    raw: withoutCodes(raw)
  });
}

// providers/inpost/account.ts
import {
  asObject as asObject2,
  carrierKey,
  isObject,
  mayHaveMorePages,
  readObject,
  SignInRejectedError,
  TransientError,
  UnexpectedResponseError
} from "open-parcels/provider";
var PL_INBOX_URL = `https://${INBOX_HOST}/v3/parcels/tracked`;
var IT_INBOX_URL = `https://${INBOX_HOST}/global/cps/api/v1/parcels`;
var IT_MAX_PAGES = 10;
var inboxHeaders = () => ({
  accept: "application/json",
  "x-api-version": carrierKey(CARRIER_ID, "inbox_api_version")
});
async function get(http, url, token) {
  return http.request(url, { headers: { ...inboxHeaders(), authorization: `Bearer ${token}` } });
}
async function authedGet(http, session, url) {
  let response = await get(http, url, await session.accessToken());
  if (response.status === 401) {
    response = await get(http, url, await session.refresh());
    if (response.status === 401) {
      throw new SignInRejectedError("InPost refused a freshly renewed token.");
    }
  }
  if (response.status !== 200) {
    throw new TransientError(`InPost's parcel inbox answered HTTP ${response.status}.`);
  }
  return readObject(response, "InPost's parcel inbox");
}
function parcelsOf(payload) {
  const parcels = payload["parcels"];
  if (!Array.isArray(parcels)) {
    throw new UnexpectedResponseError("InPost's parcel inbox has no parcel list.");
  }
  return parcels.filter(isObject);
}
async function readInbox(http, session, market) {
  if (market === "PL") {
    const payload = await authedGet(http, session, new URL(PL_INBOX_URL));
    const parcels2 = parcelsOf(payload);
    return { parcels: parcels2, complete: !mayHaveMorePages(payload, parcels2.length) };
  }
  const parcels = [];
  let cursor = null;
  for (let page = 0; page < IT_MAX_PAGES; page += 1) {
    const url = new URL(IT_INBOX_URL);
    url.searchParams.set("role", "RECEIVER");
    if (cursor !== null) {
      url.searchParams.set("pagingState", cursor);
    }
    const payload = await authedGet(http, session, url);
    parcels.push(...parcelsOf(payload));
    cursor = text(asObject2(payload["nextPage"])["pagingState"]);
    if (cursor === null) {
      return { parcels, complete: true };
    }
  }
  return { parcels, complete: false };
}

// providers/inpost/session.ts
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import {
  BoundSession,
  carrierKey as carrierKey2,
  isOAuthRefusal,
  isObject as isObject2,
  SignInRejectedError as SignInRejectedError2,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError2
} from "open-parcels/provider";
var AUTHORIZE_URL = `https://${SIGN_IN_HOST}/oauth2/authorize`;
var TOKEN_URL = `https://${SIGN_IN_HOST}/oauth2/token`;
var REDIRECT_URI = `https://${SIGN_IN_HOST}/callback`;
var clientId = () => carrierKey2(CARRIER_ID, "client_id");
var signInStateSchema = z.object({
  verifier: z.string(),
  state: z.string(),
  market: z.enum(["PL", "IT"])
});
var storedSchema = z.object({
  accessToken: z.string().nullable(),
  refreshToken: z.string()
});
function signInLanguage(market, language) {
  const local = market === "PL" ? "pl-PL" : "it-IT";
  return language?.toLowerCase().startsWith(local.slice(0, 2)) === true ? local : "en";
}
function startSignIn(market, language) {
  const verifier = randomBytes(48).toString("base64url");
  const state = randomBytes(24).toString("base64url");
  const url = new URL(AUTHORIZE_URL);
  const params = {
    response_type: "code",
    client_id: clientId(),
    redirect_uri: REDIRECT_URI,
    scope: "openid",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state,
    nonce: randomBytes(24).toString("base64url"),
    response_mode: "query",
    lang: signInLanguage(market, language),
    supported_markets: market
  };
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return { url: url.toString(), state: { verifier, state, market } };
}
function tokenClaims(token) {
  const payload = token.split(".")[1];
  if (payload === void 0) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return isObject2(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
async function postToken(http, form) {
  const response = await http.request(new URL(TOKEN_URL), {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({ client_id: clientId(), ...form })
  });
  if (isOAuthRefusal(response)) {
    throw new SignInRejectedError2(`InPost refused the sign-in (HTTP ${response.status}).`);
  }
  if (response.status === 400 || response.status === 401) {
    throw new UnexpectedResponseError2(
      `InPost's token endpoint answered HTTP ${response.status} without an OAuth error.`
    );
  }
  if (response.status !== 200) {
    throw new TransientError2(`InPost's token endpoint answered HTTP ${response.status}.`);
  }
  let body;
  try {
    body = JSON.parse(response.body);
  } catch {
    throw new UnexpectedResponseError2("InPost's token endpoint did not answer with JSON.");
  }
  const accessToken = isObject2(body) ? text(body["access_token"]) : null;
  if (!isObject2(body) || accessToken === null) {
    throw new UnexpectedResponseError2("InPost's token response has no access token.");
  }
  return { accessToken, refreshToken: text(body["refresh_token"]) };
}
async function finishSignIn(http, rawState, pasted) {
  const expected = signInStateSchema.parse(rawState);
  let url;
  try {
    url = new URL(pasted.trim());
  } catch {
    throw new SignInRejectedError2("The pasted text is not an address.");
  }
  const code = url.searchParams.get("code");
  if (url.protocol !== "https:" || `${url.origin}${url.pathname}` !== REDIRECT_URI || url.searchParams.get("state") !== expected.state || code === null) {
    throw new SignInRejectedError2("The pasted address does not belong to this sign-in.");
  }
  const tokens = await postToken(http, {
    grant_type: "authorization_code",
    redirect_uri: REDIRECT_URI,
    code_verifier: expected.verifier,
    code
  });
  if (tokens.refreshToken === null) {
    throw new SignInRejectedError2("InPost did not grant a refresh token.");
  }
  const market = text(tokenClaims(tokens.accessToken)?.["market"]);
  if (market !== null && market.toUpperCase() !== expected.market) {
    throw new SignInRejectedError2(
      `This InPost account belongs to the ${market.toUpperCase()} market, not ${expected.market}.`
    );
  }
  return { refreshToken: tokens.refreshToken, market: expected.market };
}
var InPostSession = class {
  constructor(deps, signedInWith) {
    this.deps = deps;
    this.#session = new BoundSession(deps.session, storedSchema, signedInWith);
    this.#stored = this.#session.load() ?? { accessToken: null, refreshToken: signedInWith };
  }
  deps;
  #session;
  #stored;
  #renewed = false;
  async accessToken() {
    return this.#stored.accessToken ?? this.refresh();
  }
  /**
   * Renews the access token, at most once per run: a token renewed this run (for a missing one,
   * or after a refusal) that InPost refuses again means the sign-in itself is gone.
   */
  async refresh() {
    if (this.#renewed) {
      throw new SignInRejectedError2("InPost refused a freshly renewed session.");
    }
    this.#renewed = true;
    const tokens = await postToken(this.deps.http, {
      grant_type: "refresh_token",
      refresh_token: this.#stored.refreshToken
    });
    this.#stored = {
      ...this.#stored,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken ?? this.#stored.refreshToken
    };
    await this.#session.save(this.#stored);
    return tokens.accessToken;
  }
};

// providers/inpost/tracking.ts
import {
  carrierPattern,
  asArray as asList2,
  asObject as asObject3,
  expectStatus,
  newestFirst as newestFirst2,
  readObject as readObject2,
  snapshot as snapshot2,
  TransientError as TransientError3
} from "open-parcels/provider";
var BARCODE_PATTERN = carrierPattern("inpost");
async function lookUp(http, barcode) {
  const url = new URL(`https://${TRACKING_HOST}/api/tracking/${encodeURIComponent(barcode)}`);
  url.searchParams.set("language", "en");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status === 404) {
    return null;
  }
  expectStatus(response, "InPost tracking", 200);
  const payload = readObject2(response, "InPost tracking");
  if (text(payload["trackingNumber"]) !== null) {
    return payload;
  }
  if (payload["status"] === 404) {
    return null;
  }
  throw new TransientError3(`InPost tracking answered without a parcel.`);
}
function detailEvents(raw, report) {
  const events = [];
  for (const entry of asList2(raw["trackingDetails"])) {
    const detail = asObject3(entry);
    const at = isoTime(detail["datetime"]);
    const code = text(detail["status"]);
    const rawStatus = text(detail["statusTitle"]) ?? code;
    if (at === null || rawStatus === null) {
      continue;
    }
    const status = lookUpCode("tracking", code, report);
    events.push({ at, rawStatus, status, location: null });
  }
  return newestFirst2(events);
}
function trackingSnapshot(raw, barcode, country, report) {
  const code = text(raw["status"]);
  const status = lookUpCode("tracking", code, report);
  const history = detailEvents(raw, report);
  const delivered = status === "delivered";
  const number = text(raw["trackingNumber"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: number,
    status,
    rawStatus: text(raw["statusTitle"]) ?? code,
    delivered,
    deliveredAt: delivered ? history.find((event) => event.status === "delivered")?.at ?? null : null,
    pickup: status === "at_pickup_point",
    url: publicUrl(number, country),
    history,
    raw
  });
}

// providers/inpost/index.ts
var configSchema = z2.looseObject({
  /** Account connections: the market the account is registered in. Default Poland. */
  market: z2.enum(MARKETS).optional().meta({ title: "Market" }),
  /** Tracking connections: whose tracking page parcels link to. Default Poland. */
  country: z2.enum(TRACKING_COUNTRIES).optional().meta({ title: "Country" }),
  /** Sign-in page language, e.g. `pl` or `it`; English otherwise. */
  language: z2.string().optional().meta({ title: "Language" })
});
var secretSchema = z2.object({
  refreshToken: z2.string().min(1).meta({ title: "Refresh token" }),
  market: z2.enum(MARKETS).meta({ title: "Market" })
}).nullable();
async function fetchAccount(context) {
  if (context.secret === null) {
    throw new SignInRejectedError3("Sign in to your InPost account first.");
  }
  const { market, refreshToken } = context.secret;
  const session = new InPostSession(context, refreshToken);
  const inbox = await readInbox(context.http, session, market);
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  const toSnapshot = market === "IT" ? itSnapshot : plSnapshot;
  const snapshots = inbox.parcels.map((raw) => toSnapshot(raw, report)).filter((parcel) => parcel !== null);
  if (!inbox.complete) {
    context.logger.warn({ market }, "InPost's inbox had more pages than we read.");
  }
  return { snapshots, complete: inbox.complete };
}
async function track(context, barcodes) {
  const country = context.config.country ?? "PL";
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, country, report);
  });
}
var inpost = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  // Only the account signs in; tracking is keyless (OP-109).
  signIn: pastedRedirect({
    kinds: ["account"],
    start: ({ config }) => Promise.resolve(startSignIn(config.market ?? "PL", config.language)),
    finish: (context, state, pasted) => finishSignIn(context.http, state, pasted)
  }),
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 5e3, burst: 2 },
      [INBOX_HOST]: { intervalMs: 1e4, burst: 2 },
      [SIGN_IN_HOST]: { intervalMs: 1e4, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount,
  track
});

// inpost.entry.ts
var values = Object.values(inpost_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/inpost/index.ts must export one provider");
}
var inpost_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  inpost_entry_default as default
};
