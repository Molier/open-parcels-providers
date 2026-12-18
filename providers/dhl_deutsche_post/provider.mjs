// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/dhl_deutsche_post/index.ts
var dhl_deutsche_post_exports = {};
__export(dhl_deutsche_post_exports, {
  dhlDeutschePost: () => dhlDeutschePost
});
import { z as z3 } from "zod";
import { defineCarrier, pastedRedirect, SignInRejectedError as SignInRejectedError6 } from "open-parcels/provider";

// providers/dhl_deutsche_post/constants.ts
import { carrierKey, rulesTrackingUrl } from "open-parcels/provider";
var CARRIER_ID = "dhl_deutsche_post";
var GATEWAY_URL = "https://api-gw.dhlparcel.nl/track-trace";
var GATEWAY_BATCH = 20;
var UNIFIED_URL = "https://api-eu.dhl.com/track/shipments";
var DE_OIDC_ROOT = "https://login.dhl.de/af5f9bb6-27ad-4af4-9445-008e7a5cddb8/login";
var DE_DISCOVERY_URL = `${DE_OIDC_ROOT}/.well-known/openid-configuration`;
var DE_AUTHORIZE_URL = `${DE_OIDC_ROOT}/authorize`;
var DE_CLIENT_ID = carrierKey(CARRIER_ID, "de_client_id");
var DE_REDIRECT_URI = "dhllogin://de.deutschepost.dhl/login";
var DE_SCOPE = "openid offline_access";
var DE_ACCOUNT_CLAIM = "post_number";
var DE_LOGIN_CLAIMS = JSON.stringify({
  id_token: {
    email: null,
    post_number: null,
    twofa: null,
    service_mask: null,
    deactivate_account: null,
    last_login: null,
    customer_type: null,
    display_name: null,
    data_confirmation_required: null
  }
});
var DE_TOKEN_HEADERS = {
  accept: "application/json, text/plain, */*",
  "content-type": "application/x-www-form-urlencoded",
  origin: "https://login.dhl.de",
  "user-agent": carrierKey(CARRIER_ID, "de_token_user_agent"),
  "accept-language": "en"
};
var DE_TRACKING_URL = "https://www.dhl.de/int-verfolgen/data/search";
var DE_TRACKING_HEADERS = {
  accept: "application/json",
  "content-type": "application/json",
  "user-agent": carrierKey(CARRIER_ID, "de_tracking_user_agent")
};
var DE_COOKIE_NAME = "dhli";
var DE_TOKEN_MARGIN_MS = 5 * 6e4;
var DE_TOKEN_LIFETIME_MS = 30 * 6e4;
var DE_ENRICH_LIMIT = 5;
var BERLIN = "Europe/Berlin";
function publicTrackingUrl(code) {
  return rulesTrackingUrl(CARRIER_ID, code);
}
function germanTrackingUrl(code) {
  return rulesTrackingUrl(CARRIER_ID, code, "de");
}
function dutchTrackingUrl(code, postcode) {
  return rulesTrackingUrl(CARRIER_ID, code, "nl", { postcode: postcode.replace(/\s/g, "") });
}

// providers/dhl_deutsche_post/util.ts
import { isObject } from "open-parcels/provider";
function asObject(value) {
  return isObject(value) ? value : null;
}
function asString(value) {
  return typeof value === "string" && value !== "" ? value : null;
}

// providers/dhl_deutsche_post/de-inbox.ts
import {
  RateLimitedError,
  SignInRejectedError,
  TransientError,
  UnexpectedResponseError,
  objects,
  readObject
} from "open-parcels/provider";
async function requestOnce(deps, idToken, pieceCode, cid) {
  const url = new URL(DE_TRACKING_URL);
  if (pieceCode !== null) {
    url.searchParams.set("piececode", pieceCode);
  }
  url.searchParams.set("noRedirect", "true");
  url.searchParams.set("language", "en");
  url.searchParams.set("cid", cid);
  return deps.http.request(url, {
    headers: { ...DE_TRACKING_HEADERS, cookie: `${DE_COOKIE_NAME}=${idToken}` },
    redirect: "manual"
  });
}
async function fetchEnvelope(deps, session, pieceCode = null, cid = "app") {
  let response = await requestOnce(deps, await session.idToken(), pieceCode, cid);
  if (response.status === 401) {
    response = await requestOnce(deps, await session.refresh(), pieceCode, cid);
    if (response.status === 401) {
      throw new SignInRejectedError("DHL refused the renewed session.");
    }
  }
  if (response.status !== 200) {
    throw new TransientError(`DHL's tracking endpoint answered HTTP ${response.status}.`);
  }
  const body = readObject(response, "DHL's tracking endpoint");
  if (body["rateLimited"] === true || body["isRateLimited"] === true) {
    throw new RateLimitedError("DHL's tracking endpoint reported a rate limit.", void 0);
  }
  if (!Array.isArray(body["sendungen"])) {
    throw new UnexpectedResponseError("DHL's tracking answer has no shipment list.");
  }
  return objects(body["sendungen"]);
}
var ARCHIVED = "ARCHIVIERT";
function activeElements(elements) {
  return elements.filter(
    (e) => asString(asObject(e["sendungsinfo"])?.["sendungsliste"])?.toUpperCase() !== ARCHIVED
  );
}
function needsEnrichment(element) {
  if (asObject(element["sendungNichtGefunden"]) !== null) {
    return false;
  }
  const details = asObject(element["sendungsdetails"]);
  if (details === null || asObject(details["sendungNichtGefunden"]) !== null) {
    return false;
  }
  return asObject(details["sendungsverlauf"]) === null;
}
function isNotFound(element) {
  if (asObject(element["sendungNichtGefunden"])?.["keineDatenVerfuegbar"] === true) {
    return true;
  }
  const verlauf = asObject(asObject(element["sendungsdetails"])?.["sendungsverlauf"]);
  if (verlauf === null) {
    return true;
  }
  const events = Array.isArray(verlauf["events"]) ? verlauf["events"] : [];
  return events.length === 0 && asString(verlauf["kurzStatus"]) === null;
}

// providers/dhl_deutsche_post/de-session.ts
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import {
  BoundSession,
  SignInRejectedError as SignInRejectedError2,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError2,
  num,
  parseJsonBody
} from "open-parcels/provider";
var signInStateSchema = z.object({ verifier: z.string(), state: z.string() });
var storedSchema = z.object({
  refreshToken: z.string(),
  idToken: z.string().nullable(),
  expiresAt: z.number()
});
function base64Url(bytes) {
  return bytes.toString("base64url");
}
function startSignIn() {
  const verifier = base64Url(randomBytes(48));
  const state = base64Url(randomBytes(24));
  const url = new URL(DE_AUTHORIZE_URL);
  const params = {
    response_type: "code",
    client_id: DE_CLIENT_ID,
    redirect_uri: DE_REDIRECT_URI,
    scope: DE_SCOPE,
    claims: DE_LOGIN_CLAIMS,
    code_challenge: base64Url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    state,
    nonce: base64Url(randomBytes(24)),
    prompt: "login"
  };
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return { url: url.toString(), state: { verifier, state } };
}
function idTokenClaims(idToken) {
  const payload = idToken.split(".")[1];
  if (payload === void 0) {
    return null;
  }
  return asObject(parseJsonBody(Buffer.from(payload, "base64url").toString("utf8")));
}
async function tokenEndpoint(http) {
  const response = await http.request(new URL(DE_DISCOVERY_URL), {
    headers: { accept: "application/json" }
  });
  if (response.status !== 200) {
    throw new TransientError2(`DHL's sign-in discovery answered HTTP ${response.status}.`);
  }
  const endpoint = asString(asObject(parseJsonBody(response.body))?.["token_endpoint"]);
  if (endpoint === null) {
    throw new UnexpectedResponseError2("DHL's sign-in discovery has no token endpoint.");
  }
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.hostname !== "login.dhl.de") {
    throw new UnexpectedResponseError2("DHL's token endpoint is not on login.dhl.de.");
  }
  return url;
}
async function postToken(http, form) {
  const response = await http.request(await tokenEndpoint(http), {
    method: "POST",
    headers: {
      ...DE_TOKEN_HEADERS,
      authorization: `Basic ${Buffer.from(`${DE_CLIENT_ID}:`).toString("base64")}`
    },
    body: new URLSearchParams({ redirect_uri: DE_REDIRECT_URI, ...form })
  });
  const body = asObject(parseJsonBody(response.body));
  const error = asString(body?.["error"]);
  if ((response.status === 400 || response.status === 401) && (error === "invalid_grant" || error === "unauthorized_client" || error === "invalid_client")) {
    throw new SignInRejectedError2(`DHL refused the sign-in (${error}).`);
  }
  if (response.status !== 200 || body === null) {
    throw new TransientError2(`DHL's token endpoint answered HTTP ${response.status}.`);
  }
  const idToken = asString(body["id_token"]);
  if (idToken === null) {
    throw new UnexpectedResponseError2("DHL's token response has no ID token.");
  }
  if (!(DE_ACCOUNT_CLAIM in (idTokenClaims(idToken) ?? {}))) {
    throw new SignInRejectedError2("DHL's ID token is no longer linked to the account.");
  }
  const expiresIn = num(body["expires_in"], { strings: false });
  return {
    idToken,
    refreshToken: asString(body["refresh_token"]),
    lifetimeMs: expiresIn === null ? DE_TOKEN_LIFETIME_MS : expiresIn * 1e3
  };
}
async function finishSignIn(http, rawState, pasted) {
  const expected = signInStateSchema.parse(rawState);
  const url = URL.parse(pasted.trim());
  if (url === null) {
    throw new SignInRejectedError2("The pasted text is not an address.");
  }
  const code = url.searchParams.get("code");
  if (url.searchParams.get("state") !== expected.state || code === null) {
    throw new SignInRejectedError2("The pasted address does not belong to this sign-in.");
  }
  const tokens = await postToken(http, {
    grant_type: "authorization_code",
    code,
    code_verifier: expected.verifier
  });
  if (tokens.refreshToken === null) {
    throw new SignInRejectedError2("DHL did not grant offline access.");
  }
  return { refreshToken: tokens.refreshToken };
}
var DeSession = class {
  constructor(deps, signedInWith) {
    this.deps = deps;
    this.#session = new BoundSession(deps.session, storedSchema, signedInWith);
    this.#stored = this.#session.load() ?? {
      refreshToken: signedInWith,
      idToken: null,
      expiresAt: 0
    };
  }
  deps;
  #session;
  #stored;
  async idToken() {
    const { idToken, expiresAt } = this.#stored;
    if (idToken !== null && this.deps.clock.now().getTime() < expiresAt - DE_TOKEN_MARGIN_MS) {
      return idToken;
    }
    return this.refresh();
  }
  /** Renews the ID token. Called once after DHL refused one; callers never loop on it. */
  async refresh() {
    const tokens = await postToken(this.deps.http, {
      grant_type: "refresh_token",
      refresh_token: this.#stored.refreshToken
    });
    this.#stored = {
      ...this.#stored,
      refreshToken: tokens.refreshToken ?? this.#stored.refreshToken,
      idToken: tokens.idToken,
      expiresAt: this.deps.clock.now().getTime() + tokens.lifetimeMs
    };
    await this.#session.save(this.#stored);
    return tokens.idToken;
  }
};

