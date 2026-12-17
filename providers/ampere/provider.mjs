// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/ampere/index.ts
var ampere_exports = {};
__export(ampere_exports, {
  ampere: () => ampere
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var CookieJar2 = server.CookieJar;
var RateLimitedError2 = server.RateLimitedError;
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var readJson2 = server.readJson;
var ruleStatus2 = server.ruleStatus;
var snapshot2 = server.snapshot;
var text = server.text;
var unescapeHtml2 = server.unescapeHtml;
var zonedIso2 = server.zonedIso;

// providers/ampere/page.ts
var CARRIER_ID = "ampere";
var ZONE = "Europe/Amsterdam";
var MONTHS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
var HISTORY_TIME = /^[A-Za-z]{2}\s+(\d{1,2})\s+([A-Za-z]{3})\s+(\d{1,2}):(\d{2})$/;
var decode = (value) => unescapeHtml2(value).trim();
function allById(html, id) {
  const pattern = new RegExp(`data-test-id="${id}"[^>]*>\\s*([^<]*?)\\s*<`, "g");
  return [...html.matchAll(pattern)].map((match) => decode(match[1] ?? "")).filter((value) => value !== "");
}
var firstById = (html, id) => allById(html, id)[0] ?? null;
function historyRows(html) {
  const rows = [];
  for (const row of html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)) {
    const status = firstById(row[1] ?? "", "history-entry-status");
    if (status !== null) {
      rows.push({ status, time: firstById(row[1] ?? "", "history-entry-time") });
    }
  }
  return rows;
}
function historyTime(value, now) {
  const match = HISTORY_TIME.exec(value.trim());
  const month = MONTHS.indexOf((match?.[2] ?? "").toLowerCase()) + 1;
  if (match === null || month === 0) {
    return null;
  }
  const wall = (year2) => zonedIso2(
    { year: year2, month, day: Number(match[1]), hour: Number(match[3]), minute: Number(match[4]) },
    ZONE
  );
  const year = Number(
    new Intl.DateTimeFormat("en", { timeZone: ZONE, year: "numeric" }).format(now)
  );
  const candidate = wall(year);
  if (candidate !== null && Date.parse(candidate) > now.getTime() + 24 * 60 * 60 * 1e3) {
    return wall(year - 1);
  }
  return candidate;
}
function ampereSnapshot(input, report) {
  const rows = historyRows(input.html);
  const statuses = rows.map((row) => row.status);
  const banner = firstById(input.html, "status-text");
  const current = statuses[0] ?? banner;
  for (const value of [
    ...statuses,
    ...statuses.length === 0 && banner !== null ? [banner] : []
  ]) {
    if (ruleStatus2(CARRIER_ID, value) === null) {
      report(value);
    }
  }
  const status = ruleStatus2(CARRIER_ID, current);
  const history = [];
  for (const row of rows) {
    const at = row.time === null ? null : historyTime(row.time, input.now);
    if (at !== null) {
      history.push({
        at,
        rawStatus: row.status,
        status: ruleStatus2(CARRIER_ID, row.status),
        location: null
      });
    }
  }
  const delivered = status === "delivered";
  const barcode = firstById(input.html, "barcode-value") ?? input.parcelToken;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: current,
    delivered,
    deliveredAt: delivered ? historyTime(rows[0]?.time ?? "", input.now) : null,
    expectedFrom: delivered ? null : isoTime2(input.window["from"], { naive: { zone: ZONE } }),
    expectedTo: delivered ? null : isoTime2(input.window["to"], { naive: { zone: ZONE } }),
    sender: firstById(input.html, "company-name-value") ?? "bol.com",
    receiver: firstById(input.html, "receiver-name"),
    history: newestFirst2(history),
    // The page itself is not kept: it holds the address. The parcel token opens nothing alone.
    raw: { barcode, statuses, times: rows.map((row) => row.time), banner, window: input.window }
  });
}

