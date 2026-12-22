// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/amazon/index.ts
var amazon_exports = {};
__export(amazon_exports, {
  amazonCarrier: () => amazonCarrier
});
import {
  carrierKey as carrierKey2,
  loadRules,
  defineCarrier,
  pastedRedirect,
  SignInRejectedError as SignInRejectedError5
} from "open-parcels/provider";
import { z as z5 } from "zod";

// providers/amazon/account.ts
import {
  mapStatus as mapStatus4,
  CaptchaError as CaptchaError2,
  SignInRejectedError as SignInRejectedError3,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError2
} from "open-parcels/provider";

// providers/amazon/auth.ts
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  carrierKey,
  SignInRejectedError,
  TransientError,
  UnexpectedResponseError
} from "open-parcels/provider";
var APP_NAME = "open-parcels";
var DEVICE_NAME = "open-parcels";
var LANDING_URL = "https://www.amazon.com/ap/maplanding";
var GLOBAL_API_HOST = "api.amazon.com";
var CODE_PARAM = "openid.oa2.authorization_code";
var appKey = (name) => carrierKey("amazon", name);
function tokenFields() {
  const sdkVersion = appKey("sdk_version");
  return {
    app_name: APP_NAME,
    app_version: appKey("app_version"),
    "di.sdk.version": sdkVersion,
    package_name: appKey("package_name"),
    "di.hw.version": "iPhone",
    platform: "iOS",
    "di.os.name": "iOS",
    "di.os.version": appKey("os_version"),
    current_version: sdkVersion,
    previous_version: sdkVersion
  };
}
var signInStateSchema = z.object({
  deviceSerial: z.string().regex(/^[0-9A-F]{32}$/),
  verifier: z.string().min(43),
  storefront: z.string()
});
var amazonSecretSchema = z.object({
  refreshToken: z.string().min(1).meta({ title: "Refresh token" }),
  deviceSerial: z.string().regex(/^[0-9A-F]{32}$/).meta({ title: "Device serial number" })
});
function newDeviceSerial() {
  return randomUUID().replaceAll("-", "").toUpperCase();
}
function newVerifier() {
  return randomBytes(32).toString("base64url");
}
function deviceId(serial) {
  return Buffer.from(serial, "utf8").toString("hex") + appKey("device_id_suffix");
}
function codeChallenge(verifier) {
  return createHash("sha256").update(verifier).digest("base64url");
}
function signInUrl(storefront, serial, verifier) {
  const query = new URLSearchParams({
    "openid.return_to": LANDING_URL,
    "openid.assoc_handle": appKey("assoc_handle"),
    "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
    pageId: appKey("assoc_handle"),
    accountStatusPolicy: "P1",
    "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.mode": "checkid_setup",
    "openid.ns.oa2": "http://www.amazon.com/ap/ext/oauth/2",
    "openid.oa2.client_id": `device:${deviceId(serial)}`,
    "openid.ns.pape": "http://specs.openid.net/extensions/pape/1.0",
    "openid.oa2.response_type": "code",
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.pape.max_auth_age": "0",
    "openid.oa2.scope": "device_auth_access offline_access",
    "openid.oa2.code_challenge_method": "S256",
    "openid.oa2.code_challenge": codeChallenge(verifier),
    language: storefront.signInLanguage
  });
  return `https://www.amazon.com/ap/signin?${query.toString()}`;
}
function authorizationCode(pasted) {
  let url;
  try {
    url = new URL(pasted.trim());
  } catch {
    return null;
  }
  const host = url.hostname;
  if (url.protocol !== "https:" || !/^(?:[a-z0-9-]+\.)*amazon\.[a-z.]+$/.test(host)) {
    return null;
  }
  const code = url.searchParams.get(CODE_PARAM);
  return code === null || code.trim() === "" ? null : code;
}
function isRejection(status) {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}
function jsonObject(response, what) {
  let body;
  try {
    body = response.json();
  } catch {
    throw new UnexpectedResponseError(`Amazon's ${what} answer was not JSON.`);
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    throw new UnexpectedResponseError(`Amazon's ${what} answer was not a JSON object.`);
  }
  return body;
}
var registrationSchema = z.object({
  response: z.object({
    success: z.object({
      tokens: z.object({ bearer: z.object({ refresh_token: z.string().min(1) }) })
    })
  })
});
async function registerDevice(http, storefront, state, code) {
  const payload = {
    requested_extensions: ["device_info", "customer_info"],
    cookies: { website_cookies: [], domain: `.${storefront.domain}` },
    registration_data: {
      domain: "Device",
      app_version: appKey("app_version"),
      device_type: appKey("device_type"),
      device_name: `%FIRST_NAME%'s%DUPE_STRATEGY_1ST%${DEVICE_NAME}`,
      os_version: appKey("os_version"),
      device_serial: state.deviceSerial,
      device_model: "iPhone",
      app_name: APP_NAME,
      software_version: "1"
    },
    auth_data: {
      client_id: deviceId(state.deviceSerial),
      authorization_code: code,
      code_verifier: state.verifier,
      code_algorithm: "SHA-256",
      client_domain: "DeviceLegacy"
    },
    user_context_map: { frc: randomBytes(313).toString("base64").replace(/=+$/, "") },
    requested_token_type: ["bearer", "mac_dms", "website_cookies"]
  };
  const hosts = [.../* @__PURE__ */ new Set([`api.${storefront.domain}`, GLOBAL_API_HOST])];
  const statuses = [];
  for (const host of hosts) {
    let response;
    try {
      response = await http.request(new URL(`https://${host}/auth/register`), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload),
        redirect: "manual"
      });
    } catch (error) {
      if (error instanceof TransientError) {
        continue;
      }
      throw error;
    }
    if (response.status === 200) {
      const parsed = registrationSchema.safeParse(jsonObject(response, "device registration"));
      if (!parsed.success) {
        throw new UnexpectedResponseError(
          "Amazon's device registration returned no refresh token."
        );
      }
      return {
        refreshToken: parsed.data.response.success.tokens.bearer.refresh_token,
        deviceSerial: state.deviceSerial
      };
    }
    statuses.push(response.status);
  }
  if (statuses.length > 0 && statuses.every(isRejection)) {
    throw new SignInRejectedError(
      `Amazon refused the device registration (HTTP ${statuses.join(", ")}).`
    );
  }
  throw new TransientError("Amazon's device registration could not be reached.");
}
var cookieSchema = z.object({
  Name: z.string().min(1),
  Value: z.string(),
  Path: z.string().optional()
});
var cookieExchangeSchema = z.object({
  response: z.object({
    tokens: z.object({ cookies: z.record(z.string(), z.array(cookieSchema)) })
  })
});
async function mintCookies(http, storefront, refreshToken, jar) {
  const form = new URLSearchParams({
    ...tokenFields(),
    domain: `.${storefront.domain}`,
    source_token: refreshToken,
    requested_token_type: "auth_cookies",
    source_token_type: "refresh_token"
  });
  const origin = `https://www.${storefront.domain}/`;
  const response = await http.request(new URL(`${origin}ap/exchangetoken/cookies`), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: form,
    redirect: "manual"
  });
  if (isRejection(response.status)) {
    throw new SignInRejectedError(
      `Amazon refused the stored sign-in (HTTP ${String(response.status)}).`
    );
  }
  if (response.status !== 200) {
    throw new TransientError(`Amazon's cookie exchange failed (HTTP ${String(response.status)}).`);
  }
  const parsed = cookieExchangeSchema.safeParse(jsonObject(response, "cookie exchange"));
  const groups = parsed.success ? Object.entries(parsed.data.response.tokens.cookies) : [];
  let stored = 0;
  for (const [domain, cookies] of groups) {
    for (const cookie of cookies) {
      const value = cookie.Value.replace(/^"|"$/g, "");
      const path = cookie.Path ?? "/";
      await jar.setCookie(
        `${cookie.Name}=${value}; Domain=${domain}; Path=${path}; Secure`,
        origin,
        {
          ignoreError: true
        }
      );
      stored += 1;
    }
  }
  if (stored === 0) {
    throw new UnexpectedResponseError("Amazon's cookie exchange returned no cookies.");
  }
}

// providers/amazon/build.ts
import {
  findCarrier,
  ignoredStatus,
  mapStatus,
  resolveStatus,
  snapshot
} from "open-parcels/provider";

// providers/amazon/dates.ts
import {
  parseArrival,
  pastDayOffset,
  wallTimeAt,
  zonedIso
} from "open-parcels/provider";

// providers/amazon/text.ts
import { cleanText as collapse, unescapeHtml } from "open-parcels/provider";
function cleanText(raw) {
  return collapse(unescapeHtml(raw));
}
function maskDigits(text) {
  return text.replace(/\d+/g, "#");
}
function foldText(text) {
  return text.trim().toLowerCase().replace(/’/g, "'").replace(/[.!]+$/, "");
}

// providers/amazon/dates.ts
function today(now, timeZone) {
  const { year, month, day } = wallTimeAt(now.getTime(), timeZone);
  return { year, month, day };
}
function shift(day, days) {
  const moved = new Date(Date.UTC(day.year, day.month - 1, day.day + days));
  return { year: moved.getUTCFullYear(), month: moved.getUTCMonth() + 1, day: moved.getUTCDate() };
}
var ordinal = (day) => Date.UTC(day.year, day.month - 1, day.day);
function localIso(day, hour, minute, timeZone) {
  return zonedIso({ ...day, hour, minute }, timeZone) ?? new Date(Date.UTC(day.year, day.month - 1, day.day, hour, minute)).toISOString();
}
function dayOfIso(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (match === null) {
    return null;
  }
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}
function arrivalWindow(rules, text, now, timeZone) {
  if (text === null || text.trim() === "") {
    return null;
  }
  const window = parseArrival(rules, text, { now, timeZone });
  return window === null ? null : { from: utc(window.from), to: utc(window.to) };
}
function utc(iso) {
  const at = Date.parse(iso);
  return Number.isNaN(at) ? iso : new Date(at).toISOString();
}
function pastDay(rules, text, now, timeZone) {
  const reference = today(now, timeZone);
  const words = foldText(text).split(/[\s,]+/);
  for (const word of words) {
    const offset = pastDayOffset(rules, word);
    if (offset !== void 0) {
      return shift(reference, offset);
    }
  }
  const candidates = [text, text.replace(/^\s*\S+\s+/, "")];
  for (const candidate of candidates) {
    const window = parseArrival(rules, candidate, { now, timeZone });
    const found = window === null ? null : dayOfIso(window.from);
    if (found !== null) {
      return ordinal(found) > ordinal(shift(reference, 2)) ? { ...found, year: found.year - 1 } : found;
    }
  }
  return null;
}
function parseClock(text) {
  const match = /^(\d{1,2}):(\d{2})\s*([ap])?\.?\s*m?\.?$/i.exec(text.trim());
  if (match === null) {
    return null;
  }
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]?.toLowerCase();
  if (meridiem !== void 0) {
    if (hour < 1 || hour > 12) {
      return null;
    }
    hour = hour % 12 + (meridiem === "p" ? 12 : 0);
  }
  return hour > 23 || minute > 59 ? null : { hour, minute };
}
var MONTH_PREFIXES = [
  ["jan"],
  ["feb"],
  ["mar", "mär"],
  ["apr"],
  ["may", "mai"],
  ["jun"],
  ["jul"],
  ["aug"],
  ["sep"],
  ["oct", "okt"],
  ["nov"],
  ["dec", "dez"]
];
function monthOf(word) {
  const folded = foldText(word);
  const index = MONTH_PREFIXES.findIndex(
    (prefixes) => prefixes.some((prefix) => folded.startsWith(prefix))
  );
  return index === -1 ? null : index + 1;
}
function placedDay(text) {
  if (text === null) {
    return null;
  }
  const dayFirst = new RegExp("^(\\d{1,2})\\.?\\s+(\\p{L}+)\\.?\\s+(\\d{4})$", "u").exec(text.trim());
  const monthFirst = new RegExp("^(\\p{L}+)\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})$", "u").exec(text.trim());
  const [dayText, monthText, yearText] = dayFirst !== null ? [dayFirst[1], dayFirst[2], dayFirst[3]] : monthFirst !== null ? [monthFirst[2], monthFirst[1], monthFirst[3]] : [void 0, void 0, void 0];
  if (dayText === void 0 || monthText === void 0 || yearText === void 0) {
    return null;
  }
  const month = monthOf(monthText);
  const day = Number(dayText);
  const year = Number(yearText);
  if (month === null || day < 1 || day > 31) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCDate() === day ? { year, month, day } : null;
}
function daysSince(day, now, timeZone) {
  return Math.round((ordinal(today(now, timeZone)) - ordinal(day)) / 864e5);
}