// providers/dhl_deutsche_post/de-live.ts
function describeLive(element) {
  const live = liveTracking(element);
  if (live === null) return null;
  return {
    state: asString(live["state"]),
    authorized: live["authorized"] === true,
    fields: Object.keys(live).sort()
  };
}
var ON_MAP = /* @__PURE__ */ new Set(["ok", "reduced"]);
var KNOWN = /* @__PURE__ */ new Set([...ON_MAP, "finished", "n/a", "notavailable", "invalid"]);
function liveTracking(element) {
  const details = element["sendungsdetails"];
  if (typeof details !== "object" || details === null || Array.isArray(details)) return null;
  const live = details["liveTracking"];
  return typeof live === "object" && live !== null && !Array.isArray(live) ? live : null;
}
function coordinates(value) {
  if (typeof value !== "object" || value === null) return null;
  const { lat, lng } = value;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { latitude: lat, longitude: lng };
}
function liveTargetOf(element) {
  const live = liveTracking(element);
  const pieceCode = asString(element["id"]);
  const state = live === null ? null : asString(live["state"]);
  if (live === null || pieceCode === null || state === null || !ON_MAP.has(state)) return null;
  return { ref: { pieceCode }, mapShown: live["authorized"] === true };
}
var BUCKETS = /^CD(10|20|30|40|50)$/;
var NEAR = /* @__PURE__ */ new Set(["CD01", "CD02"]);
function stopsOf(deps, live) {
  const countdown = live["countdown"];
  if (typeof countdown === "number" && Number.isInteger(countdown) && countdown >= 0) {
    return { stopsAway: countdown, stopsMore: false, message: null };
  }
  const key = asString(live["countdownTextKey"]);
  const bucket = key === null ? null : BUCKETS.exec(key);
  if (bucket?.[1] !== void 0) {
    return {
      stopsAway: Number(bucket[1]),
      stopsMore: true,
      message: `More than ${bucket[1]} stops away`
    };
  }
  if (key !== null && !NEAR.has(key)) deps.reportUnknown("live_countdown", key);
  return { stopsAway: null, stopsMore: false, message: null };
}
function delivered(element) {
  const details = element["sendungsdetails"];
  return typeof details === "object" && details !== null && details["istZugestellt"] === true;
}
function ended(state) {
  return {
    state,
    stopsAway: null,
    latitude: null,
    longitude: null,
    accuracy: null,
    positionAt: null,
    message: null
  };
}
function readingOf(deps, element) {
  const live = liveTracking(element);
  if (live === null) return delivered(element) ? ended("delivered") : null;
  const state = asString(live["state"]) ?? "";
  if (!KNOWN.has(state)) deps.reportUnknown("live_state", state);
  if (state === "finished") return ended(delivered(element) ? "delivered" : "ended");
  if (!ON_MAP.has(state) || live["authorized"] !== true) return null;
  const { stopsAway, stopsMore, message } = stopsOf(deps, live);
  const van = coordinates(live["tourCoords"]);
  return {
    state: stopsAway === 0 || live["countdownTextKey"] === "CD01" ? "next_stop" : "en_route",
    stopsAway,
    stopsMore,
    latitude: van?.latitude ?? null,
    longitude: van?.longitude ?? null,
    accuracy: null,
    // DHL sends no time with the position; the reading's own time stands for it.
    positionAt: null,
    message
  };
}
var LIVE_REFRESH_MS = 6e4;
var lastReadings = /* @__PURE__ */ new Map();
async function readDeLive(deps, refreshToken, target) {
  const ref = target.ref;
  const pieceCode = typeof ref?.pieceCode === "string" ? ref.pieceCode : null;
  if (pieceCode === null) return null;
  const now = deps.clock.now().getTime();
  const last = lastReadings.get(pieceCode);
  if (last !== void 0 && now - last.at < LIVE_REFRESH_MS) return last.reading;
  const session = new DeSession(deps, refreshToken);
  const element = (await fetchEnvelope(deps, session, pieceCode, "livetracking")).find(
    (entry2) => asString(entry2["id"]) === pieceCode
  );
  const reading = element === void 0 ? null : readingOf(deps, element);
  if (element !== void 0) {
    deps.logger.info(describeLive(element) ?? { state: null }, "DHL's courier map was read.");
  }
  lastReadings.set(pieceCode, { at: now, reading });
  return reading;
}

// providers/dhl_deutsche_post/de-normalize.ts
import {
  snapshot,
  objects as objects2,
  num as num2,
  textOf,
  unescapeHtml,
  isoTime,
  localDay,
  epoch,
  rulesStatus
} from "open-parcels/provider";
var INCOMING = /* @__PURE__ */ new Set(["ANKOMMEND", "EINGEHEND"]);
var OUTGOING = /* @__PURE__ */ new Set(["ABGEHEND", "AUSGEHEND"]);
var DROP_FROM_RAW = /abholcode(?!available)|pin$|liveTracking/i;
function ladderStatus(deps, verlauf) {
  const value = num2(verlauf["fortschritt"], { strings: false });
  const maximum = num2(verlauf["maximalFortschritt"], { strings: false }) ?? 5;
  if (value === null) {
    return null;
  }
  if (maximum !== 5) {
    deps.reportUnknown("de_maximal_fortschritt", String(maximum));
  }
  if (value >= maximum && maximum > 0) {
    return "delivered";
  }
  const mapped = rulesStatus("dhl_deutsche_post", { code: `fortschritt:${value}` });
  if (mapped === null) {
    deps.reportUnknown("de_fortschritt", String(value));
  }
  return mapped?.status ?? null;
}
function history(events) {
  const entries = [];
  for (const event of events) {
    const at = isoTime(event["datum"], { naive: { zone: BERLIN } });
    const html = asString(event["status"]);
    if (at !== null && html !== null) {
      const text8 = textOf(html);
      entries.push({
        at,
        status: rulesStatus("dhl_deutsche_post", { text: text8 })?.status ?? null,
        rawStatus: text8,
        location: null
      });
    }
  }
  return entries.sort((a, b) => epoch(a.at) - epoch(b.at));
}
function pickupPointFrom(events) {
  const latest = [...events].sort(
    (a, b) => epoch(isoTime(b["datum"], { naive: { zone: BERLIN } })) - epoch(isoTime(a["datum"], { naive: { zone: BERLIN } }))
  )[0];
  const anchor = /<a\b[^>]*>([\s\S]*?)<\/a>/i.exec(asString(latest?.["status"]) ?? "");
  return anchor?.[1] === void 0 ? null : textOf(anchor[1]) || null;
}
function window(zustellung, live) {
  let from = isoTime(zustellung["zustellzeitfensterVon"], { naive: { zone: BERLIN } });
  let to = isoTime(zustellung["zustellzeitfensterBis"], { naive: { zone: BERLIN } });
  const timeframe = live === null ? null : asObject(live["timeframe"]);
  if (timeframe !== null) {
    const liveFrom = isoTime(timeframe["from"], { naive: { zone: BERLIN } });
    const liveTo = isoTime(timeframe["to"], { naive: { zone: BERLIN } });
    if (liveFrom !== null && liveTo !== null) return { from: liveFrom, to: liveTo };
  }
  if (from === null && to === null) {
    from = isoTime(zustellung["zustellzeitfenster"], { naive: { zone: BERLIN } }) ?? isoTime(zustellung["zustelldatum"], { naive: { zone: BERLIN } });
  }
  if (from !== null && to === null) {
    to = localDay(from, BERLIN)?.to ?? null;
  }
  return { from, to };
}
function stripRaw(value) {
  if (Array.isArray(value)) {
    return value.map(stripRaw);
  }
  const object = asObject(value);
  if (object === null) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(object).filter(([key, item]) => typeof item === "boolean" || !DROP_FROM_RAW.test(key)).map(([key, item]) => [key, stripRaw(item)])
  );
}
function receiverOf(name, addressee) {
  const value = name ?? addressee;
  return value === null ? null : unescapeHtml(value);
}
function normalizeDe(deps, element) {
  const barcode = asString(element["id"]);
  if (barcode === null) {
    return null;
  }
  const info = asObject(element["sendungsinfo"]) ?? {};
  const details = asObject(element["sendungsdetails"]) ?? {};
  const verlauf = asObject(details["sendungsverlauf"]) ?? {};
  const zustellung = asObject(details["zustellung"]) ?? {};
  const events = objects2(verlauf["events"]);
  const richtung = asString(info["sendungsrichtung"])?.toUpperCase() ?? null;
  if (richtung !== null && !INCOMING.has(richtung) && !OUTGOING.has(richtung)) {
    deps.reportUnknown("de_sendungsrichtung", richtung);
  }
  const outgoing = richtung !== null && OUTGOING.has(richtung);
  const incoming = richtung !== null && INCOMING.has(richtung);
  const name = asString(info["sendungsname"]);
  const addressee = asString(asObject(details["panEmpfaenger"])?.["name"]);
  const ladder = outgoing ? null : ladderStatus(deps, verlauf);
  const flag = details["istZugestellt"];
  const returning = details["retoure"] === true || details["ruecksendung"] === true;
  const delivered2 = !returning && (typeof flag === "boolean" ? flag : ladder === "delivered");
  let status = delivered2 ? "delivered" : ladder;
  const texts = history(events);
  status ??= texts.findLast((e) => e.status !== null)?.status ?? null;
  let pickupPoint = null;
  const station = asString(zustellung["packageStationType"]);
  if (!delivered2 && status === "out_for_delivery" && station?.startsWith("PACKAGE_STATION") === true && zustellung["abholcodeAvailable"] === true) {
    status = "at_pickup_point";
    pickupPoint = pickupPointFrom(events);
  }
  if (returning) {
    status = "returning";
  }
  const planned = delivered2 ? { from: null, to: null } : window(zustellung, asObject(details["liveTracking"]));
  const rawStatus = asString(verlauf["status"]) ?? asString(verlauf["kurzStatus"]);
  return snapshot({
    carrier: "dhl_deutsche_post",
    trackingNumber: barcode,
    direction: outgoing ? "sending" : "receiving",
    status,
    rawStatus: rawStatus === null ? null : textOf(rawStatus),
    delivered: delivered2,
    deliveredAt: delivered2 ? isoTime(verlauf["datumAktuellerStatus"], { naive: { zone: BERLIN } }) : null,
    expectedFrom: planned.from,
    expectedTo: planned.to,
    pickup: status === "at_pickup_point",
    pickupPoint,
    url: germanTrackingUrl(barcode),
    // `sendungsname` names the other party: the sender of an incoming parcel, the recipient of
    // an outgoing one. With no known direction it is left out rather than guessed.
    sender: incoming && name !== null ? unescapeHtml(name) : null,
    receiver: receiverOf(outgoing ? name : null, addressee),
    history: texts,
    raw: stripRaw(element)
  });
}

// providers/dhl_deutsche_post/de-account.ts
function liveOf(deps, element) {
  const live = describeLive(element);
  if (live !== null) deps.logger.info(live, "DHL's courier map for an account parcel.");
  return liveTargetOf(element);
}
async function fetchDeAccount(deps, refreshToken) {
  const session = new DeSession(deps, refreshToken);
  const elements = activeElements(await fetchEnvelope(deps, session));
  const snapshots = [];
  let lookups = 0;
  for (let element of elements) {
    const id = asString(element["id"]);
    if (id !== null && needsEnrichment(element) && lookups < DE_ENRICH_LIMIT) {
      lookups += 1;
      const detailed = (await fetchEnvelope(deps, session, id)).find(
        (e) => asString(e["id"]) === id
      );
      element = detailed ?? element;
    }
    if (needsEnrichment(element) || !isNotFound(element)) {
      const parcel = normalizeDe(deps, element);
      if (parcel !== null) {
        snapshots.push({ ...parcel, live: liveOf(deps, element) });
      }
    }
  }
  return { snapshots, complete: true };
}