// providers/ampere/session.ts
var HOST = "bol.prd.amperebezorgt.nl";
var BASE = `https://${HOST}`;
var COOKIE = "tnt_sessions";
var PARCEL_PATH = /\/nl\/parcel\/([^/?#]+)/;
var ERROR_MARKERS = ['data-test-id="error-title"', 'data-test-id="error-message"'];
var DeadLinkError = class extends SignInRejectedError {
};
function allowedHop(target) {
  return target.protocol === "https:" && (target.hostname === "link.bol.com" || target.hostname === "amperebezorgt.nl" || target.hostname.endsWith(".amperebezorgt.nl"));
}
var isErrorPage = (body) => ERROR_MARKERS.some((marker) => body.includes(marker));
async function exchange(http, link) {
  let start;
  try {
    start = new URL(link);
  } catch {
    throw new DeadLinkError("An Ampère tracking link is not a valid address.");
  }
  if (!allowedHop(start)) {
    throw new DeadLinkError("An Ampère tracking link points somewhere unexpected.");
  }
  const jar = new CookieJar2();
  const response = await http.request(start, { jar, allowRedirect: allowedHop });
  if ([400, 401, 403, 404, 410].includes(response.status)) {
    throw new DeadLinkError(`Ampère refused a tracking link (HTTP ${response.status}).`);
  }
  if (response.status !== 200) {
    throw new TransientError(`Ampère answered HTTP ${response.status} for a tracking link.`);
  }
  const parcelToken = PARCEL_PATH.exec(response.url)?.[1];
  if (parcelToken === void 0) {
    throw new UnexpectedResponseError("An Ampère tracking link landed on an unexpected page.");
  }
  const cookies = await jar.getCookies(response.url);
  const cookie = cookies.find((entry) => entry.key === COOKIE)?.value;
  if (cookie === void 0) {
    throw new UnexpectedResponseError("Following an Ampère tracking link set no session.");
  }
  return {
    session: { cookie, parcelToken },
    html: isErrorPage(response.body) ? null : response.body
  };
}
async function parcelPage(http, session) {
  const response = await http.request(new URL(`${BASE}/nl/parcel/${session.parcelToken}`), {
    headers: { cookie: `${COOKIE}=${session.cookie}`, accept: "text/html" },
    redirect: "manual"
  });
  if (response.status === 401 || response.status === 403) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`Ampère's parcel page answered HTTP ${response.status}.`);
  }
  return isErrorPage(response.body) ? null : response.body;
}
async function deliveryWindow(http, session) {
  try {
    const url = new URL(`${BASE}/api/progress`);
    url.searchParams.set("sid", session.parcelToken);
    const response = await http.request(url, {
      headers: { cookie: `${COOKIE}=${session.cookie}`, accept: "application/json" }
    });
    if (response.status !== 200) {
      return {};
    }
    const window = asObject2(asObject2(readJson2(response, "Ampère progress"))["data"])["deliveryWindow"];
    return isObject2(window) ? window : {};
  } catch (error) {
    if (error instanceof RateLimitedError2) {
      throw error;
    }
    return {};
  }
}
function storedSession(value) {
  const stored = asObject2(value);
  const cookie = text(stored["cookie"]);
  const parcelToken = text(stored["parcelToken"]);
  return cookie === null || parcelToken === null ? null : { cookie, parcelToken };
}

// providers/ampere/index.ts
var configSchema = z2.looseObject({});
var secretSchema = z2.object({
  trackingLinks: z2.array(z2.url()).min(1).describe("The tracking links from bol.com's shipping e-mails, one per parcel.").meta({ title: "Tracking links" })
});
async function readParcel(context, link, known) {
  let session = known;
  let html = known === null ? null : await parcelPage(context.http, known);
  if (html === null) {
    ({ session, html } = await exchange(context.http, link));
  }
  if (html === null || session === null) {
    throw new DeadLinkError("Ampère refused the session a tracking link just created.");
  }
  const window = await deliveryWindow(context.http, session);
  const parcel = ampereSnapshot(
    { html, parcelToken: session.parcelToken, window, now: context.clock.now() },
    (value) => {
      context.reportUnknown("status_text", value);
    }
  );
  return { parcel, session };
}
async function readLink(context, link, known) {
  try {
    return await readParcel(context, link, known);
  } catch (error) {
    if (!(error instanceof DeadLinkError)) {
      throw error;
    }
    context.logger.warn({}, "An Ampère tracking link no longer works; it can be removed.");
    return null;
  }
}
async function fetchAccount(context) {
  const stored = asObject2(context.session.load());
  const sessions = {};
  const snapshots = [];
  let dead = 0;
  try {
    for (const link of context.secret.trackingLinks) {
      const read = await readLink(context, link, storedSession(stored[link]));
      if (read === null) {
        dead += 1;
        continue;
      }
      snapshots.push(read.parcel);
      sessions[link] = read.session;
    }
  } finally {
    const kept = Object.fromEntries(
      context.secret.trackingLinks.filter((link) => link in sessions || storedSession(stored[link]) !== null).map((link) => [link, sessions[link] ?? storedSession(stored[link])])
    );
    await context.session.save(kept);
  }
  if (dead === context.secret.trackingLinks.length) {
    throw new SignInRejectedError("None of the Ampère tracking links works any more.");
  }
  return { snapshots, complete: dead === 0 };
}
var ampere = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "api_key" },
  http: {
    limits: {
      [HOST]: { intervalMs: 5e3, burst: 2 },
      "link.bol.com": { intervalMs: 1e4, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount
});

// ampere.entry.ts
var values = Object.values(ampere_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/ampere/index.ts must export one provider");
}
var ampere_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  ampere_entry_default as default
};