// providers/amazon/pages.ts
import { createHash as createHash2 } from "node:crypto";
import { own } from "open-parcels/provider";
function shipmentKey(tile) {
  const shipment = tile.shipmentId === "" ? `${tile.orderId}-${tile.lineItemId || String(tile.position)}` : tile.shipmentId;
  return tile.packageId === "1" ? shipment : `${shipment}-${tile.packageId}`;
}
var TILE_RE = /<a class="item-card__link" href="([^"]*)" aria-label="([^"]*)"/g;
var TILE_IMAGE_RE = /class="product-image[^"]*">\s*(<img\b[^>]*>)/;
var IMAGE_SRC_RE = /\b(data-a-hires|src)="(https:\/\/[^"]+)"/g;
var RETURN_WINDOW_RE = /\b(?:Return window (?:closed|closes|ends) on|Eligible (?:for return )?(?:through|until)|Rückgabe(?:zeitraum|fenster|-Zeitfenster)? (?:endete am|endet am|geschlossen am|möglich bis|bis zum|bis)|(?:Rücksendung )?möglich bis)\s+[^<>|]{3,30}/i;
var TILE_SPAN = 4e3;
var PLACED_RE = /,\s*(?:Order placed|Bestellt am|Bestellung aufgegeben(?: am)?)\s+([^,]+(?:,\s*\d{4})?)(?:,\s*(.*))?$/s;
var ORDER_ID_RE = /\d{3}-\d{7}-\d{7}/;
var TRACK_LINK_RE = /href="([^"]*\/(?:ship-track|progress-tracker\/package\/?)\?[^"]*)"/;
var TRACK_PAGE_PATH_RE = /\/(?:progress-tracker\/package|gp\/your-account\/ship-track)(?:\/ref=[^/]*)?\/?$/;
var CARRIER_RE = /(?:Delivery By|Delivered by|Shipped with|Versendet mit|Versand durch|Zustellung durch|Lieferung durch)\s+([A-Za-z0-9_]+)/i;
var CARRIER_INFO_RE = /id="carrierRelatedInfo-container"[^>]*>(.*?)<\/div>/s;
var CARRIER_HEADER_RE = /(?:pt-delivery-card-wrapper"><div><h3|tracking-event-carrier-header">\s*<h2)[^>]*>\s*([^<]*?)\s*<\/h[23]>/;
var TRACKING_ID_RE = /(?:Tracking[\s-]?ID|Sendungsnummer|Trackingnummer)\s*:\s*([A-Za-z0-9-]+)/i;
var STATE_RE = /<script[^>]*page-state[^>]*>\s*(\{.*?\})\s*<\/script>/s;
var EVENT_PART_RE = /<span class="tracking-event-(date|time|message|description|location)\b[^"]*"[^>]*>([^<]*)<\/span>/g;
var PASSWORD_FIELD_RE = /<input[^>]+type="password"/i;
var CAPTCHA_RE = /\/errors\/validateCaptcha|id="captchacharacters"/i;
var CSRF_INPUT_RE = /<input[^>]*name="csrfToken"[^>]*value="([^"]+)"/;
var CSRF_WINDOW_RE = /window\.csrfToken\s*=\s*["']([^"']{8,})["']/;
var CSRF_SCRIPT_RE = /csrfToken\s*[=:]\s*["']([^"']{8,})["']/;
var MAP_RE = /map-tracking|package-location/;
var POD_IMG_RE = /<img\b[^>]*\bphoto-on-delivery-img[^>]*>/g;
var URL_ATTR_RE = /\b[\w-]+="(https:\/\/[^"]+)"/g;
var POD_URL_RE = /https:\/\/[^"'\s<>]*\/imageId-[^"'\s<>]+/;
var PLACEHOLDER_RE = /\/x-locale\/common\/|(?:grey|gray|transparent|blank)[-_]?pixel|spacer\.gif/i;
var CARRIER_ALIASES = { DHL: "DHL_CONNECT" };
function queryOf(path) {
  const query = /* @__PURE__ */ new Map();
  try {
    for (const [key, value] of new URL(path, "https://www.example.invalid/").searchParams) {
      query.set(key.toLowerCase(), value);
    }
  } catch {
  }
  return query;
}
function splitLabel(label, isStatus) {
  const placed = PLACED_RE.exec(label);
  if (placed !== null) {
    const tail = placed[2] ?? "";
    const [statusText = "", ...note] = tail.split(", ");
    return {
      title: label.slice(0, placed.index),
      statusText,
      note: note.length === 0 ? null : note.join(", "),
      placedText: placed[1] ?? null
    };
  }
  const segments = label.split(", ");
  for (let index = 1; index < segments.length; index += 1) {
    if (isStatus(segments[index] ?? "")) {
      const rest = segments.slice(index + 1);
      return {
        title: segments.slice(0, index).join(", "),
        statusText: segments[index] ?? "",
        note: rest.length === 0 ? null : rest.join(", "),
        placedText: null
      };
    }
  }
  return { title: label, statusText: "", note: null, placedText: null };
}
function tileImage(fragment) {
  const tag = TILE_IMAGE_RE.exec(fragment)?.[1];
  if (tag === void 0) {
    return null;
  }
  const sources = /* @__PURE__ */ new Map();
  for (const match of tag.matchAll(IMAGE_SRC_RE)) {
    sources.set(match[1] ?? "", match[2] ?? "");
  }
  const url = sources.get("data-a-hires") ?? sources.get("src");
  return url === void 0 || url === "" ? null : unescapeHtml(url);
}
function returnWindow(fragment) {
  const text = cleanText(unescapeHtml(fragment.replace(/<[^>]*>/g, " ")));
  return RETURN_WINDOW_RE.exec(text)?.[0] ?? null;
}
function unshippedKey(orderId, title, seen) {
  const item = createHash2("sha256").update(title.toLowerCase().replace(/\s+/g, " ")).digest("hex").slice(0, 8);
  const base = `${orderId}-${item}`;
  const count = (seen.get(base) ?? 0) + 1;
  seen.set(base, count);
  return count === 1 ? base : `${base}-${String(count)}`;
}
function parseOrderTiles(page, isStatus) {
  const tiles = [];
  let position = 0;
  const linesSeen = /* @__PURE__ */ new Map();
  const matches = [...page.matchAll(TILE_RE)];
  for (const [index, match] of matches.entries()) {
    const start = match.index;
    const end = matches[index + 1]?.index ?? start + match[0].length + TILE_SPAN;
    const fragment = page.slice(start, end);
    const path = unescapeHtml(match[1] ?? "");
    const label = cleanText(match[2] ?? "");
    const query = queryOf(path);
    const orderId = query.get("orderid") ?? ORDER_ID_RE.exec(path)?.[0] ?? "";
    if (orderId === "") {
      continue;
    }
    const parts = splitLabel(label, isStatus);
    const title = parts.title.trim();
    const lineItemId = query.get("lineitemid") ?? "";
    const shipmentId = query.get("shipmentid") ?? (lineItemId === "" ? unshippedKey(orderId, title, linesSeen) : "");
    tiles.push({
      orderId,
      lineItemId,
      shipmentId,
      packageId: query.get("packageid") ?? "1",
      path,
      title,
      statusText: parts.statusText.trim(),
      note: parts.note,
      placedText: parts.placedText,
      position,
      imageUrl: tileImage(fragment)
    });
    position += 1;
  }
  return tiles;
}
var NEXT_LINK_RE = /<li\s+class="a-last"\s*>\s*<a\b[^>]*\bhref="([^"]+)"/i;
var TIME_FILTER_RE = /<select\b[^>]*\bname="timeFilter"[^>]*>([\s\S]*?)<\/select>/gi;
var YEAR_OPTION_RE = /<option\b[^>]*\bvalue="year-(\d{4})"/g;
var YEAR_LINK_RE = /href="[^"]*[?&](?:amp;)?timeFilter=year-(\d{4})\b/g;
var ORDERS_PAGE_PATH_RE = /^(?:\/-\/[a-z]{2})?\/your-orders\/orders$/;
var ORDERS_LIST_PATH_RE = /^(?:\/-\/[a-z]{2})?\/(?:your-orders\/orders|gp\/css\/order-history)\/?$/;
var ENCRYPTED_CARD_RE = /<div\b[^>]*\bclass="[^"]*\bcsd-encrypted-sensitive\b/g;
function plainOrdersUrl(url) {
  if (!ORDERS_LIST_PATH_RE.test(url.pathname)) return url;
  const plain = new URL(url);
  plain.searchParams.set("disableCsd", "no-js");
  return plain;
}
function encryptedBlocks(page) {
  return [...page.matchAll(ENCRYPTED_CARD_RE)].length;
}
var unescapeHref = (href) => href.replaceAll("&amp;", "&");
function nextOrdersPage(page) {
  const href = NEXT_LINK_RE.exec(page)?.[1];
  if (href === void 0) return null;
  try {
    const url = new URL(unescapeHref(href), "https://www.example.invalid/");
    return ORDERS_PAGE_PATH_RE.test(url.pathname) ? `${url.pathname}${url.search}` : null;
  } catch {
    return null;
  }
}
function hasMoreOrderPages(page) {
  return nextOrdersPage(page) !== null;
}
function parseOrderYears(page) {
  const years = /* @__PURE__ */ new Set();
  for (const filter of page.matchAll(TIME_FILTER_RE)) {
    for (const match of (filter[1] ?? "").matchAll(YEAR_OPTION_RE)) {
      years.add(Number(match[1]));
    }
  }
  for (const match of page.matchAll(YEAR_LINK_RE)) {
    years.add(Number(match[1]));
  }
  return [...years].sort((a, b) => b - a);
}
function looksSignedOut(page, finalUrl) {
  return finalUrl.includes("/ap/signin") || PASSWORD_FIELD_RE.test(page);
}
function looksLikeCaptcha(page, finalUrl) {
  return finalUrl.includes("/errors/validateCaptcha") || CAPTCHA_RE.test(page);
}
function isTrackPagePath(path) {
  try {
    return TRACK_PAGE_PATH_RE.test(new URL(path, "https://www.example.invalid/").pathname);
  } catch {
    return false;
  }
}
function parseTrackLink(page) {
  const match = TRACK_LINK_RE.exec(page);
  return match?.[1] === void 0 ? null : unescapeHtml(match[1]);
}
function pageState(page) {
  const match = STATE_RE.exec(page);
  if (match?.[1] === void 0) {
    return {};
  }
  try {
    const parsed = JSON.parse(match[1]);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
var str = (value) => typeof value === "string" && value.trim() !== "" ? value : null;
function nested(state, key, inner) {
  const value = state[key];
  return value !== null && typeof value === "object" ? value[inner] : void 0;
}
function parseEvents(page) {
  const events = [];
  let dateText = "";
  let pending = null;
  const flush = () => {
    const done = pending;
    if (done !== null && done.message !== null && done.message !== "" && done.dateText !== "") {
      events.push({ ...done, message: done.message });
    }
    pending = null;
  };
  for (const match of page.matchAll(EVENT_PART_RE)) {
    const kind = match[1];
    const text = cleanText(match[2] ?? "");
    if (kind === "date" || kind === "time") {
      flush();
      if (kind === "date") {
        dateText = text;
      } else {
        pending = { dateText, timeText: text, message: null, location: null };
      }
    } else if (pending !== null && (kind === "message" || kind === "description")) {
      pending.message ??= text;
    } else if (pending !== null && kind === "location") {
      pending.location = text === "" ? null : text;
    }
  }
  flush();
  return events;
}
function deliveryPhoto(page) {
  const tags = [...page.matchAll(POD_IMG_RE)];
  if (tags.length === 0) return null;
  const fromTags = tags.flatMap((tag) => [...tag[0].matchAll(URL_ATTR_RE)].map((attr) => unescapeHtml(attr[1] ?? ""))).filter((url) => url !== "" && !PLACEHOLDER_RE.test(url));
  const photo = fromTags.find((url) => url.includes("/imageId-")) ?? fromTags[0];
  if (photo !== void 0) return photo;
  const loose = POD_URL_RE.exec(page)?.[0];
  return loose === void 0 ? null : unescapeHtml(loose);
}
function parseTrackPage(page) {
  const state = pageState(page);
  const header = CARRIER_HEADER_RE.exec(page)?.[1];
  const carrierHeader = header === void 0 || header === "" ? null : cleanText(header);
  const info = CARRIER_INFO_RE.exec(page)?.[1];
  const infoText = info === void 0 ? null : cleanText(info.replace(/<[^>]*>/g, " "));
  const carrier = (infoText === null ? void 0 : CARRIER_RE.exec(infoText)?.[1]) ?? CARRIER_RE.exec(carrierHeader ?? page)?.[1];
  const trackingId = str(state["trackingId"]) ?? (infoText === null ? void 0 : TRACKING_ID_RE.exec(infoText)?.[1]) ?? TRACKING_ID_RE.exec(page)?.[1] ?? null;
  const mapTracking = state["mapTracking"];
  const countdown = state["timeUntilPredictedDeliveryWindowEnd"];
  const csrf = CSRF_WINDOW_RE.exec(page)?.[1] ?? str(state["csrfToken"]) ?? CSRF_INPUT_RE.exec(page)?.[1] ?? CSRF_SCRIPT_RE.exec(page)?.[1] ?? null;
  return {
    trackingId,
    carrierCode: carrier === void 0 ? null : own(CARRIER_ALIASES, carrier) ?? carrier,
    carrierHeader,
    timeZone: str(state["timezone"]),
    shortStatus: str(state["shortStatus"]),
    milestone: str(nested(state, "progressTracker", "lastReachedMilestone")),
    promiseMessage: str(nested(state, "promise", "promiseMessage")),
    windowEndsInMs: typeof countdown === "number" && Number.isFinite(countdown) ? countdown : null,
    events: parseEvents(page),
    csrfToken: csrf === null ? null : unescapeHtml(csrf),
    mapShown: mapTracking !== null && typeof mapTracking === "object" || MAP_RE.test(page),
    // Only the callout is read from the map block; its destination coordinates never are.
    callout: str(nested(state, "mapTracking", "calloutMessage")),
    deliveryPhotoUrl: deliveryPhoto(page)
  };
}

// providers/amazon/storefronts.ts
var STOREFRONTS = {
  "amazon.de": { domain: "amazon.de", signInLanguage: "de_DE", timeZone: "Europe/Berlin" },
  "amazon.co.uk": { domain: "amazon.co.uk", signInLanguage: "en_GB", timeZone: "Europe/London" },
  "amazon.com": { domain: "amazon.com", signInLanguage: "en_US", timeZone: "America/New_York" },
  "amazon.ie": { domain: "amazon.ie", signInLanguage: "en_GB", timeZone: "Europe/Dublin" },
  "amazon.ca": { domain: "amazon.ca", signInLanguage: "en_CA", timeZone: "America/Toronto" },
  "amazon.com.au": {
    domain: "amazon.com.au",
    signInLanguage: "en_AU",
    timeZone: "Australia/Sydney"
  },
  "amazon.in": { domain: "amazon.in", signInLanguage: "en_IN", timeZone: "Asia/Kolkata" }
};
var STOREFRONT_IDS = Object.keys(STOREFRONTS);
function storefrontOrigin(storefront) {
  return new URL(`https://www.${storefront.domain}/`);
}
function orderPageUrl(storefront, orderId) {
  const url = new URL("/your-orders/order-details", storefrontOrigin(storefront));
  url.searchParams.set("orderID", orderId);
  return url.toString();
}
function onStorefront(storefront) {
  return (target) => target.protocol === "https:" && (target.hostname === storefront.domain || target.hostname.endsWith(`.${storefront.domain}`));
}

// providers/amazon/build.ts
var AMAZON_ID = "amazon";
function isSkipped(rules, statusText) {
  return ignoredStatus(rules, AMAZON_ID, { text: statusText }) !== null;
}
function readsAsStatus(rules, text) {
  return isSkipped(rules, text) || mapStatus(rules, AMAZON_ID, { text }) !== null;
}
var OWN_FLEET_RE = /^(?:AMZ|AMAZON|AMZL|SWA)/i;
function carrierFor(rules, code, report) {
  if (code === null || OWN_FLEET_RE.test(code)) {
    return AMAZON_ID;
  }
  const known = findCarrier(rules, code.replaceAll("_", " "))?.id;
  if (known === void 0) {
    report("carrier_code", code);
    return null;
  }
  return known;
}
function history(input, timeZone) {
  const events = [];
  for (const event of input.track?.events ?? []) {
    const day = pastDay(input.rules, event.dateText, input.now, timeZone);
    if (day === null) {
      input.report("event_date", maskDigits(event.dateText));
      continue;
    }
    const clock = parseClock(event.timeText) ?? { hour: 0, minute: 0 };
    const mapped = mapStatus(input.rules, AMAZON_ID, { text: event.message });
    if (mapped === null) {
      input.report("event_text", maskDigits(event.message));
    }
    events.push({
      at: localIso(day, clock.hour, clock.minute, timeZone),
      status: mapped?.status ?? null,
      rawStatus: event.message,
      location: event.location
    });
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function plannedWindow(input, lead, timeZone) {
  const promise = input.track?.promiseMessage ?? null;
  const fromPromise = arrivalWindow(input.rules, promise, input.now, timeZone);
  const countdown = input.track?.windowEndsInMs ?? null;
  if (fromPromise !== null) {
    const expectedEnd = input.now.getTime() + (countdown ?? 0);
    const plausible = countdown === null || Math.abs(Date.parse(fromPromise.to) - expectedEnd) <= 60 * 6e4;
    if (plausible) {
      return fromPromise;
    }
    input.report("delivery_window", maskDigits(promise ?? ""));
  }
  return arrivalWindow(input.rules, lead.statusText, input.now, timeZone);
}
function resolve(input, lead, events) {
  const milestone = input.track?.milestone ?? null;
  const shortStatus = input.track?.shortStatus ?? null;
  const fromShort = shortStatus === null ? null : mapStatus(input.rules, AMAZON_ID, { code: shortStatus });
  if (milestone !== null && mapStatus(input.rules, AMAZON_ID, { code: milestone }) === null) {
    input.report("milestone", milestone);
  }
  if (shortStatus !== null && fromShort === null) {
    input.report("short_status", shortStatus);
  }
  const fallbacks = [
    ...shortStatus === null ? [] : [{ code: shortStatus }],
    ...events.map((event) => ({ text: event.rawStatus })),
    ...lead.statusText === "" ? [] : [{ text: lead.statusText }]
  ];
  const latest = milestone === null ? {} : { code: milestone };
  const resolved = resolveStatus(input.rules, AMAZON_ID, latest, fallbacks);
  if (resolved.source === "unknown" && lead.statusText !== "") {
    input.report("order_text", maskDigits(lead.statusText));
  }
  const pickup = resolved.status === "at_pickup_point" || fromShort?.pickup === true;
  return { status: resolved.status, pickup };
}
function deliveredAt(input, lead, events, timeZone) {
  const event = events.find((entry) => entry.status === "delivered");
  if (event !== void 0) {
    return event.at;
  }
  const day = pastDay(input.rules, lead.statusText, input.now, timeZone);
  return day === null ? null : localIso(day, 0, 0, timeZone);
}
function placedAt(input, lead) {
  const day = placedDay(lead.placedText);
  return day === null ? null : localIso(day, 0, 0, input.storefront.timeZone);
}
function pageUrl(storefront, path) {
  return new URL(path, `https://www.${storefront.domain}/`).toString();
}
function buildSnapshots(input) {
  const orders = /* @__PURE__ */ new Map();
  for (const tile of input.tiles) {
    orders.set(tile.orderId, [...orders.get(tile.orderId) ?? [], tile]);
  }
  return [...orders.values()].flatMap((tiles) => buildSnapshot({ ...input, tiles }) ?? []);
}
function buildSnapshot(input) {
  const lead = input.tiles[0];
  if (lead === void 0) {
    return null;
  }
  const track = input.track;
  const timeZone = track?.timeZone ?? input.storefront.timeZone;
  const events = history(input, timeZone);
  const { status, pickup } = resolve(input, lead, events);
  const delivered = status === "delivered";
  const window = delivered ? null : plannedWindow(input, lead, timeZone);
  const key = shipmentKey(lead);
  const trackingId = track?.trackingId ?? null;
  const carrier = track === null ? AMAZON_ID : carrierFor(input.rules, track.carrierCode, input.report);
  const handoff = trackingId !== null && carrier !== null && carrier !== AMAZON_ID ? { carrier, trackingNumber: trackingId } : null;
  return snapshot({
    carrier: AMAZON_ID,
    trackingNumber: trackingId ?? key,
    status,
    rawStatus: events[0]?.rawStatus ?? (lead.statusText === "" ? null : lead.statusText),
    delivered,
    deliveredAt: delivered ? deliveredAt(input, lead, events, timeZone) : null,
    expectedFrom: window?.from ?? null,
    expectedTo: window?.to ?? null,
    pickup,
    url: pageUrl(input.storefront, input.trackPath ?? lead.path),
    history: events,
    items: input.tiles.map((tile) => ({
      title: tile.title,
      imageUrl: tile.imageUrl,
      url: null,
      externalId: tile.lineItemId === "" ? null : tile.lineItemId,
      quantity: null,
      price: null,
      currency: null
    })),
    order: {
      shop: AMAZON_ID,
      orderNumber: lead.orderId,
      placedAt: placedAt(input, lead),
      url: orderPageUrl(input.storefront, lead.orderId)
    },
    externalRef: `${lead.orderId}/${key}`,
    handoff,
    raw: {
      storefront: input.storefront.domain,
      shipment: key,
      milestone: track?.milestone ?? null,
      shortStatus: track?.shortStatus ?? null,
      carrierCode: track?.carrierCode ?? null,
      orderStatus: lead.statusText === "" ? null : lead.statusText
    },
    deliveryPhotoUrl: delivered ? track?.deliveryPhotoUrl ?? null : null,
    live: trackingId !== null && carrier === AMAZON_ID && !delivered ? {
      ref: {
        trackingId,
        csrfToken: track?.csrfToken ?? null,
        callout: track?.callout ?? null
      },
      mapShown: track?.mapShown ?? false
    } : null
  });
}

// providers/amazon/returns.ts
import {
  ignoredStatus as ignoredStatus2,
  parseArrival as parseArrival2,
  returnSnapshot
} from "open-parcels/provider";
var RETURN_EVENTS = {
  return_started: "requested",
  return_received: "received",
  refund_issued: "refunded",
  return_rejected: "rejected"
};
var CLOSED_RE = /\b(?:closed|endete|geschlossen|abgelaufen|expired)\b/i;
function isoDay(day) {
  return `${String(day.year)}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`;
}
function returnDay(rules, text, now, storefront) {
  if (CLOSED_RE.test(text)) {
    const day = pastDay(rules, text, now, storefront.timeZone);
    return day === null ? null : isoDay(day);
  }
  return parseArrival2(rules, text, { now, timeZone: storefront.timeZone })?.from.slice(0, 10) ?? null;
}
function withReturnUntil(snapshots, days) {
  return snapshots.map((parcel) => {
    const until = parcel.order === null ? void 0 : days.get(parcel.order.orderNumber);
    return until === void 0 || parcel.order === null ? parcel : { ...parcel, order: { ...parcel.order, returnUntil: until } };
  });
}
function tileReturns(rules, tiles) {
  const byOrder2 = /* @__PURE__ */ new Map();
  for (const tile of tiles) {
    const event = ignoredStatus2(rules, AMAZON_ID, { text: tile.statusText });
    const status = event === null ? void 0 : RETURN_EVENTS[event];
    if (event === null || status === void 0) continue;
    const known = byOrder2.get(tile.orderId);
    if (known === void 0) {
      byOrder2.set(tile.orderId, { status, event, titles: [tile.title] });
    } else {
      known.titles.push(tile.title);
    }
  }
  return [...byOrder2].map(
    ([orderNumber, found]) => returnSnapshot({
      order: { shop: AMAZON_ID, orderNumber },
      status: found.status,
      items: found.titles,
      mayCreate: found.event !== "refund_issued"
    })
  );
}

// providers/amazon/order-list.ts
function parseOrderList(page, isStatus) {
  const tiles = parseOrderTiles(page, isStatus);
  const orders = /* @__PURE__ */ new Map();
  for (const tile of tiles) {
    if (!orders.has(tile.orderId)) {
      orders.set(tile.orderId, {
        orderId: tile.orderId,
        placedText: tile.placedText,
        totalText: null
      });
    }
  }
  return { tiles, orders: [...orders.values()], encrypted: encryptedBlocks(page) };
}

// providers/amazon/order-details.ts
import { createHash as createHash3 } from "node:crypto";
import {
  CaptchaError,
  ignoredStatus as ignoredStatus3,
  mapStatus as mapStatus2,
  ProviderError,
  RateLimitedError,
  SignInRejectedError as SignInRejectedError2
} from "open-parcels/provider";
var MAX_DETAILS_LOADS = 10;
var DETAILS_DAYS = 45;
var MOVING = /* @__PURE__ */ new Set(["in_transit", "out_for_delivery", "at_pickup_point", "delivered"]);
var COMPONENT_RE = /<div\b[^>]*\bdata-oui-component="([A-Za-z]+)"[^>]*>/g;
var CHARGE_ROW_RE = /<div\b[^>]*\bclass="(?:[^"]*\s)?od-line-item-row(?:\s[^"]*)?"/g;
var LABELLED_RE = /^(.+?):\s*(\S.*)$/s;
var GRAND_TOTAL_RE = /^(?:grand total|order total|gesamtsumme|gesamtbetrag|endbetrag)$/i;
var LANGUAGE_PREFIX_RE = /^\/-\/[a-z]{2}(?=\/)/;
function components(page) {
  const starts = [...page.matchAll(COMPONENT_RE)];
  return starts.map((match, index) => ({
    name: match[1] ?? "",
    html: page.slice(match.index, starts[index + 1]?.index ?? page.length)
  }));
}
var textOf = (html) => cleanText(html.replace(/<[^>]*>/g, " "));
function grandTotal(summary) {
  const rows = [...summary.matchAll(CHARGE_ROW_RE)].map((match) => match.index);
  for (const [index, start] of rows.entries()) {
    const row = LABELLED_RE.exec(textOf(summary.slice(start, rows[index + 1] ?? summary.length)));
    if (row !== null && GRAND_TOTAL_RE.test((row[1] ?? "").trim())) return row[2] ?? null;
  }
  return null;
}
function parseOrderDetails(page) {
  const blocks = components(page);
  const named = (name) => blocks.find((block) => block.name === name)?.html;
  const idBlock = named("orderId");
  const summary = named("chargeSummary");
  if (idBlock === void 0 && summary === void 0) return null;
  const returnWindows = [];
  const unreadReturns = [];
  for (const block of blocks.filter((entry) => entry.name === "itemReturnEligibility")) {
    const text = textOf(block.html);
    const window = returnWindow(block.html);
    if (window !== null) returnWindows.push(window);
    else if (text !== "") unreadReturns.push(text);
  }
  return {
    orderId: idBlock === void 0 ? null : ORDER_ID_RE.exec(textOf(idBlock))?.[0] ?? null,
    returnWindows,
    unreadReturns,
    totalText: summary === void 0 ? null : grandTotal(summary)
  };
}
function detailsPath(lead) {
  const prefix = LANGUAGE_PREFIX_RE.exec(lead.path)?.[0] ?? "";
  const query = new URLSearchParams({ orderID: lead.orderId });
  return `${prefix}/your-orders/order-details?${query.toString()}`;
}
function signature(rules, lines) {
  const states = lines.map((line) => {
    const text = { text: line.statusText };
    const state = ignoredStatus3(rules, AMAZON_ID, text) ?? mapStatus2(rules, AMAZON_ID, text)?.status;
    return `${shipmentKey(line)}:${state ?? "unknown"}`;
  }).sort();
  return createHash3("sha256").update(states.join("\n")).digest("hex").slice(0, 16);
}
function byOrder(tiles) {
  const orders = /* @__PURE__ */ new Map();
  for (const tile of tiles) orders.set(tile.orderId, [...orders.get(tile.orderId) ?? [], tile]);
  return orders;
}
function worthReading(input, orderId, lines) {
  const { rules, storefront, now } = input;
  const placed = placedDay(lines[0]?.placedText ?? null);
  if (placed === null || daysSince(placed, now, storefront.timeZone) > DETAILS_DAYS) return false;
  const moving = lines.some((line) => {
    const status = mapStatus2(rules, AMAZON_ID, { text: line.statusText })?.status;
    return status !== void 0 && MOVING.has(status);
  });
  if (!moving) return false;
  const known = input.session.orders[orderId];
  if (known === void 0) return true;
  const closed = known.returnUntil !== null && known.returnUntil < isoDay(today(now, storefront.timeZone));
  return !closed && known.signature !== signature(rules, lines);
}
function pickOrders(input, orders) {
  const placed = (lines) => {
    const day = placedDay(lines?.[0]?.placedText ?? null);
    return day === null ? 0 : Date.UTC(day.year, day.month - 1, day.day);
  };
  return [...orders.entries()].filter(([orderId, lines]) => worthReading(input, orderId, lines)).map(([orderId]) => orderId).sort((a, b) => placed(orders.get(a)) - placed(orders.get(b))).slice(0, MAX_DETAILS_LOADS);
}
function earliestDay(input, windows) {
  const days = windows.map((text) => returnDay(input.rules, text, input.now, input.storefront)).filter((day) => day !== null);
  return days.length === 0 ? null : days.reduce((a, b) => b < a ? b : a);
}
async function readOrder(input, lines, known) {
  const lead = lines[0];
  const page = lead === void 0 ? null : await input.reader.page(detailsPath(lead));
  const details = page === null ? null : parseOrderDetails(page.body);
  let returnUntil = null;
  let totalText = null;
  if (page === null) {
    input.report("page", "order_details_missing");
  } else if (details === null) {
    input.report("page", "order_details_unknown");
  } else if (details.orderId !== null && details.orderId !== lead?.orderId) {
    input.report("page", "order_details_other_order");
  } else {
    returnUntil = earliestDay(input, details.returnWindows);
    totalText = details.totalText;
    if (totalText === null) input.report("page", "order_details_without_total");
    for (const text of details.unreadReturns) input.report("return_text", maskDigits(text));
  }
  return {
    readAt: input.now.toISOString(),
    signature: signature(input.rules, lines),
    // A read that finds less keeps what an earlier one found.
    returnUntil: returnUntil ?? known?.returnUntil ?? null,
    totalText: totalText ?? known?.totalText ?? null
  };
}
function failureKey(error) {
  if (error instanceof CaptchaError) return "order_details_captcha";
  if (error instanceof RateLimitedError) return "order_details_rate_limited";
  return "order_details_failed";
}
async function readOrderDetails(input) {
  const orders = byOrder(input.tiles);
  const session = input.session;
  session.orders = Object.fromEntries(
    Object.entries(session.orders).filter(([orderId]) => orders.has(orderId))
  );
  let captcha = false;
  for (const orderId of pickOrders(input, orders)) {
    const lines = orders.get(orderId) ?? [];
    try {
      session.orders[orderId] = await readOrder(input, lines, session.orders[orderId]);
    } catch (error) {
      if (!(error instanceof ProviderError) || error instanceof SignInRejectedError2) throw error;
      input.report("page", failureKey(error));
      input.logger.warn({ error: error.name }, `Amazon order details stopped: ${error.message}`);
      captcha = error instanceof CaptchaError;
      break;
    }
  }
  return { orders: new Map(Object.entries(session.orders)), captcha };
}

// providers/amazon/orders.ts
import {
  ignoredStatus as ignoredStatus4,
  mapStatus as mapStatus3
} from "open-parcels/provider";
var CURRENCIES = [
  [/€|\bEUR\b/, "EUR"],
  [/£|\bGBP\b/, "GBP"],
  [/CDN\$|CA\$|\bCAD\b/, "CAD"],
  [/A\$|AU\$|\bAUD\b/, "AUD"],
  [/₹|\bINR\b|\bRs\.?/, "INR"],
  [/\$|\bUSD\b/, "USD"]
];
function parseTotal(text) {
  if (text === null) return null;
  const currency = CURRENCIES.find(([mark]) => mark.test(text))?.[1];
  const number = /\d[\d.,\s]*/.exec(text)?.[0].replace(/\s+/g, "");
  if (currency === void 0 || number === void 0) return null;
  const decimal = /[.,](\d{2})$/.exec(number);
  const whole = (decimal === null ? number : number.slice(0, decimal.index)).replace(/[.,]/g, "");
  const amount = Number(`${whole}.${decimal?.[1] ?? "00"}`);
  return whole === "" || !Number.isFinite(amount) ? null : { amount, currency };
}
var PRESUMED_DELIVERED_DAYS = 90;
var STILL_OPEN = /* @__PURE__ */ new Set(["registered", "problem", "returning"]);
function orderStatus(input, tiles, old) {
  const { rules } = input;
  const parcels = tiles.filter((tile) => !isSkipped(rules, tile.statusText));
  if (parcels.length === 0) {
    const cancelled = tiles.some(
      (tile) => ignoredStatus4(rules, AMAZON_ID, { text: tile.statusText }) === "order_cancelled"
    );
    return cancelled ? "cancelled" : null;
  }
  const statuses = parcels.map((tile) => {
    const status = mapStatus3(rules, AMAZON_ID, { text: tile.statusText })?.status ?? null;
    if (status === null) input.report("order_status", maskDigits(tile.statusText) || "(none)");
    return status;
  });
  if (statuses.every((status) => status === "delivered")) return "delivered";
  if (old && !statuses.some((status) => status !== null && STILL_OPEN.has(status))) {
    return "delivered";
  }
  return statuses.some((status) => status !== null && status !== "registered") ? "shipped" : null;
}
function orderReports(input, list) {
  const { storefront, now } = input;
  return list.orders.map((order) => {
    const lines = list.tiles.filter((tile) => tile.orderId === order.orderId);
    const day = placedDay(order.placedText);
    const old = day !== null && daysSince(day, now, storefront.timeZone) > PRESUMED_DELIVERED_DAYS;
    return {
      order: {
        shop: AMAZON_ID,
        orderNumber: order.orderId,
        url: orderPageUrl(storefront, order.orderId)
      },
      status: orderStatus(input, lines, old),
      at: day === null ? null : localIso(day, 0, 0, storefront.timeZone),
      items: lines.map((line) => line.title).filter((title) => title !== ""),
      total: parseTotal(order.totalText),
      payment: false
    };
  });
}

// providers/amazon/session.ts
import { z as z2 } from "zod";
import { restoreJar, serializeJar } from "open-parcels/provider";
var trackSchema = z2.object({
  trackingId: z2.string().nullable(),
  carrierCode: z2.string().nullable(),
  carrierHeader: z2.string().nullable(),
  timeZone: z2.string().nullable(),
  shortStatus: z2.string().nullable(),
  milestone: z2.string().nullable(),
  promiseMessage: z2.string().nullable(),
  windowEndsInMs: z2.number().nullable(),
  events: z2.array(
    z2.object({
      dateText: z2.string(),
      timeText: z2.string(),
      message: z2.string(),
      location: z2.string().nullable()
    })
  )
});
var shipmentSchema = z2.object({
  readAt: z2.string(),
  final: z2.boolean(),
  trackPath: z2.string().nullable(),
  track: trackSchema.nullable()
});
var orderSchema = z2.object({
  readAt: z2.string(),
  /** The items' statuses at the read; another one means the page is worth a second read. */
  signature: z2.string(),
  /** `YYYY-MM-DD`, the earliest item's last return day. */
  returnUntil: z2.string().nullable(),
  totalText: z2.string().nullable()
});
var sessionSchema = z2.object({
  version: z2.literal(1),
  jar: z2.unknown(),
  shipments: z2.record(z2.string(), shipmentSchema),
  orders: z2.record(z2.string(), orderSchema)
});
function loadSession(saved) {
  const parsed = sessionSchema.safeParse(saved);
  if (!parsed.success) {
    return { jar: restoreJar(null), shipments: {}, orders: {} };
  }
  return {
    jar: restoreJar(parsed.data.jar),
    shipments: parsed.data.shipments,
    orders: parsed.data.orders
  };
}
function serializeSession(session) {
  return {
    version: 1,
    jar: serializeJar(session.jar),
    shipments: session.shipments,
    orders: session.orders
  };
}
function rememberTrack(track) {
  if (track === null) {
    return null;
  }
  return {
    trackingId: track.trackingId,
    carrierCode: track.carrierCode,
    carrierHeader: track.carrierHeader,
    timeZone: track.timeZone,
    shortStatus: track.shortStatus,
    milestone: track.milestone,
    promiseMessage: track.promiseMessage,
    windowEndsInMs: track.windowEndsInMs,
    events: track.events.map((event) => ({ ...event }))
  };
}
function recallTrack(stored) {
  return stored === null ? null : {
    ...stored,
    promiseMessage: null,
    windowEndsInMs: null,
    csrfToken: null,
    mapShown: false,
    callout: null,
    // Its address has expired by now; the server kept the photo when it first saw it.
    deliveryPhotoUrl: null
  };
}

// providers/amazon/account.ts
var ORDERS_PATHS = ["/your-orders/orders", "/gp/css/order-history"];
var ORDER_PAGES = 2;
var MAX_SHIPMENT_LOADS = 8;
var DELIVERED_LOOKBACK_DAYS = 7;
var AMAZON_HOST_RE = /^(?:www\.)?amazon\.(?:com|de|co\.uk|ie|ca|com\.au|in)$/;
var StorefrontReader = class {
  constructor(context, storefront, session) {
    this.context = context;
    this.storefront = storefront;
    this.session = session;
    const own3 = onStorefront(storefront);
    this.#allow = (target) => own3(target) || target.protocol === "https:" && AMAZON_HOST_RE.test(target.hostname);
  }
  context;
  storefront;
  session;
  #minted = false;
  #allow;
  /** Whether this reader minted new cookies (so the session store holds older ones). */
  get minted() {
    return this.#minted;
  }
  async #mint() {
    const secret = this.context.secret;
    if (secret === null) {
      throw new SignInRejectedError3("Amazon is not signed in yet.");
    }
    this.#minted = true;
    await mintCookies(this.context.http, this.storefront, secret.refreshToken, this.session.jar);
  }
  /** The cookie jar, minted first when it holds nothing for the storefront. */
  async ensureCookies() {
    const cookies = await this.session.jar.getCookies(storefrontOrigin(this.storefront));
    if (cookies.length === 0) {
      await this.#mint();
    }
  }
  /**
   * One page; null when Amazon answers 404. An orders-list page is always asked for without
   * client-side decryption (see `plainOrdersUrl`).
   */
  async page(path) {
    const url = plainOrdersUrl(new URL(path, storefrontOrigin(this.storefront)));
    if (!this.#allow(url)) {
      throw new UnexpectedResponseError2("An Amazon link pointed away from the storefront.");
    }
    const language = this.storefront.signInLanguage.replace("_", "-");
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await this.context.http.request(url, {
        headers: {
          accept: "text/html",
          "accept-language": `${language},${language.slice(0, 2)};q=0.9`
        },
        jar: this.session.jar,
        allowRedirect: this.#allow
      });
      if (response.status === 404) {
        return null;
      }
      if (looksLikeCaptcha(response.body, response.url)) {
        throw new CaptchaError2("Amazon showed a captcha; the source is paused.");
      }
      if (response.status === 403 && !looksSignedOut(response.body, response.url)) {
        throw new TransientError2("Amazon answered HTTP 403 without a sign-in page (a bot block).");
      }
      const signedOut = response.status === 401 || (response.status === 200 || response.status === 403) && looksSignedOut(response.body, response.url);
      if (!signedOut) {
        if (response.status !== 200) {
          throw new TransientError2(`Amazon answered HTTP ${String(response.status)}.`);
        }
        return { body: response.body, url: response.url };
      }
      if (this.#minted) {
        throw new SignInRejectedError3("Amazon asks for a new sign-in.");
      }
      await this.#mint();
    }
    throw new SignInRejectedError3("Amazon asks for a new sign-in.");
  }
};
async function readListing(rules, reader) {
  const isStatus = (text) => readsAsStatus(rules, text);
  for (const path of ORDERS_PATHS) {
    let page = await reader.page(path);
    if (page === null) continue;
    const tiles = [];
    const orders = [];
    let encrypted = 0;
    const read = () => ({ tiles, orders, encrypted });
    for (let pages = 1; ; pages += 1) {
      const list = parseOrderList(page.body, isStatus);
      tiles.push(
        ...list.tiles.map((tile) => ({ ...tile, position: tiles.length + tile.position }))
      );
      orders.push(...list.orders);
      encrypted += list.encrypted;
      const next = list.orders.length === 0 ? null : nextOrdersPage(page.body);
      if (next === null) return { list: read(), more: hasMoreOrderPages(page.body) };
      if (pages >= ORDER_PAGES) return { list: read(), more: true };
      const following = await reader.page(next);
      if (following === null) return { list: read(), more: true };
      page = following;
    }
  }
  return null;
}
async function loadTrack(context, reader, lead) {
  let trackPath = lead.path;
  if (!isTrackPagePath(lead.path)) {
    const line = await reader.page(lead.path);
    trackPath = line === null ? null : parseTrackLink(line.body);
  }
  if (trackPath === null) {
    return { trackPath: null, track: null };
  }
  const page = await reader.page(trackPath);
  const track = page === null ? null : parseTrackPage(page.body);
  if (track !== null && track.trackingId === null && track.events.length === 0 && track.shortStatus !== "ORDER_PLACED") {
    context.reportUnknown("page", "track_page_without_tracking");
  }
  return { trackPath, track };
}
var ordinal2 = (day) => Date.UTC(day.year, day.month - 1, day.day);
function deliveredLongAgo(rules, lead, now, storefront) {
  if (mapStatus4(rules, AMAZON_ID, { text: lead.statusText })?.status !== "delivered") {
    return false;
  }
  const day = pastDay(rules, lead.statusText, now, storefront.timeZone);
  const reference = today(now, storefront.timeZone);
  return day !== null && ordinal2(reference) - ordinal2(day) > DELIVERED_LOOKBACK_DAYS * 864e5;
}
function groupTiles(rules, tiles) {
  const groups = /* @__PURE__ */ new Map();
  for (const tile of tiles) {
    if (isSkipped(rules, tile.statusText)) {
      continue;
    }
    const key = shipmentKey(tile);
    groups.set(key, [...groups.get(key) ?? [], tile]);
  }
  return groups;
}
function pickLoads(groups, session, isOld) {
  const candidates = [...groups.entries()].filter(
    ([key, tiles]) => session.shipments[key]?.final !== true && !(tiles[0] !== void 0 && isOld(tiles[0]))
  ).map(([key]) => key).sort(
    (a, b) => (session.shipments[a]?.readAt ?? "").localeCompare(session.shipments[b]?.readAt ?? "")
  );
  return new Set(candidates.slice(0, MAX_SHIPMENT_LOADS));
}
async function readAccount(context, rules) {
  const storefront = STOREFRONTS[context.config.storefront];
  const session = loadSession(context.session.load());
  const reader = new StorefrontReader(context, storefront, session);
  try {
    await reader.ensureCookies();
    return await collect(context, rules, storefront, session, reader);
  } finally {
    await context.session.save(serializeSession(session));
  }
}
async function collect(context, rules, storefront, session, reader) {
  const listing = await readListing(rules, reader);
  if (listing === null) {
    throw new UnexpectedResponseError2("Amazon's orders page was not found.");
  }
  const tiles = listing.list.tiles;
  if (listing.list.encrypted > 0) {
    context.reportUnknown("page", "orders_encrypted");
  }
  if (listing.list.orders.length === 0) {
    context.reportUnknown("page", "orders_without_lines");
    return { snapshots: [], complete: false };
  }
  const now = context.clock.now();
  const groups = groupTiles(rules, tiles);
  session.shipments = Object.fromEntries(
    Object.entries(session.shipments).filter(([key]) => groups.has(key))
  );
  const isOld = (lead) => deliveredLongAgo(rules, lead, now, storefront);
  const loads = pickLoads(groups, session, isOld);
  const snapshots = [];
  let complete = !listing.more && listing.list.encrypted === 0;
  for (const [key, group] of groups) {
    const lead = group[0];
    const remembered = session.shipments[key];
    if (lead === void 0) {
      continue;
    }
    let loaded;
    if (loads.has(key)) {
      loaded = await loadTrack(context, reader, lead);
    } else if (remembered !== void 0) {
      loaded = { trackPath: remembered.trackPath, track: recallTrack(remembered.track) };
    } else if (isOld(lead)) {
      loaded = { trackPath: null, track: null };
    } else {
      complete = false;
      continue;
    }
    const built = buildSnapshots({
      rules,
      storefront,
      tiles: group,
      ...loaded,
      now,
      report: (kind, value) => {
        context.reportUnknown(kind, value);
      }
    });
    const [first] = built;
    if (first === void 0) {
      continue;
    }
    snapshots.push(...built);
    if (loads.has(key)) {
      session.shipments[key] = {
        readAt: now.toISOString(),
        final: first.delivered && first.deliveredAt !== null,
        trackPath: loaded.trackPath,
        track: rememberTrack(loaded.track)
      };
    }
  }
  const { returnDays, list, captcha } = await withOrderDetails(context, {
    rules,
    storefront,
    session,
    reader,
    list: listing.list,
    now
  });
  return {
    snapshots: withReturnUntil(snapshots, returnDays),
    returns: tileReturns(rules, tiles),
    orders: orderReports(
      {
        rules,
        storefront,
        now,
        report: (kind, key) => {
          context.reportUnknown(kind, key);
        }
      },
      list
    ),
    complete,
    ...captcha ? { blocked: "captcha" } : {}
  };
}
async function withOrderDetails(context, input) {
  const { list } = input;
  const returnDays = /* @__PURE__ */ new Map();
  const { orders: details, captcha } = await readOrderDetails({
    ...input,
    tiles: list.tiles,
    report: (kind, value) => {
      context.reportUnknown(kind, value);
    },
    logger: context.logger
  });
  for (const [orderId, known] of details) {
    if (known.returnUntil !== null) returnDays.set(orderId, known.returnUntil);
  }
  const orders = list.orders.map((order) => ({
    ...order,
    totalText: details.get(order.orderId)?.totalText ?? null
  }));
  return { returnDays, list: { ...list, orders }, captcha };
}

// providers/amazon/email-rules.ts
var AMAZON_EMAIL_RULES = [
  {
    id: "dunning-amazon",
    name: "Amazon payment reminders",
    kind: "dunning",
    senders: {
      domains: [
        "amazon.de",
        "amazon.com",
        "amazon.co.uk",
        "amazon.it",
        "amazon.pl",
        "amazon.fr",
        "amazon.es",
        "amazon.nl",
        "amazon.ca",
        "amazon.com.au",
        "amazon.in"
      ]
    },
    subject: ["zahlungserinnerung|mahnung|payment reminder|payment overdue|inkasso"],
    extract: {
      order_number: [
        {
          pattern: "(?<order_number>\\b\\d{3}-\\d{7}-\\d{7}\\b)"
        }
      ]
    },
    event_keywords: [
      {
        event: "debt_collection",
        patterns: ["inkasso|collection agency"]
      },
      {
        event: "payment_warning",
        patterns: ["mahnung|overdue|final notice"],
        in: ["subject"]
      },
      {
        event: "payment_reminder",
        patterns: ["zahlungserinnerung|reminder|erinnerung"]
      }
    ],
    tests: [
      {
        fixture: "amazon-de-dunning.eml",
        expect: [
          {
            ruleId: "dunning-amazon",
            kind: "dunning",
            event: "payment_reminder",
            orderNumbers: ["302-1234567-1234567"]
          }
        ]
      },
      {
        fixture: "amazon-de-mahnung.eml",
        expect: [
          {
            ruleId: "dunning-amazon",
            event: "payment_warning",
            orderNumbers: ["028-7654321-7654321"]
          }
        ]
      }
    ]
  },
  {
    id: "order-amazon",
    name: "Amazon order confirmations, shipments and cancellations",
    kind: "order",
    senders: {
      domains: [
        "amazon.de",
        "amazon.com",
        "amazon.co.uk",
        "amazon.it",
        "amazon.pl",
        "amazon.fr",
        "amazon.es",
        "amazon.nl",
        "amazon.ca",
        "amazon.com.au",
        "amazon.in"
      ],
      local_parts: [
        "auto-confirm",
        "bestaetigung",
        "bestellung-aktuell",
        "shipment-tracking",
        "versandbestaetigung",
        "dispatch-confirmation",
        "conferma-ordine"
      ]
    },
    subject: [
      "^(?:versandt|shipped|dispatched|spedito|wysłano|enviado|storniert|cancell?ed)\\b",
      "ihre amazon\\.[a-z.]+[ -]bestellung|your amazon\\.[a-z.]+ order|bestellbestätigung|order confirmation|potwierdzenie zamówienia|conferma (?:del )?ordine"
    ],
    exclude: [
      "zahlungserinnerung|mahnung|zahlungsbestätigung|payment confirmation|conferma di pagamento|kundenkonto|customer account"
    ],
    extract: {
      // What the order costs in total.
      total: [
        {
          pattern: "(?:gesamtsumme|order total)\\s*:?\\s*(?<total>(?:[€$£]|EUR|USD|GBP)?[ \\t]?\\d[\\d.,]*(?:[ \\t]?(?:[€$£]|EUR|USD|GBP)){0,2})"
        }
      ],
      order_number: [
        {
          pattern: "(?<order_number>\\b\\d{3}-\\d{7}-\\d{7}\\b)"
        }
      ]
    },
    event_keywords: [
      {
        event: "order_cancelled",
        patterns: ["^(?:storniert|cancell?ed)|wurde storniert|has been cancell?ed"]
      },
      {
        event: "order_shipped",
        patterns: ["^(?:versandt|shipped|dispatched|spedito|wysłano|enviado)"],
        in: ["subject"]
      },
      {
        event: "order_confirmed",
        patterns: ["bestellung|order|bestätigung|zamówieni|ordine"],
        in: ["subject"]
      }
    ],
    require: ["order_number"],
    tests: [
      {
        fixture: "amazon-de-order-confirmed.eml",
        expect: [
          {
            ruleId: "order-amazon",
            total: {
              amount: 24.99,
              currency: "EUR"
            },
            kind: "order",
            event: "order_confirmed",
            orderNumbers: ["302-1234567-1234567"],
            trackingNumbers: []
          }
        ]
      },
      {
        fixture: "amazon-com-cancelled.eml",
        expect: [
          {
            ruleId: "order-amazon",
            event: "order_cancelled",
            orderNumbers: ["112-9999999-0000001"]
          }
        ]
      }
    ]
  },
  {
    id: "parcel-amazon",
    name: "Amazon shipping and delivery notifications",
    kind: "parcel",
    senders: {
      domains: [
        "amazon.de",
        "amazon.com",
        "amazon.co.uk",
        "amazon.it",
        "amazon.pl",
        "amazon.fr",
        "amazon.es",
        "amazon.nl",
        "amazon.ca",
        "amazon.com.au",
        "amazon.in"
      ],
      local_parts: [
        "shipment-tracking",
        "order-update",
        "conferma-spedizione",
        "delivering",
        "thehub",
        "versandbestaetigung",
        "dispatch-confirmation"
      ]
    },
    exclude: [
      "^(?:your )?(?:return|refund|rücksendung|rückgabe|erstattung|zwrot)",
      "zahlungserinnerung|mahnung"
    ],
    carrier: "amazon",
    carrier_from: "carrier",
    extractors: ["detect_tracking_numbers"],
    extract: {
      order_number: [
        {
          pattern: "(?<order_number>\\b\\d{3}-\\d{7}-\\d{7}\\b)"
        }
      ],
      carrier: [
        {
          pattern: "(?:delivery by|delivered by|zustellung durch|versand durch|versendet mit|carrier):?\\s*(?<carrier>[A-Za-z][A-Za-z .-]{1,30}?)\\s*(?:\\n|$|[.,(])",
          in: ["text"]
        }
      ],
      pickup_code: [
        {
          pattern: "package to pick up\\D{0,40}(?<pickup_code>\\d{6})",
          in: ["subject"]
        },
        {
          pattern: "(?:pickup code is|abholcode(?: lautet)?:?|one-time password is|einmalpasswort lautet)\\s*(?<pickup_code>\\d{6})",
          in: ["text"]
        }
      ],
      arrival: [
        {
          pattern: "(?<arrival>(?:now arriving|arriving|zustellung|ankunft|arriverà|dostawa)[^\\n]{0,60})",
          in: ["subject", "text"]
        }
      ],
      item: [
        {
          pattern: "^\\s*[•*]\\s*(?<item>[^\\n]{3,80})$",
          flags: ["i", "m"],
          in: ["text"]
        }
      ],
      tracking_url: [
        {
          pattern: '(?<tracking_url>https://www\\.amazon\\.(?:com?\\.)?[a-z]{2,3}/(?:gp/your-account/ship-track|progress-tracker/package|gp/css/shiptrack)[^\\s"<>]*)',
          in: ["text", "html"]
        }
      ]
    },
    status_keywords: [
      {
        status: "at_pickup_point",
        patterns: ["package to pick up|zur abholung bereit|abholbereit|ready for pickup"]
      },
      {
        status: "delivered",
        patterns: ["^(?:delivered|zugestellt|geliefert|dostarczono|consegna effettuata)"],
        in: ["subject"]
      },
      {
        status: "problem",
        patterns: [
          "running late|verspätet sich|delivery attempt|zustellversuch|could not be delivered"
        ]
      },
      {
        status: "out_for_delivery",
        patterns: ["out for delivery|wird heute zugestellt|zustellung heute|in zustellung"]
      }
    ],
    default_status: "in_transit",
    tests: [
      {
        fixture: "amazon-de-shipped.eml",
        time_zone: "Europe/Berlin",
        expect: [
          // Results come in rule-id order: the order rule reads the same email.
          {
            ruleId: "order-amazon",
            kind: "order",
            event: "order_shipped",
            orderNumbers: ["302-1234567-1234567"]
          },
          {
            ruleId: "parcel-amazon",
            kind: "parcel",
            carrier: "dhl_deutsche_post",
            trackingNumbers: ["00340434123456789012"],
            orderNumbers: ["302-1234567-1234567"],
            status: "in_transit",
            items: ["Beispielartikel, schwarz", "Ersatzkabel 2 m"],
            arrival: {
              from: "2026-11-20T00:00:00+01:00",
              to: "2026-11-21T00:00:00+01:00",
              allDay: true
            },
            trackingUrl: "https://www.amazon.de/gp/your-account/ship-track?orderId=302-1234567-1234567&shipmentId=Dx0Ex0Ax0Mx0P"
          }
        ]
      },
      {
        // A placeholder number and an instruction bullet: no tracking number, one real item.
        fixture: "amazon-de-placeholder-dpd.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "order-amazon"
          },
          {
            ruleId: "parcel-amazon",
            trackingNumbers: [],
            items: ["Beispielartikel"]
          }
        ]
      },
      {
        fixture: "amazon-com-delivered.eml",
        time_zone: "America/New_York",
        expect: [
          {
            ruleId: "parcel-amazon",
            carrier: "amazon",
            trackingNumbers: ["TBA301234567890"],
            orderNumbers: ["112-7654321-7654321"],
            status: "delivered"
          }
        ]
      },
      {
        fixture: "amazon-locker.eml",
        expect: [
          {
            ruleId: "parcel-amazon",
            status: "at_pickup_point",
            pickupCode: "246810",
            orderNumbers: ["114-1111111-2222222"]
          }
        ]
      },
      {
        fixture: "amazon-uk-late.eml",
        time_zone: "Europe/London",
        expect: [
          {
            ruleId: "parcel-amazon",
            status: "problem",
            orderNumbers: ["203-3333333-4444444"],
            arrival: {
              from: "2026-11-21T00:00:00+00:00",
              to: "2026-11-22T00:00:00+00:00",
              allDay: true
            }
          }
        ]
      },
      {
        fixture: "amazon-de-today-window.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-amazon",
            carrier: "amazon",
            trackingNumbers: ["DE2001234567"],
            status: "out_for_delivery",
            arrival: {
              from: "2026-11-18T17:00:00+01:00",
              to: "2026-11-18T19:00:00+01:00",
              allDay: false
            }
          }
        ]
      }
    ]
  },
  {
    id: "return-amazon",
    name: "Amazon returns and refunds",
    kind: "return",
    senders: {
      domains: [
        "amazon.de",
        "amazon.com",
        "amazon.co.uk",
        "amazon.it",
        "amazon.pl",
        "amazon.fr",
        "amazon.es",
        "amazon.nl",
        "amazon.ca",
        "amazon.com.au",
        "amazon.in"
      ],
      local_parts: [
        "order-update",
        "rueckgabe",
        "return",
        "returns",
        "no-reply",
        "payments-messages"
      ]
    },
    subject: [
      "return label|your return|refund|rücksendung|rückgabe|erstattung|zwrot|rimborso|rimborsato"
    ],
    exclude: ["^(?:delivered|out for delivery|dispatched|zugestellt):"],
    carrier_from: "carrier",
    extract: {
      order_number: [
        {
          pattern: "(?<order_number>\\b\\d{3}-\\d{7}-\\d{7}\\b)"
        }
      ],
      carrier: [
        {
          pattern: "(?:return carrier|versanddienstleister|mit|with)\\s*:?\\s*(?<carrier>DHL|Hermes|UPS|DPD|GLS|Royal Mail|USPS|InPost)\\b",
          in: ["text"]
        }
      ]
    },
    event_keywords: [
      {
        event: "refund_issued",
        patterns: ["refund|erstattung|zwrot kosztów|rimborsato|rimborso"],
        in: ["subject"]
      },
      {
        event: "return_received",
        patterns: ["(?:return|rücksendung) (?:received|erhalten|ist eingegangen)"]
      },
      {
        event: "return_started",
        patterns: ["return label|your return|rücksendung|rückgabe|zwrot przedmiotu"],
        in: ["subject"]
      }
    ],
    require: ["order_number"],
    tests: [
      {
        fixture: "amazon-de-refund.eml",
        expect: [
          {
            ruleId: "return-amazon",
            kind: "return",
            event: "refund_issued",
            orderNumbers: ["302-1234567-1234567"]
          }
        ]
      },
      {
        fixture: "amazon-de-payments-refund.eml",
        expect: [
          {
            ruleId: "return-amazon",
            kind: "return",
            event: "refund_issued",
            orderNumbers: ["302-7654321-7654321"]
          }
        ]
      },
      {
        fixture: "amazon-uk-return-label.eml",
        expect: [
          {
            ruleId: "return-amazon",
            event: "return_started",
            carrier: "royalmail",
            orderNumbers: ["203-3333333-4444444"]
          }
        ]
      }
    ]
  }
];