// providers/dhl_deutsche_post/email-rules.ts
var DHL_EMAIL_RULES = [
  {
    id: "parcel-dhl",
    name: "DHL parcel notifications",
    kind: "parcel",
    senders: {
      addresses: ["donotreply_odd@dhl.com", "noreply.odd@dhl.com", "pl.no.reply@dhl.com"],
      domains: ["dhl.de"]
    },
    carrier: "dhl_deutsche_post",
    extractors: ["detect_tracking_numbers"],
    extract: {
      tracking_url: [
        {
          pattern: '(?<tracking_url>https://(?:www\\.|nolp\\.)?dhl\\.(?:de|com)/[^\\s"<>]+)',
          in: ["text", "html"]
        }
      ],
      arrival: [
        {
          pattern: "(?<arrival>(?:voraussichtlich|zustellung|kommt|ankunft|scheduled for delivery|arriving|delivery)[^\\n]{0,80})",
          in: ["subject", "text"]
        }
      ]
    },
    status_keywords: [
      {
        status: "returning",
        patterns: ["zurück an den absender|rücksendung an|returned to (?:the )?sender"]
      },
      {
        status: "at_pickup_point",
        patterns: [
          "zur abholung bereit|liegt .{0,60}zur abholung|abholbereit|ready for collection|czeka na odbiór"
        ]
      },
      {
        status: "problem",
        patterns: [
          "nicht zugestellt werden|zustellversuch|could not be delivered|delivery attempt"
        ]
      },
      {
        status: "delivered",
        patterns: ["wurden? zugestellt|zugestellt am|ha(?:s|ve) been delivered|została doręczona"]
      },
      {
        status: "out_for_delivery",
        patterns: [
          "komm(?:t|en) heute|(?:wird|werden) heute zugestellt|in zustellung|scheduled for delivery today|zostanie dziś"
        ]
      },
      {
        status: "in_transit",
        patterns: [
          "komm(?:t|en) (?:morgen|bald|am)|(?:ist|sind) unterwegs|paketankündigung|on (?:its|their) way|w drodze"
        ]
      }
    ],
    require: ["tracking_number"],
    tests: [
      {
        fixture: "dhl-de-announcement.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-dhl",
            kind: "parcel",
            carrier: "dhl_deutsche_post",
            trackingNumbers: ["00340434123456789012"],
            orderNumbers: [],
            status: "in_transit",
            arrival: {
              from: "2026-11-19T00:00:00+01:00",
              to: "2026-11-20T00:00:00+01:00",
              allDay: true
            },
            trackingUrl: "https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=00340434123456789012"
          }
        ]
      },
      {
        fixture: "dhl-de-today.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-dhl",
            carrier: "dhl_deutsche_post",
            trackingNumbers: ["340011223348"],
            status: "out_for_delivery",
            arrival: {
              from: "2026-11-18T14:00:00+01:00",
              to: "2026-11-18T18:00:00+01:00",
              allDay: false
            }
          }
        ]
      },
      {
        fixture: "dhl-de-packstation.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-dhl",
            trackingNumbers: ["JJD0012345678901"],
            status: "at_pickup_point"
          }
        ]
      },
      {
        fixture: "dhl-com-delivered.eml",
        expect: [
          {
            ruleId: "parcel-dhl",
            trackingNumbers: ["LX123123120DE"],
            status: "delivered"
          }
        ]
      },
      {
        fixture: "dhl-pl-delivered.eml",
        expect: [
          {
            ruleId: "parcel-dhl",
            trackingNumbers: ["00340434987654321012"],
            status: "delivered"
          }
        ]
      },
      {
        fixture: "dhl-de-multiple.eml",
        expect: [
          {
            ruleId: "parcel-dhl",
            carrier: "dhl_deutsche_post",
            trackingNumbers: [
              "00340434111111111117",
              "00340434222222222224",
              "00340434333333333331",
              "00340434121212121212",
              "00340434123456789012"
            ],
            status: "in_transit"
          }
        ]
      },
      {
        fixture: "dhl-com-multiple.eml",
        expect: [
          {
            ruleId: "parcel-dhl",
            carrier: "dhl_deutsche_post",
            trackingNumbers: ["LX123123120DE", "00340434111111111117", "00340434222222222224"],
            status: "in_transit"
          }
        ]
      }
    ]
  }
];

// providers/dhl_deutsche_post/iberia.ts
import {
  snapshot as snapshot2,
  TransientError as TransientError3,
  UnexpectedResponseError as UnexpectedResponseError3,
  weightKg,
  asArray,
  asObject as asObject2,
  isObject as isObject2,
  num as num3,
  readJson,
  rulesStatus as rulesStatus2,
  text,
  parseLocal
} from "open-parcels/provider";
var IBERIA_HOST = "clientesparcel.dhl.es";
var IBERIA_URL = `https://${IBERIA_HOST}/LiveTracking.GTW/api/shipment-detail`;
var ZONE = "Europe/Madrid";
function iberiaShaped(code) {
  return /^[A-Z0-9]{8,40}$/.test(code);
}
async function fetchIberia(deps, code) {
  const url = new URL(IBERIA_URL);
  url.searchParams.set("number", code);
  const response = await deps.http.request(url, {
    headers: { accept: "application/json", "accept-language": "en-US" }
  });
  if (response.status === 204 || response.status === 409) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError3(`DHL Iberia answered HTTP ${response.status}.`);
  }
  if (!(response.headers.get("content-type") ?? "").includes("application/json")) {
    throw new UnexpectedResponseError3("DHL Iberia answered with something other than JSON.");
  }
  const body = readJson(response, "DHL Iberia");
  return isObject2(body) && text(body["ExpeditionNumber"])?.toUpperCase() === code ? body : null;
}
var iberia = (key, report) => {
  if (key === null) {
    return null;
  }
  const mapped = rulesStatus2("dhl_deutsche_post", { code: `iberia:${key}` });
  if (mapped === null) {
    report?.(`iberia:${key}`);
  }
  return mapped;
};
function mapEvent(event, report) {
  const code = text(event["Code"]);
  if (code !== null) {
    return iberia(code, report)?.status ?? null;
  }
  const solution = rulesStatus2("dhl_deutsche_post", {
    code: `iberia:solution:${text(event["SolutionCode"]) ?? ""}`
  });
  if (solution !== null) {
    return solution.status;
  }
  return iberia(text(event["Description"]), report)?.status ?? null;
}
function wording(event) {
  const description = text(event["Description"]);
  const town = text(event["Town"]);
  return description !== null && town !== null && / (at|in|from)$/.test(description) ? `${description} ${town}` : description;
}
function eventTime(event) {
  const date = text(event["Date"]);
  return date === null ? null : parseLocal(`${date} ${text(event["Time"]) ?? "00:00"}`, ZONE, "DMY");
}
function normalizeIberia(deps, code, raw) {
  const report = (key) => {
    deps.reportUnknown("status_code", key);
  };
  const events = asArray(raw["Tracking"]).filter(isObject2);
  const newest = events[0];
  const mapped = events.map((event, index) => ({
    event,
    status: mapEvent(event, index === 0 ? report : void 0)
  }));
  const decided = mapped.find((m) => m.status !== null);
  let status = events.length === 0 ? "registered" : decided?.status ?? null;
  if (status === "in_transit" && mapped.some((m) => m.status === "returning")) {
    status = "returning";
  }
  const delivered2 = status === "delivered";
  const pickup = raw["DeliveredInServicePoint"] === true || // Codes that put the parcel on its way to, or at, a ServicePoint carry `pickup`.
  events.some((e) => iberia(text(e["Code"]))?.pickup === true);
  const history3 = mapped.flatMap(({ event, status: eventStatus }) => {
    const at = eventTime(event);
    const rawStatus = wording(event);
    return at === null || rawStatus === null ? [] : [{ at, rawStatus, status: eventStatus, location: text(event["Town"]) }];
  });
  const weight = num3(raw["Weight"], { decimalComma: true });
  return snapshot2({
    carrier: "dhl_deutsche_post",
    trackingNumber: code,
    status,
    rawStatus: newest === void 0 ? null : wording(newest),
    delivered: delivered2,
    deliveredAt: delivered2 && decided !== void 0 ? eventTime(decided.event) : null,
    pickup,
    pickupPoint: pickup ? text(asObject2(raw["ServicePoint"])["Name"]) : null,
    url: publicTrackingUrl(code),
    weightKg: weightKg(weight, "kg"),
    history: history3,
    raw
  });
}

// providers/dhl_deutsche_post/nl-account.ts
import {
  CookieJar,
  SignInRejectedError as SignInRejectedError3,
  TransientError as TransientError5,
  UnexpectedResponseError as UnexpectedResponseError5,
  asObject as asObject3,
  isoTime as isoTime3,
  objects as objects4,
  readJson as readJson2,
  restoreJar,
  serializeJar,
  snapshot as snapshot4,
  text as text2
} from "open-parcels/provider";

// providers/dhl_deutsche_post/gateway.ts
import {
  snapshot as snapshot3,
  TransientError as TransientError4,
  UnexpectedResponseError as UnexpectedResponseError4,
  objects as objects3,
  parseJsonBody as parseJsonBody2,
  isoTime as isoTime2,
  rulesStatus as rulesStatus3
} from "open-parcels/provider";
async function fetchGateway(deps, codes2) {
  const found = /* @__PURE__ */ new Map();
  for (let start = 0; start < codes2.length; start += GATEWAY_BATCH) {
    const batch = codes2.slice(start, start + GATEWAY_BATCH);
    const url = new URL(GATEWAY_URL);
    url.searchParams.set("key", batch.join(","));
    const response = await deps.http.request(url, { headers: { accept: "application/json" } });
    if (response.status === 404) {
      continue;
    }
    if (response.status !== 200) {
      throw new TransientError4(`The DHL gateway answered HTTP ${response.status}.`);
    }
    const body = parseJsonBody2(response.body);
    if (!Array.isArray(body)) {
      throw new UnexpectedResponseError4("The DHL gateway did not answer with a list.");
    }
    for (const item of objects3(body)) {
      const barcode = asString(item["barcode"]);
      if (barcode !== null) {
        found.set(barcode.toUpperCase(), item);
      }
    }
  }
  return found;
}
function mapEvent2(deps, event) {
  const status = asString(event["status"]);
  const category = asString(event["category"]);
  const fine = status === null ? null : rulesStatus3("dhl_deutsche_post", { code: status });
  if (status !== null && fine === null) {
    deps.reportUnknown("gateway_status", status);
  }
  const mapped = fine ?? (category === null ? null : rulesStatus3("dhl_deutsche_post", { code: category }));
  if (mapped === null && category !== null) {
    deps.reportUnknown("gateway_category", category);
  }
  return mapped?.status ?? null;
}
function normalizeGateway(deps, code, raw) {
  const events = objects3(raw["events"]);
  const history3 = [];
  for (const event of events) {
    const at = isoTime2(event["timestamp"], { naive: "reject" });
    if (at !== null) {
      history3.push({
        at,
        status: mapEvent2(deps, event),
        rawStatus: asString(event["status"]) ?? asString(event["category"]) ?? "",
        location: null
      });
    }
  }
  const last = events.at(-1);
  const deliveredAt = isoTime2(raw["deliveredAt"], { naive: "reject" });
  const latest = last === void 0 ? null : mapEvent2(deps, last);
  const status = deliveredAt !== null && latest === null ? "delivered" : latest;
  const delivered2 = status === "delivered";
  const pickup = status === "at_pickup_point";
  return snapshot3({
    carrier: "dhl_deutsche_post",
    trackingNumber: code,
    status,
    rawStatus: last === void 0 ? null : asString(last["status"]) ?? asString(last["category"]),
    delivered: delivered2,
    deliveredAt: delivered2 ? deliveredAt : null,
    expectedFrom: delivered2 ? null : isoTime2(last?.["momentIndication"], { naive: "reject" }),
    pickup,
    url: publicTrackingUrl(code),
    history: history3,
    raw
  });
}

// providers/dhl_deutsche_post/nl-account.ts
var NL_HOST = "my.dhlecommerce.nl";
var LOGIN_URL = `https://${NL_HOST}/api/user/login`;
var PARCELS_URL = `https://${NL_HOST}/receiver-parcel-api/parcels`;
var SENT_LIMIT = 250;
var SENT_URL = `https://${NL_HOST}/api/orders/sentShipments?max=${String(SENT_LIMIT)}`;
var XSRF_COOKIE = "XSRF-TOKEN";
var UTC = { naive: "utc" };
async function logIn(http, jar, credentials) {
  const response = await http.request(new URL(LOGIN_URL), {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ email: credentials.email, password: credentials.password }),
    jar
  });
  if (response.status === 401 || response.status === 403) {
    throw new SignInRejectedError3(`DHL refused the email and password (HTTP ${response.status}).`);
  }
  if (response.status !== 200) {
    throw new TransientError5(`DHL's login answered HTTP ${response.status}.`);
  }
}
function nlSignIn(options) {
  return {
    type: "interactive",
    id: "nl_account",
    label: "DHL Netherlands account (email and password)",
    kinds: ["account"],
    when: options.when,
    start: () => Promise.resolve({
      step: {
        kind: "form",
        fields: [
          { name: "email", label: "Email", type: "email" },
          { name: "password", label: "Password", type: "password" }
        ],
        message: "The email and password of your my.dhlecommerce.nl account."
      },
      state: null
    }),
    async continue(context, _state, input) {
      const credentials = { email: input["email"] ?? "", password: input["password"] ?? "" };
      await logIn(context.http, new CookieJar(), credentials);
      return { secret: { nl: credentials } };
    }
  };
}
async function xsrf(jar) {
  const cookies = await jar.getCookies(`https://${NL_HOST}/`);
  const token = cookies.find((cookie) => cookie.key === XSRF_COOKIE)?.value;
  return token === void 0 ? {} : { "x-xsrf-token": token };
}
async function getJson(deps, jar, credentials, url, budget) {
  for (; ; ) {
    const response = await deps.http.request(new URL(url), {
      headers: { accept: "application/json", ...await xsrf(jar) },
      jar
    });
    if (response.status === 401 || response.status === 403) {
      if (budget.relogged) {
        throw new SignInRejectedError3("DHL refused a fresh login session.");
      }
      budget.relogged = true;
      await logIn(deps.http, jar, credentials);
      await deps.session.save(serializeJar(jar));
      continue;
    }
    if (response.status !== 200) {
      throw new TransientError5(`DHL's account answered HTTP ${response.status}.`);
    }
    return readJson2(response, "DHL");
  }
}
function deliveryWindow(parcel) {
  const indication = asObject3(parcel["receivingTimeIndication"]);
  const type = text2(indication["indicationType"]);
  if (type === "MomentIndication") {
    return { from: isoTime3(indication["moment"], UTC), to: null };
  }
  if (type === "IntervalIndication") {
    return { from: isoTime3(indication["start"], UTC), to: isoTime3(indication["end"], UTC) };
  }
  return { from: null, to: null };
}
function trackingUrl(parcel, barcode) {
  const postal = text2(asObject3(asObject3(parcel["receiver"])["address"])["postalCode"]) ?? text2(asObject3(asObject3(parcel["destination"])["address"])["postalCode"]);
  return postal === null ? null : dutchTrackingUrl(barcode, postal);
}
function normalizeNl(deps, parcel, sent) {
  const barcode = text2(parcel["barcode"]);
  if (barcode === null) {
    return null;
  }
  const status = mapEvent2(deps, parcel);
  const delivered2 = text2(parcel["category"]) === "DELIVERED";
  const destination = asObject3(parcel["destination"]);
  const pickup = text2(destination["locationType"]) === "SERVICEPOINT";
  const window2 = deliveryWindow(parcel);
  return snapshot4({
    carrier: "dhl_deutsche_post",
    trackingNumber: barcode,
    direction: sent || parcel["isReturn"] === true ? "sending" : "receiving",
    // A finished return also says DELIVERED: it is back with the sender.
    status: delivered2 ? "delivered" : status,
    rawStatus: text2(parcel["status"]) ?? text2(parcel["category"]),
    delivered: delivered2,
    deliveredAt: delivered2 ? window2.from : null,
    expectedFrom: delivered2 ? null : window2.from,
    expectedTo: delivered2 ? null : window2.to,
    pickup,
    pickupPoint: pickup ? text2(destination["name"]) : null,
    sender: text2(asObject3(parcel["sender"])["name"]),
    receiver: text2(asObject3(parcel["receiver"])["name"]),
    url: trackingUrl(parcel, barcode),
    raw: parcel
  });
}
async function fetchNlAccount(deps, credentials) {
  const jar = restoreJar(deps.session.load());
  const budget = { relogged: false };
  const received = asObject3(await getJson(deps, jar, credentials, PARCELS_URL, budget))["parcels"];
  const sent = await getJson(deps, jar, credentials, SENT_URL, budget);
  if (!Array.isArray(received) || !Array.isArray(sent)) {
    throw new UnexpectedResponseError5("DHL's account answered without parcel lists.");
  }
  await deps.session.save(serializeJar(jar));
  const snapshots = [
    ...objects4(received).map((parcel) => normalizeNl(deps, parcel, false)),
    ...objects4(sent).filter((shipment) => text2(shipment["type"]) === "outgoing").map((shipment) => normalizeNl(deps, shipment, true))
  ].filter((parcel) => parcel !== null);
  return { snapshots, complete: sent.length < SENT_LIMIT };
}

// providers/dhl_deutsche_post/pl-account.ts
import { randomUUID } from "node:crypto";
import { z as z2 } from "zod";
import {
  BoundSession as BoundSession2,
  asArray as asList2,
  asObject as asObject6,
  CookieJar as CookieJar2,
  isObject as isObject4,
  isoTime as isoTime5,
  restoreJar as restoreJar2,
  serializeJar as serializeJar2,
  SignInRejectedError as SignInRejectedError4,
  snapshot as snapshot6,
  TransientError as TransientError8,
  UnexpectedResponseError as UnexpectedResponseError8,
  unknownReporter,
  text as text5
} from "open-parcels/provider";

// providers/dhl_deutsche_post/pl-public.ts
import {
  asArray as asList,
  asObject as asObject5,
  isObject as isObject3,
  isoTime as isoTime4,
  parseJsonBody as parseJsonBody3,
  ruleFieldsStatus,
  snapshot as snapshot5,
  TransientError as TransientError7,
  UnexpectedResponseError as UnexpectedResponseError7,
  text as text4
} from "open-parcels/provider";

// providers/dhl_deutsche_post/pl-altcha.ts
import { createHash as createHash2 } from "node:crypto";
import {
  asObject as asObject4,
  num as num4,
  text as text3,
  TransientError as TransientError6,
  UnexpectedResponseError as UnexpectedResponseError6
} from "open-parcels/provider";
var MAX_NUMBER_CAP = 2e6;
var DEFAULT_BUDGET_MS = 4e3;
var CHECK_EVERY = 2048;
function yieldToEventLoop() {
  return new Promise((resolve) => setImmediate(resolve));
}
async function solveAltcha(challenge, options = {}) {
  const entry2 = asObject4(challenge);
  const salt = text3(entry2["salt"], { numbers: false });
  const target = text3(entry2["challenge"], { numbers: false })?.toLowerCase() ?? null;
  const algorithm = text3(entry2["algorithm"], { numbers: false });
  const signature = text3(entry2["signature"], { numbers: false });
  const maximum = num4(entry2["maxnumber"]);
  if (salt === null || target === null || signature === null || algorithm?.toUpperCase() !== "SHA-256" || maximum === null || !Number.isInteger(maximum) || maximum < 0) {
    throw new UnexpectedResponseError6("Mój DHL sent an Altcha challenge of an unknown shape.");
  }
  if (maximum > MAX_NUMBER_CAP) {
    throw new UnexpectedResponseError6("Mój DHL's Altcha challenge asks for too much work.");
  }
  const started = performance.now();
  const elapsed = options.elapsed ?? (() => performance.now() - started);
  const budget = options.budgetMs ?? DEFAULT_BUDGET_MS;
  for (let number = 0; number <= maximum; number += 1) {
    if (number % CHECK_EVERY === 0) {
      if (elapsed() > budget) {
        throw new TransientError6("Mój DHL's Altcha challenge took too long to solve.");
      }
      if (number > 0) {
        await yieldToEventLoop();
      }
    }
    if (createHash2("sha256").update(`${salt}${String(number)}`).digest("hex") === target) {
      const payload = { algorithm, challenge: target, number, salt, signature };
      return Buffer.from(JSON.stringify(payload)).toString("base64");
    }
  }
  throw new UnexpectedResponseError6("Mój DHL's Altcha challenge has no solution.");
}