// providers/amazon/history.ts
import { z as z3 } from "zod";
import {
  defineAction,
  PageChangedError,
  UnexpectedResponseError as UnexpectedResponseError3
} from "open-parcels/provider";
var ORDERS_PATH = "/your-orders/orders";
var PAGE_REST_MS = 6e3;
var PAGE_JITTER_MS = 4e3;
var BREAK_EVERY_PAGES = 25;
var BREAK_MS = 2 * 6e4;
var LEG_PAGES = 300;
var LEG_REST_S = 60 * 60;
var SHAPE_RETRY_MS = 6e4;
var FOLLOW_DAYS = 90;
var FIRST_YEAR = 1995;
var PAGINATION_RE = /<ul\b[^>]*\bclass="a-pagination"/;
var Stopped = class extends Error {
  name = "Stopped";
};
var tileSchema = z3.object({
  orderId: z3.string(),
  lineItemId: z3.string(),
  shipmentId: z3.string(),
  packageId: z3.string(),
  path: z3.string(),
  title: z3.string(),
  statusText: z3.string(),
  note: z3.string().nullable(),
  placedText: z3.string().nullable(),
  position: z3.number(),
  imageUrl: z3.string().nullable()
});
var checkpointSchema = z3.object({
  /** The years planned, newest first. */
  years: z3.array(z3.number().int()),
  /** Index into `years` of the year being read. */
  year: z3.number().int().min(0),
  /** Path of the current year's next page as its "next" link named it; null: its first page. */
  page: z3.string().nullable(),
  /**
   * No time filter listed the years: `years` grows by the year before the last one read while
   * that one had orders, down to `oldest`.
   */
  probing: z3.boolean(),
  oldest: z3.number().int(),
  /** Pages of the current year read so far, for the phase text. */
  yearPage: z3.number().int().min(0),
  /** Orders of the current year read so far: the next page's `startIndex` on a mobile list. */
  yearOrders: z3.number().int().min(0),
  /** The order numbers of the current year's last page, to see a page that repeats it. */
  lastPage: z3.array(z3.string()),
  /** Shipments whose tracking pages are still to be read. */
  pending: z3.array(z3.array(tileSchema).min(1)),
  orders: z3.number().int().min(0),
  parcels: z3.number().int().min(0)
});
var importInputSchema = z3.object({
  since_year: z3.number().int().min(1995).max(2100).optional().describe("Leave empty to read back to the first order.").meta({ title: "Oldest year" })
});
var PacedReader = class {
  constructor(context, reader) {
    this.context = context;
    this.reader = reader;
  }
  context;
  reader;
  pages = 0;
  async page(path) {
    if (this.pages > 0) {
      const rest = this.pages % BREAK_EVERY_PAGES === 0 ? BREAK_MS : PAGE_REST_MS + Math.floor(Math.random() * PAGE_JITTER_MS);
      await this.context.wait(rest);
    }
    if (this.context.signal.aborted) {
      throw new Stopped("The job was stopped.");
    }
    this.pages += 1;
    return this.reader.page(path);
  }
  /** An orders page, read once more after a pause when its shape is not what was expected. */
  async ordersPage(path, read) {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return read(await this.page(path));
      } catch (error) {
        if (!(error instanceof UnexpectedResponseError3)) throw error;
        if (attempt > 0) throw new PageChangedError(error.message);
        this.context.reportUnknown("page", "history_unexpected_page");
        await this.context.wait(SHAPE_RETRY_MS);
      }
    }
  }
};
function yearPath(year, startIndex = 0) {
  const query = new URLSearchParams({ timeFilter: `year-${String(year)}` });
  if (startIndex > 0) query.set("startIndex", String(startIndex));
  return `${ORDERS_PATH}?${query.toString()}`;
}
function worthFollowing(rules, storefront, lead, now) {
  const placed = placedDay(lead.placedText);
  if (placed !== null && daysSince(placed, now, storefront.timeZone) > FOLLOW_DAYS) return false;
  return !deliveredLongAgo(rules, lead, now, storefront);
}
var keyOf = (group) => group[0] === void 0 ? "" : shipmentKey(group[0]);
var HistoryImport = class {
  constructor(context, rules) {
    this.context = context;
    this.rules = rules;
    this.#storefront = STOREFRONTS[context.config.storefront];
    this.#session = loadSession(context.session.load());
    this.#reader = new StorefrontReader(context, this.#storefront, this.#session);
    this.#paced = new PacedReader(context, this.#reader);
  }
  context;
  rules;
  #storefront;
  #session;
  #reader;
  #paced;
  summary(state) {
    return `${String(state.orders)} orders, ${String(state.parcels)} parcels`;
  }
  /** Reads the years the account has orders in, or plans to go back from the current one. */
  async plan(sinceYear) {
    const listed = await this.#paced.ordersPage(ORDERS_PATH, (page) => {
      if (page === null) {
        throw new UnexpectedResponseError3("Amazon's orders page was not found.");
      }
      const years = parseOrderYears(page.body);
      const read = parseOrderList(page.body, (text) => readsAsStatus(this.rules, text));
      if (years.length === 0 && read.orders.length === 0 && !PAGINATION_RE.test(page.body)) {
        throw new UnexpectedResponseError3("Amazon's orders page lists neither years nor orders.");
      }
      return years;
    });
    const oldest = Math.max(FIRST_YEAR, sinceYear ?? FIRST_YEAR);
    const probing = listed.length === 0;
    if (probing) {
      this.context.reportUnknown("page", "history_no_year_filter");
    }
    const current = today(this.context.clock.now(), this.#storefront.timeZone).year;
    return {
      years: (probing ? [current] : listed).filter((year) => year >= oldest),
      year: 0,
      page: null,
      probing,
      oldest,
      yearPage: 0,
      yearOrders: 0,
      lastPage: [],
      pending: [],
      orders: 0,
      parcels: 0
    };
  }
  /** Reads the tracking pages of a few pending shipments and stores their parcels. */
  async follow(state) {
    const now = this.context.clock.now();
    const batch = state.pending.slice(0, MAX_SHIPMENT_LOADS);
    const snapshots = [];
    for (const tiles of batch) {
      const lead = tiles[0];
      if (lead === void 0) continue;
      const loaded = await loadTrack(this.context, this.#paced, lead);
      const built = buildSnapshots({
        rules: this.rules,
        storefront: this.#storefront,
        tiles,
        ...loaded,
        now,
        report: (kind, value) => {
          this.context.reportUnknown(kind, value);
        }
      });
      snapshots.push(...built);
    }
    await this.context.emit({ snapshots });
    return {
      ...state,
      pending: state.pending.slice(batch.length),
      parcels: state.parcels + snapshots.length
    };
  }
  /** Reads the next page of the current year and stores its orders. */
  async readPage(state) {
    const year = state.years[state.year];
    if (year === void 0) return state;
    const { list, next } = await this.#paced.ordersPage(state.page ?? yearPath(year), (page) => {
      if (page === null) {
        throw new UnexpectedResponseError3("Amazon's orders page for a year was not found.");
      }
      const read = parseOrderList(page.body, (text) => readsAsStatus(this.rules, text));
      return { list: read, next: this.nextPage(state, year, read, page.body) };
    });
    const seen = new Set(state.lastPage);
    if (list.orders.length > 0 && list.orders.every((order) => seen.has(order.orderId))) {
      this.context.reportUnknown("page", "history_index_ignored");
      return { ...state, ...this.nextYear(state, year, false) };
    }
    const tiles = list.tiles;
    if (list.encrypted > 0) {
      this.context.reportUnknown("page", "orders_encrypted");
    }
    const emptyYear = list.orders.length === 0 && state.page === null;
    if (emptyYear && !state.probing) {
      this.context.reportUnknown("page", "history_year_without_lines");
    }
    const now = this.context.clock.now();
    const follow = [...groupTiles(this.rules, tiles).values()].filter((group) => {
      const lead = group[0];
      return lead !== void 0 && worthFollowing(this.rules, this.#storefront, lead, now);
    });
    const orders = orderReports(
      {
        rules: this.rules,
        storefront: this.#storefront,
        now,
        report: (kind, key) => {
          this.context.reportUnknown(kind, key);
        }
      },
      list
    );
    await this.context.emit({ orders });
    const known = new Set(state.pending.map(keyOf));
    return {
      ...state,
      ...next === null ? this.nextYear(state, year, emptyYear) : {
        page: next,
        yearPage: state.yearPage + 1,
        yearOrders: state.yearOrders + list.orders.length,
        lastPage: list.orders.map((order) => order.orderId)
      },
      pending: [...state.pending, ...follow.filter((group) => !known.has(keyOf(group)))],
      orders: state.orders + orders.length
    };
  }
  /**
   * The year's next page: the one its "next" link names, or on a list without a paging list (the
   * mobile one) the orders after those read so far. None after a page without orders.
   */
  nextPage(state, year, list, body) {
    if (list.orders.length === 0) return null;
    if (PAGINATION_RE.test(body)) return nextOrdersPage(body);
    return yearPath(year, state.yearOrders + list.orders.length);
  }
  /** The checkpoint's fields once `year` is read to its end. */
  nextYear(state, year, empty) {
    return {
      years: this.yearsAfter(state, year, empty),
      year: state.year + 1,
      page: null,
      yearPage: 0,
      yearOrders: 0,
      lastPage: []
    };
  }
  /**
   * The planned years once `year` is read. Going back year by year, the year before it is added
   * unless `year` had no order (the current year may have none yet) or is the oldest asked for.
   */
  yearsAfter(state, year, empty) {
    const previous = year - 1;
    const goOn = state.probing && (!empty || state.year === 0) && previous >= state.oldest;
    return goOn ? [...state.years, previous] : state.years;
  }
  async save(state) {
    if (this.#reader.minted) {
      await this.context.session.save(serializeSession(this.#session));
    }
    await this.context.checkpoint.save(state);
    const year = state.years[state.year];
    this.context.progress({
      done: state.year,
      total: state.probing ? null : state.years.length,
      phase: year === void 0 ? "Tracking pages" : `${String(year)}: page ${String(state.yearPage + 1)}`
    });
  }
  async run(saved, sinceYear) {
    let state = saved;
    try {
      await this.#reader.ensureCookies();
      if (state === void 0) {
        state = await this.plan(sinceYear);
        await this.save(state);
      }
      while (state.year < state.years.length || state.pending.length > 0) {
        if (this.context.signal.aborted) {
          return { status: "partial", summary: this.summary(state) };
        }
        if (this.#paced.pages >= LEG_PAGES) {
          return { status: "pause", seconds: LEG_REST_S, summary: this.summary(state) };
        }
        state = state.pending.length > 0 ? await this.follow(state) : await this.readPage(state);
        await this.save(state);
      }
      return { status: "done", summary: this.summary(state) };
    } catch (error) {
      if (error instanceof Stopped && state !== void 0) {
        return { status: "partial", summary: this.summary(state) };
      }
      throw error;
    }
  }
};
function importHistory(getRules) {
  return defineAction({
    input: importInputSchema,
    run(context, input) {
      const saved = checkpointSchema.safeParse(context.checkpoint.load());
      return new HistoryImport(context, getRules()).run(
        saved.success ? saved.data : void 0,
        input.since_year
      );
    }
  });
}

// providers/amazon/live.ts
import { z as z4 } from "zod";
import {
  own as own2,
  readJson,
  SignInRejectedError as SignInRejectedError4,
  TransientError as TransientError3,
  UnexpectedResponseError as UnexpectedResponseError4
} from "open-parcels/provider";
var MAP_PATH = "/progress-tracker/package/actions/map-tracking-deans-proxy";
var LIVE_STATES = {
  PICKED_UP: "en_route",
  RENDERED: "en_route",
  SKIPPED_STOP: "en_route",
  YOU_ARE_NEXT: "next_stop",
  DELIVERED: "delivered",
  DELIVERED_CONFIRMED: "delivered",
  PARTIALLY_DELIVERED: "ended",
  DELIVERY_ATTEMPTED: "ended",
  DELIVERY_FAILED: "ended",
  NOT_DELIVERED: "ended",
  REJECTED: "ended",
  ADDRESS_NOT_FOUND: "ended"
};
var liveRefSchema = z4.object({
  trackingId: z4.string().min(1),
  csrfToken: z4.string().min(1).nullable(),
  /** The package page's map callout ("4 stops away") from the last full poll. */
  callout: z4.string().nullable().default(null)
});
function stopsFromCallout(callout) {
  const match = callout === null ? null : /\b(\d{1,3})\b/.exec(callout);
  return match?.[1] === void 0 ? null : Number(match[1]);
}
var coordinate = z4.number();
var stopCount = z4.union([
  z4.number().int().min(0),
  z4.string().regex(/^\d{1,3}$/).transform(Number)
]);
var mapAnswerSchema = z4.object({
  success: z4.boolean(),
  packageLocationDetails: z4.object({
    trackingObjectState: z4.string(),
    stopsRemaining: stopCount.nullable().optional(),
    transporterDetails: z4.object({
      geoLocation: z4.object({
        latitude: coordinate.min(-90).max(90),
        longitude: coordinate.min(-180).max(180),
        accuracy: z4.number().min(0).nullable().optional(),
        /** Epoch seconds. */
        locationTime: z4.number().positive().nullable().optional()
      }).nullable().optional()
    }).nullable().optional()
  }).nullable().optional()
});
function parseAnswer(response) {
  const body = readJson(response, "Amazon's courier map");
  const parsed = mapAnswerSchema.safeParse(body);
  if (!parsed.success) {
    throw new UnexpectedResponseError4("Amazon's courier map answer had an unexpected shape.");
  }
  return parsed.data;
}
async function readLive(context, target) {
  const ref = liveRefSchema.safeParse(target.ref);
  if (!ref.success || ref.data.csrfToken === null) {
    context.logger.info({ reason: "no_token" }, "Amazon's courier map: no map token on the page.");
    return null;
  }
  const storefront = STOREFRONTS[context.config.storefront];
  const session = loadSession(context.session.load());
  const origin = storefrontOrigin(storefront);
  if ((await session.jar.getCookies(origin)).length === 0) {
    context.logger.info({ reason: "no_session" }, "Amazon's courier map: no session cookies.");
    return null;
  }
  const response = await context.http.request(new URL(MAP_PATH, origin), {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      "x-requested-with": "XMLHttpRequest"
    },
    // The page's own map posts a form (browsers show it as `formData`), not JSON.
    body: new URLSearchParams({
      trackingId: ref.data.trackingId,
      csrfToken: ref.data.csrfToken
    }).toString(),
    jar: session.jar,
    redirect: "manual"
  });
  const location = response.headers.get("location") ?? "";
  if (response.status === 401 || response.status === 403 || response.status >= 300 && response.status < 400 && location.includes("/ap/signin")) {
    throw new SignInRejectedError4("Amazon's courier map asks for a new sign-in.");
  }
  if (response.status !== 200) {
    throw new TransientError3(`Amazon's courier map answered HTTP ${String(response.status)}.`);
  }
  const answer = parseAnswer(response);
  const details = answer.packageLocationDetails ?? null;
  if (!answer.success || details === null) {
    context.logger.info(
      { reason: answer.success ? "no_details" : "refused" },
      "Amazon's courier map answered without a position."
    );
    return null;
  }
  const state = own2(LIVE_STATES, details.trackingObjectState);
  if (state === void 0) {
    context.reportUnknown("live_state", details.trackingObjectState);
    throw new UnexpectedResponseError4("Amazon's courier map reported a state we do not know.");
  }
  const onRoad = state === "en_route" || state === "next_stop";
  const fix = onRoad ? details.transporterDetails?.geoLocation ?? null : null;
  return {
    state,
    stopsAway: details.stopsRemaining ?? stopsFromCallout(ref.data.callout),
    latitude: fix?.latitude ?? null,
    longitude: fix?.longitude ?? null,
    accuracy: fix?.accuracy ?? null,
    positionAt: fix?.locationTime === void 0 || fix.locationTime === null ? null : new Date(fix.locationTime * 1e3).toISOString(),
    message: ref.data.callout
  };
}