// providers/dhl_deutsche_post/pl-public.ts
var PL_HOST = "mojdhl.pl";
var PL_API = `https://${PL_HOST}/api/dhl/public`;
var MIN_CODE_LENGTH = 11;
async function plCall(http, path, request = {}) {
  const url = new URL(`${PL_API}${path}`);
  url.search = new URLSearchParams(request.query ?? {}).toString();
  const response = await http.request(url, {
    method: request.method ?? "GET",
    headers: {
      accept: "application/json",
      "accept-language": "pl-PL",
      ...request.body === void 0 ? {} : { "content-type": "application/json" },
      ...request.headers
    },
    ...request.body === void 0 ? {} : { body: JSON.stringify(request.body) },
    ...request.jar === void 0 ? {} : { jar: request.jar }
  });
  return { status: response.status, body: parseJsonBody3(response.body) };
}
async function captcha(http, jar) {
  const { status, body } = await plCall(
    http,
    "/auth/captcha/challenge",
    jar === void 0 ? {} : { jar }
  );
  if (status !== 200 || !isObject3(body)) {
    throw new TransientError7(`Mój DHL's challenge answered HTTP ${status}.`);
  }
  return await solveAltcha(body);
}
async function postStatus(http, codes2) {
  const body = Object.fromEntries(
    codes2.map((code, index) => [`number${String(index + 1)}`, code])
  );
  body["captcha-payload"] = await captcha(http);
  return plCall(http, "/shipment/status", { method: "POST", body });
}
function rejected(codes2, body) {
  const errors = asObject5(asObject5(body)["errors"]);
  return new Set(
    Object.keys(errors).map((key) => /^number(\d+)$/.exec(key)?.[1]).map((index) => index === void 0 ? void 0 : codes2[Number(index) - 1]).filter((code) => code !== void 0)
  );
}
async function lookUpPublic(http, keys) {
  let codes2 = keys.filter((code) => code.length >= MIN_CODE_LENGTH);
  const found = /* @__PURE__ */ new Map();
  if (codes2.length === 0) {
    return found;
  }
  let answer = await postStatus(http, codes2);
  if (answer.status === 422) {
    const refused = rejected(codes2, answer.body);
    if (refused.size === 0) {
      throw new UnexpectedResponseError7("Mój DHL refused the lookup without naming a number.");
    }
    codes2 = codes2.filter((code) => !refused.has(code));
    if (codes2.length === 0) {
      return found;
    }
    answer = await postStatus(http, codes2);
  }
  if (answer.status !== 200) {
    throw new TransientError7(`Mój DHL's lookup answered HTTP ${answer.status}.`);
  }
  if (!Array.isArray(answer.body)) {
    throw new UnexpectedResponseError7("Mój DHL's lookup answered without a list.");
  }
  for (const item of answer.body.filter(isObject3)) {
    const number = text4(item["number"]);
    const shipment = asList(item["shipments"]).find(isObject3);
    if (number !== null && codes2.includes(number) && shipment !== void 0) {
      found.set(number, shipment);
    }
  }
  return found;
}
function plStatus(raw, step, report) {
  const byCode = raw === null ? null : ruleFieldsStatus("dhl_deutsche_post", { pl_status: raw });
  if (raw !== null && byCode === null) {
    report(raw);
  }
  return byCode ?? (step === null ? null : ruleFieldsStatus("dhl_deutsche_post", { pl_step: step }));
}
var utc = (value) => isoTime4(value, { naive: "utc" });
function publicSnapshot(code, raw, report) {
  const status = plStatus(text4(raw["status"]), text4(raw["timelineStep"]), report);
  const delivered2 = status === "delivered";
  const shipmentNumber = text4(raw["shipmentNumber"]);
  return snapshot5({
    carrier: "dhl_deutsche_post",
    trackingNumber: code,
    externalRef: shipmentNumber !== null && shipmentNumber !== code ? shipmentNumber : null,
    status,
    rawStatus: text4(raw["step"]) ?? text4(raw["status"]),
    delivered: delivered2,
    deliveredAt: delivered2 ? utc(raw["receiptDateUtc"]) ?? utc(raw["deliveryDateUtc"]) : null,
    expectedFrom: delivered2 ? null : utc(raw["planOfDeliveryFromUtc"]),
    expectedTo: delivered2 ? null : utc(raw["planOfDeliveryToUtc"]),
    pickup: status === "at_pickup_point",
    sender: text4(raw["sender"]),
    raw: Object.fromEntries(Object.entries(raw).filter(([key]) => key !== "shipmentPin"))
  });
}

// providers/dhl_deutsche_post/pl-account.ts
var DEVICE_NAME = "open-parcels";
var flowState = z2.object({
  deviceId: z2.string(),
  phone: z2.string().optional(),
  jar: z2.unknown()
});
async function adoptToken(jar, token) {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new UnexpectedResponseError8("Mój DHL answered a token that is not a JWT.");
  }
  const origin = `https://${PL_HOST}/`;
  await jar.setCookie(
    `access-token=${parts.slice(0, 2).join(".")}; Domain=${PL_HOST}; Path=/; Secure`,
    origin
  );
  await jar.setCookie(
    `access-signature=${parts[2] ?? ""}; Domain=${PL_HOST}; Path=/; Secure`,
    origin
  );
}
function plSignIn(scope) {
  return {
    type: "interactive",
    id: "pl_account",
    label: "Mój DHL account (Poland, SMS code)",
    kinds: ["account"],
    ...scope,
    start: () => Promise.resolve({
      step: {
        kind: "form",
        fields: [{ name: "phone", label: "Phone number (Poland, 9 digits)", type: "tel" }]
      },
      state: { deviceId: randomUUID(), jar: serializeJar2(new CookieJar2()) }
    }),
    async continue(context, raw, input) {
      const state = flowState.parse(raw);
      const jar = restoreJar2(state.jar);
      if (state.phone === void 0) {
        const phone = (input["phone"] ?? "").replace(/\D/g, "").slice(-9);
        let last = null;
        for (const [path, body] of [
          ["/auth/validate-account", { phoneNumber: phone, prefix: "48" }],
          ["/auth/generate-code", { phoneNumber: phone, prefix: "48", isMobileDevice: false }]
        ]) {
          const answer2 = await plCall(context.http, path, {
            method: "POST",
            jar,
            body: { ...body, "captcha-payload": await captcha(context.http, jar) }
          });
          if (answer2.status !== 200 || !isObject4(answer2.body)) {
            throw new TransientError8(`Mój DHL ${path} answered HTTP ${answer2.status}.`);
          }
          last = answer2.body;
        }
        if (asObject6(last)["responseCode"] !== 0) {
          throw new SignInRejectedError4("Mój DHL declined to send an SMS to this number.");
        }
        return {
          step: { kind: "otp_code", channel: "sms", destination: null },
          state: { ...state, phone, jar: serializeJar2(jar) }
        };
      }
      const answer = await plCall(context.http, "/auth/validate-code", {
        method: "POST",
        jar,
        body: {
          phoneNumber: state.phone,
          prefix: "48",
          smsCode: (input["code"] ?? "").trim(),
          deviceId: state.deviceId,
          deviceName: DEVICE_NAME,
          rememberMe: true,
          "captcha-payload": await captcha(context.http, jar)
        }
      });
      const token = text5(asObject6(asObject6(answer.body)["token"])["token"]);
      if (answer.status === 403) {
        throw new UnexpectedResponseError8("Mój DHL /auth/validate-code answered HTTP 403.");
      }
      if (![200, 400, 401].includes(answer.status)) {
        throw new TransientError8(`Mój DHL /auth/validate-code answered HTTP ${answer.status}.`);
      }
      if (answer.status !== 200 || asObject6(answer.body)["success"] !== true) {
        throw new SignInRejectedError4("Mój DHL did not accept the SMS code.");
      }
      if (token === null) {
        throw new UnexpectedResponseError8("Mój DHL accepted the SMS code but sent no token.");
      }
      await adoptToken(jar, token);
      return { secret: { pl: { deviceId: state.deviceId, jar: serializeJar2(jar) } } };
    }
  };
}
var storedSchema2 = z2.object({ jar: z2.unknown() });
async function bearer(context, signedIn, jar) {
  const device = { deviceId: signedIn.deviceId, deviceName: DEVICE_NAME };
  const refreshed = await plCall(context.http, "/auth/refresh", { jar, query: device });
  let token = text5(asObject6(refreshed.body)["token"]);
  if (refreshed.status === 401 || refreshed.status === 403) {
    const recovered = await plCall(context.http, "/auth/recover", {
      method: "POST",
      jar,
      body: device
    });
    if ([400, 401, 403].includes(recovered.status)) {
      throw new SignInRejectedError4("The Mój DHL session expired; sign in with an SMS code again.");
    }
    if (recovered.status !== 200) {
      throw new TransientError8(`Mój DHL recover answered HTTP ${recovered.status}.`);
    }
    token = text5(asObject6(recovered.body)["token"]);
  } else if (refreshed.status !== 200) {
    throw new TransientError8(`Mój DHL refresh answered HTTP ${refreshed.status}.`);
  }
  if (token === null) {
    throw new UnexpectedResponseError8("Mój DHL gave no token.");
  }
  await adoptToken(jar, token);
  return token;
}
function accountSnapshot(raw, report) {
  const number = text5(raw["shipmentNumber"]);
  if (number === null) {
    return null;
  }
  const timeline = asObject6(raw["menuTimelineLabel"]);
  const status = plStatus(text5(raw["status"]), text5(timeline["status"]), report);
  const delivered2 = status === "delivered";
  return snapshot6({
    carrier: "dhl_deutsche_post",
    trackingNumber: number,
    status,
    rawStatus: text5(raw["status"]),
    delivered: delivered2,
    deliveredAt: delivered2 ? isoTime5(timeline["dateUtc"], { naive: "utc" }) : null,
    pickup: status === "at_pickup_point",
    sender: text5(raw["sender"]),
    // The locker PIN never leaves the provider.
    raw: Object.fromEntries(Object.entries(raw).filter(([key]) => key !== "shipmentPin"))
  });
}
async function fetchPlAccount(context, signedIn) {
  const session = new BoundSession2(context.session, storedSchema2, JSON.stringify(signedIn.jar));
  const jar = restoreJar2((session.load() ?? signedIn).jar);
  try {
    const token = await bearer(context, signedIn, jar);
    const headers = { authorization: `Bearer ${token}` };
    const own2 = await plCall(context.http, "/user/shipment/v2.1/list/incoming/active/1", {
      method: "POST",
      headers,
      body: { shipmentFilterTypes: [], shipmentFilterStatuses: [], page: 1 }
    });
    const observed = await plCall(
      context.http,
      "/user/shipment/observed/v1.0/list/incoming/active",
      {
        method: "POST",
        headers,
        body: {}
      }
    );
    for (const answer of [own2, observed]) {
      if (answer.status === 401 || answer.status === 403) {
        throw new SignInRejectedError4("Mój DHL refused a freshly refreshed session.");
      }
    }
    if (own2.status !== 200 || !isObject4(own2.body)) {
      throw new TransientError8(`Mój DHL's inbox answered HTTP ${own2.status}.`);
    }
    if (observed.status !== 200) {
      context.logger.warn(
        { status: observed.status },
        "Mój DHL's list of observed parcels was unavailable."
      );
    }
    const merged = /* @__PURE__ */ new Map();
    for (const item of [
      ...observed.status === 200 ? asList2(observed.body) : [],
      ...asList2(own2.body["shipments"])
    ]) {
      const number = isObject4(item) ? text5(item["shipmentNumber"]) : null;
      if (number !== null && isObject4(item)) {
        merged.set(number, item);
      }
    }
    const report = unknownReporter(context, "status_code");
    const snapshots = [...merged.values()].map((raw) => accountSnapshot(raw, report)).filter((parcel) => parcel !== null);
    return { snapshots, complete: false };
  } finally {
    await session.save({ jar: serializeJar2(jar) });
  }
}

// providers/dhl_deutsche_post/sweden.ts
import {
  snapshot as snapshot7,
  TransientError as TransientError9,
  asArray as asArray2,
  asObject as asObject7,
  isObject as isObject5,
  isoTime as isoTime6,
  readJson as readJson3,
  ruleFieldsStatus as ruleFieldsStatus2,
  text as text6
} from "open-parcels/provider";
var SWEDEN_HOST = "hamta.dhl.com";
var SWEDEN_URL = `https://${SWEDEN_HOST}/api/v1/shipment`;
var CODE_LENGTH = 10;
var HOME_METHODS = /* @__PURE__ */ new Set(["HOME_DELIVERY", "RETURN_HOME_DELIVERY", "RETURN_SERVICEPOINT"]);
function swedenShaped(code) {
  return code.length === CODE_LENGTH && /^[A-Z0-9]+$/.test(code);
}
async function fetchSweden(deps, codes2) {
  const shaped = codes2.filter(swedenShaped);
  const found = /* @__PURE__ */ new Map();
  if (shaped.length === 0) {
    return found;
  }
  const url = new URL(SWEDEN_URL);
  for (const code of shaped) {
    url.searchParams.append("ids", code);
  }
  const response = await deps.http.request(url, { headers: { accept: "application/json" } });
  if (response.status === 404) {
    return found;
  }
  if (response.status !== 200) {
    throw new TransientError9(`DHL Freight Sweden answered HTTP ${response.status}.`);
  }
  for (const item of asArray2(readJson3(response, "DHL Freight Sweden"))) {
    const code = text6(asObject7(item)["trackingNumber"]);
    if (code !== null && isObject5(item) && shaped.includes(code)) {
      found.set(code, item);
    }
  }
  return found;
}
var codes = (event) => [event["statusCode"], event["reasonCode"]];
function mapEvent3(event, method) {
  const [status, reason] = codes(event);
  if (typeof status !== "number") {
    return null;
  }
  return ruleFieldsStatus2("dhl_deutsche_post", {
    swedenStatus: String(status),
    ...typeof reason === "number" ? { swedenReason: String(reason) } : {},
    ...method === null ? {} : { delivery: HOME_METHODS.has(method) ? "home" : "servicepoint" }
  });
}
var isHandover = (event, method) => mapEvent3(event, method) === "delivered";
function overall(raw, events, method, report) {
  if (raw["isCollected"] === true) {
    return "delivered";
  }
  if (raw["isTimeout"] === true) {
    return "returning";
  }
  if (raw["isTerminated"] === true) {
    return "problem";
  }
  if (raw["isReadyForCollection"] === true) {
    return "at_pickup_point";
  }
  const newest = events.at(-1);
  if (newest === void 0) {
    return "registered";
  }
  const status = mapEvent3(newest, method);
  if (status === null) {
    const [code, reason] = codes(newest);
    report(`sweden:${String(code)}/${String(reason)}`);
  }
  return status === null || status === "delivered" ? "in_transit" : status;
}
function party(raw, type) {
  const found = asArray2(raw["parties"]).find((p) => asObject7(p)["type"] === type);
  return text6(asObject7(found)["name"]);
}
function normalizeSweden(deps, code, raw) {
  const method = text6(raw["deliveryMethod"]);
  const events = asArray2(raw["events"]).filter(isObject5).sort((a, b) => (text6(a["occuredAtTime"]) ?? "").localeCompare(text6(b["occuredAtTime"]) ?? ""));
  const status = overall(raw, events, method, (key) => {
    deps.reportUnknown("status_code", key);
  });
  const delivered2 = status === "delivered";
  const handover = events.findLast((e) => isHandover(e, method)) ?? events.at(-1);
  const pickup = method !== null && !HOME_METHODS.has(method);
  const history3 = events.flatMap((event) => {
    const at = isoTime6(event["occuredAtTime"], { naive: "utc", epoch: "ms" });
    const rawStatus = text6(event["eventText"]);
    return at === null || rawStatus === null ? [] : [{ at, rawStatus, status: mapEvent3(event, method), location: null }];
  });
  return snapshot7({
    carrier: "dhl_deutsche_post",
    trackingNumber: code,
    status,
    rawStatus: text6(events.at(-1)?.["eventText"]),
    delivered: delivered2,
    deliveredAt: delivered2 ? isoTime6(handover?.["occuredAtTime"], { naive: "utc", epoch: "ms" }) : null,
    pickup,
    pickupPoint: pickup ? text6(asObject7(raw["servicePoint"])["name"]) : null,
    url: publicTrackingUrl(code),
    sender: party(raw, "CZ"),
    receiver: party(raw, "CN"),
    history: history3.reverse(),
    raw
  });
}

// providers/dhl_deutsche_post/post-constants.ts
var LABEL = "Deutsche Post";
var TRACKING_HOST = "www.deutschepost.de";
var TRACKING_URL = `https://${TRACKING_HOST}/int-verfolgen/data/search`;
var BATCH = 10;
var LANGUAGES = ["de", "en"];
var DEFAULT_LANGUAGE = "de";
function publicTrackingUrl2(code, language = DEFAULT_LANGUAGE) {
  const url = new URL(`https://${TRACKING_HOST}/${language}/s/sendungsverfolgung/verfolgen.html`);
  url.searchParams.set("piececode", code);
  return url.toString();
}

// providers/dhl_deutsche_post/post-email-rules.ts
var DEUTSCHE_POST_EMAIL_RULES = [
  {
    id: "parcel-deutsche-post",
    name: "Deutsche Post notifications",
    kind: "parcel",
    senders: { domains: ["deutschepost.de"] },
    carrier: "dhl_deutsche_post",
    extractors: ["detect_tracking_numbers"],
    extract: {
      tracking_url: [
        {
          pattern: '(?<tracking_url>https://(?:www\\.|nolp\\.)?(?:deutschepost\\.de|dhl\\.de)/[^\\s"<>]+)',
          in: ["text", "html"]
        }
      ]
    },
    status_keywords: [
      {
        status: "returning",
        patterns: [
          "zurück an den absender|an den absender zurückgesandt|returned to (?:the )?sender"
        ]
      },
      {
        status: "at_pickup_point",
        patterns: ["zur abholung|ready for (?:pick-?up|collection)"]
      },
      {
        status: "problem",
        patterns: ["nicht zugestellt werden|could not be delivered"]
      },
      {
        status: "delivered",
        patterns: ["wurden? zugestellt|ha(?:s|ve) been delivered"]
      },
      {
        status: "registered",
        patterns: ["an dhl übergeben|eingeliefert|handed over to dhl|has been posted"]
      }
    ],
    require: ["tracking_number"],
    tests: [
      {
        fixture: "deutsche-post-handover.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-deutsche-post",
            kind: "parcel",
            carrier: "dhl_deutsche_post",
            trackingNumbers: ["00340434123456789012"],
            orderNumbers: [],
            status: "registered",
            trackingUrl: "https://nolp.dhl.de/nextt-online-public/set_identcodes.do?lang=de&idc=00340434123456789012&cid=vlsmail"
          }
        ]
      },
      {
        fixture: "deutsche-post-einschreiben.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-deutsche-post",
            kind: "parcel",
            carrier: "dhl_deutsche_post",
            trackingNumbers: ["RR473124829DE"],
            orderNumbers: [],
            status: "registered",
            trackingUrl: "https://www.deutschepost.de/de/s/sendungsverfolgung/verfolgen.html?piececode=RR473124829DE"
          }
        ]
      }
    ]
  }
];

// providers/dhl_deutsche_post/post-formats.ts
var TRACKING_URL2 = "https://www.deutschepost.de/de/s/sendungsverfolgung/verfolgen.html?piececode=%s";
var DEUTSCHE_POST_FORMATS = {
  name: "Deutsche Post",
  courier_code: "dhl_deutsche_post",
  tracking_numbers: [
    {
      name: "Deutsche Post letter (S10)",
      id: "deutsche_post_s10",
      description: "UPU S10 number of a letter posted in Germany: two letters, eight digits, a check digit and DE. R: Einschreiben (registered letter, also with Rückschein), L: Warenpost International Premium and other tracked letters, U: Warenpost International Economy, V: insured letter (Wert), N: Nachnahme. C and E (parcels, EMS) are DHL's.",
      regex: [
        "\\s*(?<ServiceType>[LNRUV]\\s*[A-Z]\\s*)(?<SerialNumber>([0-9]\\s*){8})",
        "(?<CheckDigit>[0-9]\\s*)(?<CountryCode>D\\s*E)"
      ],
      validation: { checksum: { name: "s10" } },
      tracking_url: TRACKING_URL2,
      test_numbers: {
        valid: ["RR123456785DE", "rr 12 345 678 5 de", "LE000000005DE", "UF000000005DE"],
        invalid: ["RR123456784DE", "CQ123456785DE", "RR123456785AT", "RR12345678DE"]
      }
    },
    {
      name: "Deutsche Post Matrixcode",
      id: "deutsche_post_matrixcode",
      description: "20-character code of a letter franked with a Matrixcode stamp, an Internetmarke or a Prio label: a letter A to F, then 19 hexadecimal characters. Only basic tracking, without a delivery scan. Starting with a letter, it never collides with a 20-digit NVE.",
      regex: ["\\s*(?<SerialNumber>[A-F]([0-9A-F]\\s*){19})"],
      validation: {},
      tracking_url: TRACKING_URL2,
      test_numbers: {
        valid: ["A0012345D60000123CEC", "F10119D695001234AF5A"],
        invalid: ["00340434123456789012", "G0012345D60000123CEC", "A0012345D60000123CE"]
      }
    }
  ]
};
var S10_WEIGHTS = [8, 6, 4, 2, 3, 5, 9, 7];
function s10CheckDigit(serial) {
  let sum = 0;
  for (const [index, weight] of S10_WEIGHTS.entries()) {
    sum += Number(serial[index]) * weight;
  }
  const rest = 11 - sum % 11;
  return rest === 10 ? 0 : rest === 11 ? 5 : rest;
}
var COMPILED = DEUTSCHE_POST_FORMATS.tracking_numbers.map((entry2) => ({
  entry: entry2,
  pattern: new RegExp(`^${entry2.regex.join("")}$`, "i")
}));
function normalizeCode(code) {
  return code.replace(/\s+/g, "").toUpperCase();
}
function formatOf(code) {
  const compact = normalizeCode(code);
  for (const { entry: entry2, pattern } of COMPILED) {
    const found = pattern.exec(compact);
    if (found === null) {
      continue;
    }
    if (entry2.validation.checksum?.name === "s10") {
      const serial = found.groups?.["SerialNumber"] ?? "";
      if (s10CheckDigit(serial) !== Number(found.groups?.["CheckDigit"])) {
        continue;
      }
    }
    return entry2.id;
  }
  return null;
}
function isDeutschePostCode(code) {
  return formatOf(code) !== null;
}

// providers/dhl_deutsche_post/post-tracking.ts
import {
  asObject as asObject8,
  epoch as epoch2,
  isObject as isObject6,
  isoTime as isoTime7,
  num as num5,
  objects as objects5,
  readObject as readObject2,
  RateLimitedError as RateLimitedError2,
  snapshot as snapshot8,
  text as text7,
  textOf as textOf2,
  trackBatches,
  TransientError as TransientError10,
  UnexpectedResponseError as UnexpectedResponseError9
} from "open-parcels/provider";