// providers/amazon/index.ts
var configSchema = z5.object({
  storefront: z5.enum(STOREFRONT_IDS).describe("The Amazon storefront the account orders from.").meta({ title: "Storefront" })
});
var AMAZON_LIMIT = { intervalMs: 5e3, burst: 1 };
function amazonCarrier(rules) {
  let cached = rules;
  const getRules = () => cached ??= loadRules();
  return defineCarrier({
    id: AMAZON_ID,
    configSchema,
    secretSchema: amazonSecretSchema.nullable(),
    emailRules: AMAZON_EMAIL_RULES,
    signIn: pastedRedirect({
      start({ config }) {
        const deviceSerial = newDeviceSerial();
        const verifier = newVerifier();
        const storefront = STOREFRONTS[config.storefront];
        return Promise.resolve({
          url: signInUrl(storefront, deviceSerial, verifier),
          state: { deviceSerial, verifier, storefront: storefront.domain }
        });
      },
      async finish({ http }, rawState, pasted) {
        const state = signInStateSchema.parse(rawState);
        const storefront = STOREFRONTS[configSchema.shape.storefront.parse(state.storefront)];
        const code = authorizationCode(pasted);
        if (code === null) {
          throw new SignInRejectedError5("The pasted address holds no Amazon authorisation code.");
        }
        return registerDevice(http, storefront, state, code);
      }
    }),
    http: {
      limits: { "*": AMAZON_LIMIT },
      // Pages are read as a mobile browser: the order pages are the website.
      userAgent: {
        value: carrierKey2(AMAZON_ID, "browser_user_agent"),
        reason: "Amazon's order pages answer a library User-Agent with a robot check."
      }
    },
    actions: { import_history: importHistory(getRules) },
    fetchAccount: (context) => readAccount(context, getRules()),
    readLive: (context, target) => readLive(context, target)
  });
}

// amazon.entry.ts
var values = Object.values(amazon_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/amazon/index.ts must export one provider");
}
var amazon_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  amazon_entry_default as default
};