// providers/dhl_deutsche_post/post-status.ts
var entry = (text8, status) => ({
  match: { text: text8, flags: ["i"] },
  status
});
var DEUTSCHE_POST_STATUS = {
  carrier: "dhl_deutsche_post",
  entries: [
    // Returns first: their sentences also say "zugestellt" / "delivered".
    entry(
      "zurückgesandt und dem absender .{0,40}zugestellt|returned (?:and delivered )?to (?:the )?sender",
      "returning"
    ),
    entry(
      "an den absender zurückgesandt|wird .{0,30}zurückgesandt|(?:being|will be) returned to (?:the )?sender",
      "returning"
    ),
    entry(
      "weder dem empfänger noch dem absender|neither to the recipient nor to the sender",
      "problem"
    ),
    // Collected by the recipient: delivered.
    entry(
      "aus der packstation abgeholt|über das postfach ausgeliefert|collected from the packstation|delivered (?:via|through) the po box",
      "delivered"
    ),
    entry(
      "zur abholung|liegt .{0,80}bereit|ready for (?:pick-?up|collection)|available for collection",
      "at_pickup_point"
    ),
    entry(
      "konnte nicht zugestellt werden|zustellung wurde verschoben|could not be delivered|delivery (?:was|has been) postponed",
      "problem"
    ),
    entry(
      "empfang der sendung wurde .{0,40}bestätigt|wurde zugestellt|receipt .{0,40}confirmed|(?:has been|was) delivered",
      "delivered"
    ),
    entry(
      "in der zustellung|in die zustellung|being delivered|out for delivery",
      "out_for_delivery"
    ),
    // Rückschein events follow the delivery; they say nothing new about the letter.
    entry("rückschein|return receipt", "delivered"),
    entry("eingeliefert|(?:has been|was) posted|handed in|accepted", "registered"),
    entry(
      "briefzentrum|logistikzentrum|zielregion|zielland|nachgesandt|transportbehälter|gebucht|gestartet|gelandet|angekommen|weiterleitung|letter cent(?:re|er)|logistics cent(?:re|er)|destination (?:region|country)|forwarded|container|booked|departed|landed|arrived",
      "in_transit"
    )
  ],
  tests: [
    { input: { text: "Die Sendung wurde eingeliefert." }, status: "registered" },
    { input: { text: "The item was posted." }, status: "registered" },
    {
      input: { text: "Die Sendung wurde im Briefzentrum bearbeitet. (Einschreiben)" },
      status: "in_transit"
    },
    {
      input: {
        text: "Ihre Sendung wurde am 02.12.2026 in unserem Logistikzentrum bearbeitet und hat die Zielregion erreicht."
      },
      status: "in_transit"
    },
    {
      input: {
        text: "Ihre Sendung wurde am 02.12.2026 in unserem Logistikzentrum bearbeitet und geht am 02.12.2026 in die Zustellung."
      },
      status: "out_for_delivery"
    },
    { input: { text: "Die Sendung befindet sich in der Zustellung." }, status: "out_for_delivery" },
    { input: { text: "The item is being delivered." }, status: "out_for_delivery" },
    { input: { text: "Die Sendung wurde zugestellt." }, status: "delivered" },
    { input: { text: "The item has been delivered." }, status: "delivered" },
    {
      input: { text: "Der Empfang der Sendung wurde vom Kunden am 03.12.2026 bestätigt" },
      status: "delivered"
    },
    {
      input: { text: "Die Sendung wurde am 03.12.2026 über das Postfach ausgeliefert." },
      status: "delivered"
    },
    {
      input: {
        text: "Der Empfänger wurde benachrichtigt. Die Sendung liegt zur Abholung in der zuständigen Filiale bereit."
      },
      status: "at_pickup_point"
    },
    {
      input: {
        text: "Die Sendung wurde in die Packstation eingelegt und liegt zur Abholung bereit."
      },
      status: "at_pickup_point"
    },
    { input: { text: "Die Zustellung wurde verschoben." }, status: "problem" },
    {
      input: {
        text: "Die Sendung konnte nicht zugestellt werden und wird an den Absender zurückgesandt."
      },
      status: "returning"
    },
    {
      input: { text: "Die Sendung wurde zurückgesandt und dem Absender am 09.12.2026 zugestellt." },
      status: "returning"
    },
    {
      input: { text: "Ein Rückschein wurde erstellt und in den Versand gegeben." },
      status: "delivered"
    },
    {
      input: {
        text: "Die Sendung wurde im internationalen Logistikzentrum zur Weiterbeförderung in das Zielland übergeben."
      },
      status: "in_transit"
    },
    { input: { text: "Die Sendung ist mit dem Flug LH 0000 gestartet." }, status: "in_transit" },
    { input: { text: "Sendung wurde gewogen" }, status: null }
  ]
};
var COMPILED2 = DEUTSCHE_POST_STATUS.entries.map((item) => ({
  pattern: new RegExp(item.match.text, item.match.flags.join("")),
  status: item.status
}));
function textStatus(text8) {
  const folded = text8.replace(/\s+/g, " ").trim();
  return COMPILED2.find((item) => item.pattern.test(folded))?.status ?? null;
}

// providers/dhl_deutsche_post/post-tracking.ts
var DROP_FROM_RAW2 = /abholcode(?!available)|pin$|liveTracking/i;
async function fetchBatch(deps, codes2, language) {
  const url = new URL(TRACKING_URL);
  url.searchParams.set("piececode", codes2.join(","));
  url.searchParams.set("language", language);
  url.searchParams.set("noRedirect", "true");
  const response = await deps.http.request(url, {
    headers: { accept: "application/json" },
    redirect: "manual"
  });
  if (response.status === 429) {
    throw new RateLimitedError2(`${LABEL} answered HTTP 429.`, void 0);
  }
  if (response.status !== 200) {
    throw new TransientError10(`${LABEL}'s tracking answered HTTP ${response.status}.`);
  }
  const body = readObject2(response, `${LABEL}'s tracking`);
  if (body["rateLimited"] === true) {
    throw new RateLimitedError2(`${LABEL}'s tracking reported a rate limit.`, void 0);
  }
  if (!Array.isArray(body["sendungen"])) {
    throw new UnexpectedResponseError9(`${LABEL}'s tracking answer has no shipment list.`);
  }
  const found = /* @__PURE__ */ new Map();
  for (const element of objects5(body["sendungen"])) {
    const searched = text7(asObject8(element["sendungsinfo"])["gesuchteSendungsnummer"]) ?? text7(element["id"]);
    if (searched !== null && !notFound(element)) {
      found.set(normalizeCode(searched), element);
    }
  }
  return found;
}
function notFound(element) {
  return isObject6(element["sendungNichtGefunden"]) || element["nichtAnzeigen"] === true;
}
function history2(deps, events) {
  const entries = [];
  for (const event of events) {
    const at = isoTime7(event["datum"], { naive: { zone: BERLIN } });
    const html = text7(event["status"]);
    if (at === null || html === null) {
      continue;
    }
    const sentence = textOf2(html);
    const status = textStatus(sentence);
    if (status === null) {
      deps.reportUnknown("status_text", sentence);
    }
    entries.push({ at, status, rawStatus: sentence, location: text7(event["ort"]) });
  }
  return entries.sort((a, b) => epoch2(a.at) - epoch2(b.at));
}
function ladderStatus2(verlauf) {
  const value = num5(verlauf["fortschritt"], { strings: false });
  if (value === null) {
    return null;
  }
  return value === 0 ? "registered" : "in_transit";
}
function stripRaw2(value) {
  if (Array.isArray(value)) {
    return value.map(stripRaw2);
  }
  if (!isObject6(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).filter(([key, item]) => typeof item === "boolean" || !DROP_FROM_RAW2.test(key)).map(([key, item]) => [key, stripRaw2(item)])
  );
}
function normalize(deps, code, element, language) {
  const details = asObject8(element["sendungsdetails"]);
  const verlauf = asObject8(details["sendungsverlauf"]);
  const texts = history2(deps, objects5(verlauf["events"]));
  const currentHtml = text7(verlauf["status"]) ?? text7(verlauf["kurzStatus"]);
  const current = currentHtml === null ? null : textOf2(currentHtml);
  const returning = details["retoure"] === true || details["ruecksendung"] === true;
  const flagged = details["istZugestellt"] === true;
  let status;
  if (returning) {
    status = "returning";
  } else if (flagged) {
    status = "delivered";
  } else {
    status = texts.findLast((e) => e.status !== null)?.status ?? (current === null ? null : textStatus(current)) ?? ladderStatus2(verlauf);
  }
  const delivered2 = status === "delivered";
  const deliveredAt = delivered2 ? isoTime7(verlauf["datumAktuellerStatus"], { naive: { zone: BERLIN } }) ?? texts.findLast((e) => e.status === "delivered")?.at ?? null : null;
  const echoed = text7(asObject8(details["sendungsnummern"])["sendungsnummer"]);
  return snapshot8({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: current ?? texts.at(-1)?.rawStatus ?? null,
    delivered: delivered2,
    deliveredAt,
    pickup: status === "at_pickup_point",
    url: publicTrackingUrl2(normalizeCode(code), language),
    history: texts,
    externalRef: echoed === null || normalizeCode(echoed) === normalizeCode(code) ? null : echoed,
    raw: stripRaw2(element)
  });
}
var EVERY_CODE = /^/u;
async function trackCodes(deps, barcodes, language) {
  const letters = barcodes.filter((code) => isDeutschePostCode(normalizeCode(code)));
  return trackBatches(
    letters,
    { plausible: EVERY_CODE, normalize: normalizeCode },
    BATCH,
    async (keys) => {
      const found = await fetchBatch(deps, keys, language);
      return new Map(
        keys.map((key) => {
          const element = found.get(key);
          return [key, element === void 0 ? null : normalize(deps, key, element, language)];
        })
      );
    }
  );
}

// providers/dhl_deutsche_post/tracking.ts
import {
  mergeSnapshots,
  trackEach
} from "open-parcels/provider";

// providers/dhl_deutsche_post/unified.ts
import {
  own,
  SignInRejectedError as SignInRejectedError5,
  snapshot as snapshot9,
  TransientError as TransientError11,
  UnexpectedResponseError as UnexpectedResponseError10,
  objects as objects6,
  num as num6,
  parseJsonBody as parseJsonBody4,
  isoTime as isoTime8,
  epoch as epoch3,
  rulesStatus as rulesStatus4
} from "open-parcels/provider";
var KG_PER_UNIT = {
  kg: 1,
  g: 1e-3,
  lb: 0.45359237,
  lbs: 0.45359237,
  oz: 0.028349523125
};
async function fetchUnified(deps, apiKey, code) {
  const url = new URL(UNIFIED_URL);
  url.searchParams.set("trackingNumber", code);
  url.searchParams.set("language", "en");
  const response = await deps.http.request(url, {
    headers: { "DHL-API-Key": apiKey, accept: "application/json" }
  });
  if (response.status === 401 || response.status === 403) {
    throw new SignInRejectedError5("DHL rejected the API key.");
  }
  if (response.status === 404) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError11(`The DHL tracking API answered HTTP ${response.status}.`);
  }
  const body = asObject(parseJsonBody4(response.body));
  if (body === null) {
    throw new UnexpectedResponseError10("The DHL tracking API did not answer with an object.");
  }
  const shipments = objects6(body["shipments"]);
  if (shipments.length === 0) {
    return null;
  }
  const compact = (value) => value.replace(/\s+/g, "").toUpperCase();
  const match = shipments.find((s) => {
    const id = asString(s["id"]);
    return id !== null && compact(id) === compact(code);
  });
  if (match === void 0) {
    throw new UnexpectedResponseError10("The DHL tracking API answered without the asked code.");
  }
  return match;
}
function mapCode(deps, status) {
  const code = asString(status["statusCode"]);
  if (code === null) {
    return null;
  }
  const mapped = rulesStatus4("dhl_deutsche_post", { code });
  if (mapped === null) {
    deps.reportUnknown("unified_status_code", code);
  }
  return mapped?.status ?? null;
}
function weightKg2(details) {
  const weight = asObject(details?.["weight"]);
  const value = num6(weight?.["value"], { strings: false });
  const unit = (asString(weight?.["unitText"]) ?? "").trim().toLowerCase();
  const factor = own(KG_PER_UNIT, unit);
  return value === null || factor === void 0 ? null : Math.round(value * factor * 1e3) / 1e3;
}
function location(event) {
  const address = asObject(asObject(event["location"])?.["address"]);
  return asString(address?.["addressLocality"]);
}
function normalizeUnified(deps, code, shipment) {
  const status = asObject(shipment["status"]) ?? {};
  const history3 = [];
  for (const event of objects6(shipment["events"])) {
    const at = isoTime8(event["timestamp"], { naive: "reject" });
    if (at !== null) {
      history3.push({
        at,
        status: mapCode(deps, event),
        rawStatus: asString(event["status"]) ?? asString(event["statusCode"]) ?? "",
        location: location(event)
      });
    }
  }
  history3.sort((a, b) => epoch3(a.at) - epoch3(b.at));
  const mapped = mapCode(deps, status);
  const delivered2 = asString(status["statusCode"]) === "delivered";
  const frame = asObject(shipment["estimatedDeliveryTimeFrame"]);
  const eta = isoTime8(shipment["estimatedTimeOfDelivery"], { naive: "reject" });
  const from = isoTime8(frame?.["estimatedFrom"], { naive: "reject" }) ?? eta;
  const to = isoTime8(frame?.["estimatedThrough"], { naive: "reject" }) ?? eta;
  const deliveredAt = delivered2 ? history3.findLast((e) => e.status === "delivered")?.at ?? isoTime8(status["timestamp"], { naive: "reject" }) : null;
  return snapshot9({
    carrier: "dhl_deutsche_post",
    trackingNumber: code,
    status: mapped,
    rawStatus: asString(status["status"]) ?? asString(status["statusCode"]),
    delivered: delivered2,
    deliveredAt,
    expectedFrom: delivered2 ? null : from,
    expectedTo: delivered2 ? null : to,
    url: publicTrackingUrl(code),
    weightKg: weightKg2(asObject(shipment["details"])),
    history: history3,
    raw: shipment
  });
}

// providers/dhl_deutsche_post/tracking.ts
var NO_REGIONAL = { iberia: false, sweden: false, poland: false };
var EVERY_CODE2 = /^/u;
function normalizeCode2(code) {
  return code.replace(/\s+/g, "").toUpperCase();
}
async function trackCodes2(deps, apiKey, barcodes, regional = NO_REGIONAL) {
  const keys = barcodes.map(normalizeCode2);
  const gateway = await fetchGateway(deps, keys);
  const sweden = regional.sweden ? await fetchSweden(deps, keys) : /* @__PURE__ */ new Map();
  const poland = regional.poland && apiKey === null ? await lookUpPublic(deps.http, keys) : /* @__PURE__ */ new Map();
  const reportPl = (key) => {
    deps.reportUnknown("status_code", key);
  };
  const options = { plausible: EVERY_CODE2, normalize: normalizeCode2, dedupe: false };
  return trackEach(barcodes, options, async (key, code) => {
    const answers = [];
    const fromGateway = gateway.get(key);
    if (fromGateway !== void 0) {
      answers.push({ backend: "gateway", parcel: normalizeGateway(deps, code, fromGateway) });
    }
    const fromSweden = sweden.get(key);
    if (fromSweden !== void 0) {
      answers.push({ backend: "sweden", parcel: normalizeSweden(deps, code, fromSweden) });
    }
    const fromPoland = poland.get(key);
    if (fromPoland !== void 0) {
      answers.push({ backend: "poland", parcel: publicSnapshot(code, fromPoland, reportPl) });
    }
    if (regional.iberia && iberiaShaped(key)) {
      const fromIberia = await fetchIberia(deps, key);
      if (fromIberia !== null) {
        answers.push({ backend: "iberia", parcel: normalizeIberia(deps, code, fromIberia) });
      }
    }
    if (apiKey !== null) {
      const shipment = await fetchUnified(deps, apiKey, key);
      if (shipment !== null) {
        answers.push({ backend: "unified", parcel: normalizeUnified(deps, code, shipment) });
      }
    }
    return mergeSnapshots(answers, ["sender", "receiver", "weightKg"]);
  });
}

// providers/dhl_deutsche_post/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // DHL Express
  {
    pattern: /^(?<SerialNumber>([0-9]){9,10})(?<CheckDigit>([0-9]))$/u,
    checksum: { name: "mod7", modulo: 7 }
  },
  // DHL Paket (NVE)
  {
    pattern: /^(?<SerialNumber>00340434([0-9]){11})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false
    }
  },
  // DHL Paket (customer SSCC)
  {
    pattern: /^(?<SerialNumber>00([0-9]){17})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false
    }
  },
  // DHL Paket (12)
  {
    pattern: /^(?<SerialNumber>([0-9]){11})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 4,
      odds_multiplier: 9,
      reverse: false
    }
  },
  // S10 (DE)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>DE)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/dhl_deutsche_post/index.ts
var secretSchema = z3.object({
  refreshToken: z3.string().min(1).optional().meta({ title: "Refresh token" }),
  apiKey: z3.string().min(1).optional().meta({ title: "API key" }),
  nl: z3.object({
    email: z3.string().min(1).meta({ title: "Email" }),
    password: z3.string().min(1).meta({ title: "Password" })
  }).optional().meta({ title: "DHL Netherlands account" }),
  pl: z3.object({
    deviceId: z3.string().min(1).meta({ title: "Device ID" }),
    jar: z3.unknown().meta({ title: "Cookies" })
  }).optional().meta({ title: "Mój DHL account" })
}).nullable();
var configSchema = z3.looseObject({
  /**
   * Regional DHL networks to ask as well, for parcels the gateway does not know: `ES`/`PT`
   * (DHL eCommerce Iberia), `SE` (DHL Freight Sweden) and `PL` (Mój DHL's public lookup, behind a
   * proof-of-work challenge). Off by default, so codes are not
   * sent to back ends that cannot know them.
   */
  regions: z3.array(z3.enum(["ES", "PT", "SE", "PL"])).optional().meta({
    title: "Regions",
    description: "Regional DHL networks to ask as well. PL: Mój DHL's public lookup asks every client to compute a proof of work first (up to 2,000,000 SHA-256 hashes, at most 4 seconds of CPU per lookup), which open-parcels does; it never answers a challenge meant for a person. With a DHL API key (optional sign-in) Polish parcels come from DHL's official API instead, without the proof of work."
  }),
  /** Which DHL account an account connection reads: dhl.de (default), my.dhlecommerce.nl or mojdhl.pl. */
  account: z3.enum(["de", "nl", "pl"]).optional().meta({ title: "Account" }),
  /** The language of Deutsche Post's letter event texts. It only changes display texts. */
  language: z3.enum(LANGUAGES).optional().meta({ title: "Language" })
});
var dhlDeutschePost = defineCarrier({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  emailRules: [...DHL_EMAIL_RULES, ...DEUTSCHE_POST_EMAIL_RULES],
  signIn: [
    pastedRedirect({
      id: "de_account",
      label: "DHL Germany account (sign in in your browser)",
      kinds: ["account"],
      when: (config) => config.account !== "nl" && config.account !== "pl",
      // DHL ends a finished sign-in on a blank page; reopening the address reaches the callback.
      resumeOnBlankPage: true,
      start: () => Promise.resolve(startSignIn()),
      finish: (context, state, pasted) => finishSignIn(context.http, state, pasted)
    }),
    nlSignIn({ when: (config) => config.account === "nl" }),
    plSignIn({ when: (config) => config.account === "pl" }),
    {
      type: "api_key",
      id: "tracking_api_key",
      label: "DHL API key (optional)",
      kinds: ["tracking"],
      fields: z3.object({
        apiKey: z3.string().min(1).meta({ title: "DHL API key" }).meta({ title: "API key" })
      })
    }
  ],
  http: {
    // Conservative: these are free services; nothing here needs to be fast.
    limits: {
      "api-gw.dhlparcel.nl": { intervalMs: 6e3, burst: 2 },
      // The official API's free tier allows about one call per five seconds.
      "api-eu.dhl.com": { intervalMs: 6e3, burst: 1 },
      "login.dhl.de": { intervalMs: 5e3, burst: 2 },
      "www.dhl.de": { intervalMs: 6e3, burst: 2 },
      [NL_HOST]: { intervalMs: 6e3, burst: 2 },
      [IBERIA_HOST]: { intervalMs: 6e3, burst: 2 },
      [SWEDEN_HOST]: { intervalMs: 6e3, burst: 2 },
      [PL_HOST]: { intervalMs: 8e3, burst: 2 },
      // A free public page behind a bot check.
      [TRACKING_HOST]: { intervalMs: 8e3, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  async fetchAccount(context) {
    if (context.config.account === "nl") {
      const credentials = context.secret?.nl;
      if (credentials === void 0) {
        throw new SignInRejectedError6("Sign in to your DHL Netherlands account first.");
      }
      return fetchNlAccount(context, credentials);
    }
    if (context.config.account === "pl") {
      const signedIn = context.secret?.pl;
      if (signedIn === void 0) {
        throw new SignInRejectedError6("Sign in to your Mój DHL account first.");
      }
      return fetchPlAccount(context, signedIn);
    }
    const refreshToken = context.secret?.refreshToken;
    if (refreshToken === void 0) {
      throw new SignInRejectedError6("Sign in to your DHL account first.");
    }
    return fetchDeAccount(context, refreshToken);
  },
  async readLive(context, target) {
    const refreshToken = context.secret?.refreshToken;
    if (context.config.account === "nl" || context.config.account === "pl") return null;
    if (refreshToken === void 0) return null;
    return readDeLive(context, refreshToken, target);
  },
  async track(context, barcodes) {
    const letters = barcodes.filter((code) => isDeutschePostCode(code));
    const parcels = barcodes.filter((code) => !isDeutschePostCode(code));
    const regions = new Set(context.config.regions ?? []);
    const fromDhl = parcels.length === 0 ? null : await trackCodes2(context, context.secret?.apiKey ?? null, parcels, {
      iberia: regions.has("ES") || regions.has("PT"),
      sweden: regions.has("SE"),
      poland: regions.has("PL")
    });
    const fromPost = letters.length === 0 ? null : await trackCodes(context, letters, context.config.language ?? DEFAULT_LANGUAGE);
    const skipped = fromDhl?.asked !== void 0 || fromPost?.asked !== void 0;
    return {
      snapshots: [...fromDhl?.snapshots ?? [], ...fromPost?.snapshots ?? []],
      complete: !skipped,
      ...skipped ? { asked: [...fromDhl?.asked ?? parcels, ...fromPost?.asked ?? letters] } : {}
    };
  }
});

// dhl_deutsche_post.entry.ts
var values = Object.values(dhl_deutsche_post_exports);
var objects7 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects7.length > 1 || objects7.length === 0 && functions.length !== 1) {
  throw new Error("providers/dhl_deutsche_post/index.ts must export one provider");
}
var dhl_deutsche_post_entry_default = objects7.length === 1 ? objects7[0] : functions[0]();
export {
  dhl_deutsche_post_entry_default as default
};
