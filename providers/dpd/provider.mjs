// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/dpd/index.ts
var dpd_exports = {};
__export(dpd_exports, {
  dpd: () => dpd
});
import { z as z4 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var CaptchaError2 = server.CaptchaError;
var ConnectionResetError2 = server.ConnectionResetError;
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var restoreJar2 = server.restoreJar;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var serializeJar2 = server.serializeJar;
var snapshot2 = server.snapshot;
var textOf2 = server.textOf;
var trackEach2 = server.trackEach;
var unescapeHtml2 = server.unescapeHtml;
var wallTimeAt2 = server.wallTimeAt;
var zonedIso2 = server.zonedIso;

// providers/dpd/account.ts
import { z as z2 } from "zod";

// providers/dpd/html.ts
var ATTRIBUTE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
var OPENING_TAG = /<([A-Za-z][\w:-]*)\b([^>]*)>/g;
var INPUT = /<input\b([^>]*)>/gi;
var VOID_TAGS = /* @__PURE__ */ new Set(["input", "img", "br", "hr", "meta", "link"]);
function attributes(raw) {
  const result = /* @__PURE__ */ new Map();
  for (const match of raw.matchAll(ATTRIBUTE)) {
    const name = match[1]?.toLowerCase();
    if (name !== void 0) {
      result.set(name, unescapeHtml2(match[2] ?? match[3] ?? ""));
    }
  }
  return result;
}
var Page = class {
  constructor(html) {
    this.html = html;
    const lowered = html.toLowerCase();
    for (const match of html.matchAll(OPENING_TAG)) {
      const attrs = attributes(match[2] ?? "");
      const id = attrs.get("id");
      const tag = (match[1] ?? "").toLowerCase();
      if (id === void 0 || id === "" || this.#controls.has(id)) {
        continue;
      }
      const start = match.index + match[0].length;
      const end = VOID_TAGS.has(tag) ? -1 : lowered.indexOf(`</${tag}`, start);
      this.#controls.set(id, { attrs, text: end === -1 ? "" : textOf2(html.slice(start, end)) });
    }
  }
  html;
  #controls = /* @__PURE__ */ new Map();
  get ids() {
    return [...this.#controls.keys()];
  }
  control(id) {
    return this.#controls.get(id);
  }
  text(id) {
    return this.#controls.get(id)?.text;
  }
  value(id) {
    const control = this.#controls.get(id);
    return control === void 0 ? void 0 : control.attrs.get("value") ?? "";
  }
};
var SKIPPED_INPUT_TYPES = /* @__PURE__ */ new Set(["submit", "button", "image", "checkbox", "radio", "password"]);
function formFields(html) {
  const fields = /* @__PURE__ */ new Map();
  for (const match of html.matchAll(INPUT)) {
    const attrs = attributes(match[1] ?? "");
    const name = attrs.get("name");
    const type = (attrs.get("type") ?? "text").toLowerCase();
    if (name === void 0 || name === "" || SKIPPED_INPUT_TYPES.has(type)) {
      continue;
    }
    fields.set(name, attrs.get("value") ?? "");
  }
  return fields.has("__VIEWSTATE") && fields.has("__EVENTVALIDATION") ? fields : null;
}
function inputValues(html, name) {
  const values2 = [];
  for (const match of html.matchAll(INPUT)) {
    const attrs = attributes(match[1] ?? "");
    if (attrs.get("name") === name) {
      values2.push((attrs.get("value") ?? "").replace(/\s+/g, " ").trim());
    }
  }
  return values2;
}

// providers/dpd/account-page.ts
var SIGNED_IN_MARKER = 'id="modBurgerNavi_btnLogout"';
var PORTAL_HOST = "portal.dpd.de";
var PORTAL_SIGNED_IN_MARKER = "btnHomeMyParcel";
function isSignedIn(html) {
  return html.includes(SIGNED_IN_MARKER);
}
function isPortalSignedIn(url, html) {
  return new URL(url).hostname === PORTAL_HOST && html.includes(PORTAL_SIGNED_IN_MARKER);
}
var FORM_TAG = /<form\b[^>]*>/gi;
var SITEKEY = /data-sitekey\s*=\s*"[^"]+"/i;
var RECAPTCHA_SCRIPT = /recaptcha\/(?:api|enterprise)\.js/i;
var INLINE_MESSAGE = /<(\w+)\b[^>]*\bclass="[^"]*\bdgs-inline-message\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/gi;
function hasCaptcha(html) {
  for (const [tag] of html.matchAll(FORM_TAG)) {
    if (tag.includes("german-sso-login-form") && tag.includes("dgs-form-has-captcha")) {
      return true;
    }
  }
  return SITEKEY.test(html) || RECAPTCHA_SCRIPT.test(html);
}
function loginRejected(html, username) {
  if (!html.includes('name="dpg_username"')) {
    return false;
  }
  for (const match of html.matchAll(INLINE_MESSAGE)) {
    if (textOf2(match[2] ?? "") !== "") {
      return true;
    }
  }
  const submitted = username.trim().toLowerCase();
  return inputValues(html, "dpg_username").some(
    (value) => value !== "" && value.toLowerCase() !== submitted
  );
}
var PREFIX = "ContentPlaceHolder1_";
var ROW_PREFIX = `${PREFIX}repParcelList_`;
var SLOTS = ["Start", "OnTheRoad", "DeliveryDepot", "CarLoad", "Delivered"];
var TABS = ["incoming", "sending", "returning"];
function icon(control) {
  const match = /status_(\d+)\.svg/.exec(control?.attrs.get("src") ?? "");
  return match?.[1] === void 0 ? null : Number(match[1]);
}
function tabCounter(page, tab, missing) {
  const id = `${PREFIX}counterGet${tab.charAt(0).toUpperCase()}${tab.slice(1)}Parcel`;
  const text3 = page.text(id);
  if (text3 === void 0) {
    missing(id);
  }
  return text3 !== void 0 && /^\d+$/.test(text3) ? Number(text3) : null;
}
function listRows(page, missing) {
  const rows = [];
  for (let index = 0; ; index += 1) {
    const number = page.control(`${ROW_PREFIX}labParcelNo_${index}`);
    if (number === void 0) {
      return rows;
    }
    const sentence = page.text(`${ROW_PREFIX}labDeliveryStatus_${index}`);
    if (sentence === void 0) {
      missing(`${ROW_PREFIX}labDeliveryStatus`);
    }
    const iconControl = page.control(`${ROW_PREFIX}imgDeliverStatus_${index}`);
    if (iconControl === void 0) {
      missing(`${ROW_PREFIX}imgDeliverStatus`);
    }
    if (number.text !== "") {
      rows.push({ index, barcode: number.text, sentence: sentence ?? "", icon: icon(iconControl) });
    }
  }
}
var PAGER_LIKE = /pager|_(?:btn|lnk)(?:next|more|loadmore|showmore)\w*$/i;
function hasPager(page) {
  return page.ids.some((id) => id.startsWith(PREFIX) && PAGER_LIKE.test(id));
}
function readDetail(page, missing) {
  const barcode = page.value(`${PREFIX}hidParcelNo`);
  if (barcode === void 0) {
    missing(`${PREFIX}hidParcelNo`);
    return null;
  }
  const slots = SLOTS.map((slot) => {
    const text3 = page.text(`${PREFIX}labStatus${slot}`);
    const date = page.text(`${PREFIX}labStatus${slot}Date`);
    if (text3 === void 0 || date === void 0) {
      missing(`${PREFIX}labStatus${slot}`);
    }
    return { slot, text: text3 ?? "", date: date ?? "" };
  });
  return {
    barcode,
    slots,
    icon: icon(page.control(`${PREFIX}imgParcelStatus`)),
    weightText: page.value(`${PREFIX}hidWeight`) ?? "",
    flowType: page.value(`${PREFIX}hidParcelFlowTypeID`) ?? ""
  };
}

// providers/dpd/status.ts
function mapDpd(raw) {
  return rulesStatus2("dpd", raw);
}
function textStatus(text3) {
  return text3.trim() === "" ? null : mapDpd({ text: text3 })?.status ?? null;
}
function trackingStepStatus(code) {
  return mapDpd({ code: `step:${code}` })?.status ?? mapDpd({ code })?.status ?? null;
}
function iconStatus(icon2) {
  return icon2 === null ? null : mapDpd({ code: `icon:${String(icon2)}` })?.status ?? null;
}
var KNOWN_ICON_PAIRS = /* @__PURE__ */ new Set(["6:delivered", "3:returning"]);
var KNOWN_SLOT_TEXTS = new Set(
  [
    "Paketinfo an DPD übergeben",
    "Paket unterwegs",
    "Paket im Paketzustellzentrum",
    "Paket in Zustellung",
    "Paket zugestellt",
    "Retoure Paket an DPD übergeben",
    "Retoure unterwegs",
    "Retoure an Versender"
  ].map((text3) => text3.toLowerCase())
);
function publicUrl(barcode) {
  return rulesTrackingUrl2("dpd", barcode, "de");
}

// providers/dpd/time.ts
var ZONE = "Europe/Berlin";
var DAY_MS = 24 * 36e5;
var FUTURE_TOLERANCE_DAYS = 7;
function isRealDay({ year, month, day }) {
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}
function localIso(day, hour = 0, minute = 0, second = 0) {
  const iso = zonedIso2({ ...day, hour, minute, second }, ZONE);
  if (iso === null) {
    throw new UnexpectedResponseError("DPD showed a local time that does not exist.");
  }
  return iso;
}
function todayIn(now) {
  const { year, month, day } = wallTimeAt2(now.getTime(), ZONE);
  return { year, month, day };
}
var ordinal = (day) => Date.UTC(day.year, day.month - 1, day.day) / DAY_MS;
function inferYears(raw, today) {
  let previous = null;
  return raw.map((text3) => {
    const match = /^(\d{1,2})\.(\d{1,2})\.$/.exec(text3.trim());
    if (match === null) {
      return null;
    }
    const day = Number(match[1]);
    const month = Number(match[2]);
    let candidate = { year: today.year, month, day };
    if (ordinal(candidate) > ordinal(today) + FUTURE_TOLERANCE_DAYS) {
      candidate = { ...candidate, year: today.year - 1 };
    }
    if (previous !== null && ordinal(candidate) < ordinal(previous)) {
      candidate = { ...candidate, year: candidate.year + 1 };
    }
    if (!isRealDay(candidate)) {
      return null;
    }
    previous = candidate;
    return candidate;
  });
}
function dayInSentence(sentence, today) {
  const match = /(\d{1,2})\.(\d{1,2})\.(\d{4})?/.exec(sentence);
  if (match === null) {
    return null;
  }
  if (match[3] === void 0) {
    return inferYears([`${match[1] ?? ""}.${match[2] ?? ""}.`], today)[0] ?? null;
  }
  const day = { year: Number(match[3]), month: Number(match[2]), day: Number(match[1]) };
  return isRealDay(day) ? day : null;
}
function localTimestamp(text3) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(text3.trim());
  if (match === null) {
    return null;
  }
  const day = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  if (!isRealDay(day)) {
    return null;
  }
  return localIso(day, Number(match[4]), Number(match[5]), Number(match[6] ?? "0"));
}

// providers/dpd/account-normalize.ts
var isDated = (slot) => slot.date !== "" && slot.date !== "-";
var isReached = (slot) => slot.text !== "" && slot.text !== "-";
function slotStatus(slot) {
  return mapDpd({ code: slot.slot })?.status ?? null;
}
function isReturn(sentence, slots) {
  return textStatus(sentence) === "returning" || slots.some((slot) => isReached(slot) && textStatus(slot.text) === "returning");
}
function accountStatus(sentence, icon2, slots) {
  const all = slots ?? [];
  if (isReturn(sentence, all)) {
    return "returning";
  }
  const furthest = all.filter(isDated).at(-1);
  const delivered = furthest === void 0 ? iconStatus(icon2) === "delivered" : furthest.slot === "Delivered";
  const sentenceStatus = textStatus(sentence);
  const pickupWording = sentenceStatus === "at_pickup_point" || furthest !== void 0 && textStatus(furthest.text) === "at_pickup_point";
  if (!delivered && pickupWording) {
    return "at_pickup_point";
  }
  if (furthest !== void 0) {
    return slotStatus(furthest);
  }
  return sentenceStatus ?? iconStatus(icon2);
}
function history(slots, days, returning) {
  const events = [];
  slots.forEach((slot, index) => {
    const day = days[index];
    if (day === null || day === void 0) {
      return;
    }
    events.push({
      at: localIso(day),
      // On a return every milestone is part of the way back; none may read as a delivery.
      status: returning ? "returning" : slotStatus(slot),
      rawStatus: slot.text,
      location: null
    });
  });
  return events;
}
function weightKg2(text3) {
  if (!/^\d+(?:[.,]\d+)?$/.test(text3)) {
    return null;
  }
  const value = Number(text3.replace(",", "."));
  return value > 0 ? value : null;
}
function collectUnknowns(parcel, status, report) {
  for (const slot of parcel.detail?.slots ?? []) {
    if (isReached(slot) && !KNOWN_SLOT_TEXTS.has(slot.text.toLowerCase())) {
      report("milestone_text", `${slot.slot}:${slot.text}`);
    }
  }
  const flowType = parcel.detail?.flowType ?? "";
  if (flowType !== "" && flowType !== "0") {
    report("flow_type", flowType);
  }
  const { icon: icon2, sentence } = parcel.row;
  if (icon2 !== null && !KNOWN_ICON_PAIRS.has(`${icon2}:${status ?? "null"}`)) {
    report("status_icon", `${icon2}:${status ?? "null"}`);
  }
  if (status === null) {
    report("status_text", sentence.replace(/\d{1,2}\.\d{1,2}\.(\d{4})?/g, "").trim());
  }
}
function accountSnapshot(parcel, today, report) {
  const { row, detail, tab } = parcel;
  const slots = detail?.slots ?? null;
  const historySlots = slots ?? parcel.staleDetail?.slots ?? [];
  const days = inferYears(
    historySlots.map((slot) => slot.date),
    today
  );
  const status = accountStatus(row.sentence, row.icon, slots);
  collectUnknowns(parcel, status, report);
  const dayOf = (name) => days[historySlots.findIndex((slot) => slot.slot === name)] ?? null;
  const delivered = status === "delivered";
  const deliveredDay = delivered ? dayOf("Delivered") ?? dayInSentence(row.sentence, today) : null;
  const loadedDay = status === "out_for_delivery" ? dayOf("CarLoad") : null;
  return snapshot2({
    carrier: "dpd",
    trackingNumber: row.barcode,
    direction: tab === "incoming" ? "receiving" : "sending",
    status,
    rawStatus: row.sentence === "" ? null : row.sentence,
    delivered,
    deliveredAt: deliveredDay === null ? null : localIso(deliveredDay),
    expectedFrom: loadedDay === null ? null : localIso(loadedDay),
    expectedTo: loadedDay === null ? null : localIso(loadedDay, 23, 59, 59),
    pickup: status === "at_pickup_point",
    url: publicUrl(row.barcode),
    weightKg: weightKg2(detail?.weightText ?? ""),
    history: history(historySlots, days, isReturn(row.sentence, historySlots)),
    raw: {
      tab,
      statusSentence: row.sentence,
      statusIcon: row.icon,
      detailIcon: detail?.icon ?? null,
      slots,
      weightText: detail?.weightText ?? "",
      flowType: detail?.flowType ?? ""
    }
  });
}

// providers/dpd/account.ts
var LOGIN_URL = "https://www.dpd.com/de/de/mydpd-anmelden-und-registrieren/?lng=DEU";
var PORTAL_URL = "https://portal.dpd.de/home_pn.aspx";
var INBOX_URL = "https://my.dpd.de/myParcel.aspx";
var HOP_TARGET = "ctl00$cphBody$ctl00$btnHomeMyParcel";
var TAB_TARGETS = {
  incoming: "ctl00$ContentPlaceHolder1$btnGetIncomingParcel",
  sending: "ctl00$ContentPlaceHolder1$btnGetSendingParcel",
  returning: "ctl00$ContentPlaceHolder1$btnGetReturningParcel"
};
var rowTarget = (index) => `ctl00$ContentPlaceHolder1$repParcelList$ctl${String(index).padStart(2, "0")}$btnSelectParcel`;
var UNOPENED_BACKOFF_MS = 60 * 6e4;
var slotSchema = z2.object({
  slot: z2.enum(["Start", "OnTheRoad", "DeliveryDepot", "CarLoad", "Delivered"]),
  text: z2.string(),
  date: z2.string()
});
var detailSchema = z2.object({
  barcode: z2.string(),
  slots: z2.array(slotSchema).readonly(),
  icon: z2.number().nullable(),
  weightText: z2.string(),
  flowType: z2.string()
});
var sessionSchema = z2.object({
  jar: z2.unknown(),
  signInBlockedUntil: z2.number().nullable(),
  /** Detail panels by `tab:tracking number`, reused while the row's sentence and icon are unchanged. */
  details: z2.record(z2.string(), z2.object({ fingerprint: z2.string(), detail: detailSchema }))
});
function loadState(saved) {
  const parsed = sessionSchema.safeParse(saved);
  return parsed.success ? parsed.data : { jar: null, signInBlockedUntil: null, details: {} };
}
function isAllowedHost(target) {
  const host = target.hostname;
  return target.protocol === "https:" && (host === "dpd.com" || host.endsWith(".dpd.com") || host.endsWith(".dpd.de"));
}
var PAGE_HEADERS = {
  accept: "text/html,application/xhtml+xml,*/*;q=0.8",
  "accept-language": "de-DE,de;q=0.9"
};
var AccountRun = class {
  constructor(context, credentials) {
    this.context = context;
    this.credentials = credentials;
    this.#state = loadState(context.session.load());
    this.#jar = restoreJar2(this.#state.jar);
  }
  context;
  credentials;
  #jar;
  #state;
  #missing = /* @__PURE__ */ new Set();
  async #page(url, init = {}) {
    const response = await this.context.http.request(new URL(url), {
      ...init.form === void 0 ? {} : { method: "POST", body: init.form },
      headers: {
        ...PAGE_HEADERS,
        ...init.referer === void 0 ? {} : { referer: init.referer, origin: new URL(init.referer).origin }
      },
      jar: this.#jar,
      allowRedirect: isAllowedHost
    });
    return checkPage(response);
  }
  async #postback(url, html, target) {
    const fields = formFields(html);
    if (fields === null) {
      throw new UnexpectedResponseError("A myDPD page did not carry its form state.");
    }
    fields.set("__EVENTTARGET", target);
    fields.set("__EVENTARGUMENT", "");
    return this.#page(url, { form: new URLSearchParams([...fields]), referer: url });
  }
  /** Rungs 1 and 2: the parcel list from the stored cookies, or through the portal hop. */
  async #reuseSession() {
    const inbox = await this.#page(INBOX_URL);
    if (isSignedIn(inbox.body)) {
      return inbox.body;
    }
    const portal = await this.#page(PORTAL_URL);
    if (!isPortalSignedIn(portal.url, portal.body)) {
      return null;
    }
    const hopped = await this.#postback(PORTAL_URL, portal.body, HOP_TARGET);
    return isSignedIn(hopped.body) ? hopped.body : null;
  }
  /** Rung 3: sign in, at most once per poll, and open the parcel list. */
  async #signInAndOpen() {
    const now = this.context.clock.now().getTime();
    if (this.#state.signInBlockedUntil !== null && this.#state.signInBlockedUntil > now) {
      throw new TransientError("The last myDPD sign-in did not open the parcel list; waiting.");
    }
    const portal = await this.#signIn();
    const hopped = await this.#postback(PORTAL_URL, portal.body, HOP_TARGET);
    if (!isSignedIn(hopped.body)) {
      this.#state.signInBlockedUntil = now + UNOPENED_BACKOFF_MS;
      await this.#save();
      throw new UnexpectedResponseError("Signed in to myDPD, but the parcel list did not open.");
    }
    this.#state.signInBlockedUntil = null;
    return hopped.body;
  }
  async #signIn() {
    const response = await this.context.http.request(new URL(LOGIN_URL), {
      method: "POST",
      body: new URLSearchParams({
        dpg_username: this.credentials.username,
        dpg_password: this.credentials.password
      }),
      headers: { ...PAGE_HEADERS, origin: "https://www.dpd.com", referer: LOGIN_URL },
      jar: this.#jar,
      redirect: "manual",
      allowRedirect: isAllowedHost
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location !== null) {
      const target = new URL(location, LOGIN_URL);
      if (target.hostname !== "portal.dpd.de" || !target.search.includes("dpd_token=")) {
        throw new UnexpectedResponseError("myDPD sign-in redirected somewhere unexpected.");
      }
      return this.#page(target.toString());
    }
    if (response.status !== 200) {
      throw new TransientError(`myDPD sign-in answered HTTP ${response.status}.`);
    }
    if (hasCaptcha(response.body)) {
      throw new CaptchaError2("myDPD asks for a captcha at sign-in; sign in once in a browser.");
    }
    if (loginRejected(response.body, this.credentials.username)) {
      throw new SignInRejectedError("myDPD rejected the username or password.");
    }
    throw new UnexpectedResponseError("myDPD sign-in returned an unexpected page.");
  }
  async #save() {
    this.#state.jar = serializeJar2(this.#jar);
    await this.context.session.save(this.#state);
  }
  #reportMissing = (controlId) => {
    if (!this.#missing.has(controlId)) {
      this.#missing.add(controlId);
      this.context.reportUnknown("missing_control", controlId);
    }
  };
  async run() {
    const html = await this.#reuseSession() ?? await this.#signInAndOpen();
    await this.#save();
    const { parcels, complete } = await this.#readTabs(html);
    const seen = new Set(parcels.map((parcel) => `${parcel.tab}:${parcel.row.barcode}`));
    this.#state.details = Object.fromEntries(
      Object.entries(this.#state.details).filter(([key]) => seen.has(key))
    );
    await this.#save();
    const today = todayIn(this.context.clock.now());
    const report = (kind, key) => {
      this.context.reportUnknown(kind, key);
    };
    return {
      snapshots: parcels.map((parcel) => accountSnapshot(parcel, today, report)),
      complete
    };
  }
  async #readTabs(first) {
    const firstPage = new Page(first);
    const parcels = [];
    let complete = true;
    let html = first;
    for (const tab of TABS) {
      if (tab !== "incoming") {
        if (tabCounter(firstPage, tab, this.#reportMissing) === 0) {
          continue;
        }
        html = await this.#requireSignedIn(this.#postback(INBOX_URL, html, TAB_TARGETS[tab]));
      }
      const page = new Page(html);
      if (hasPager(page)) {
        this.context.reportUnknown("pager", tab);
        complete = false;
      }
      for (const row of listRows(page, this.#reportMissing)) {
        const read = await this.#readRow(html, tab, row);
        html = read.html;
        parcels.push(read.parcel);
      }
    }
    return { parcels, complete };
  }
  async #requireSignedIn(pending) {
    const response = await pending;
    if (!isSignedIn(response.body)) {
      throw new UnexpectedResponseError("The myDPD session ended in the middle of a poll.");
    }
    return response.body;
  }
  /** Attaches a row's detail panel; returns the page the next postback chains from. */
  async #readRow(html, tab, row) {
    const key = `${tab}:${row.barcode}`;
    const fingerprint = `${row.sentence}|${row.icon ?? ""}`;
    const cached = this.#state.details[key];
    const base = { tab, row, staleDetail: cached?.detail ?? null };
    if (cached?.fingerprint === fingerprint) {
      return { html, parcel: { ...base, detail: cached.detail } };
    }
    let fresh;
    try {
      fresh = await this.#requireSignedIn(this.#postback(INBOX_URL, html, rowTarget(row.index)));
    } catch (error) {
      if (!(error instanceof TransientError) || error instanceof UnexpectedResponseError) {
        throw error;
      }
      this.context.logger.debug({ tab }, "A myDPD parcel detail was unavailable.");
      return { html, parcel: { ...base, detail: null } };
    }
    const detail = readDetail(new Page(fresh), this.#reportMissing);
    if (detail?.barcode !== row.barcode) {
      return { html: fresh, parcel: { ...base, detail: null } };
    }
    this.#state.details[key] = { fingerprint, detail };
    return { html: fresh, parcel: { ...base, detail } };
  }
};
var ERROR_TITLE = /<title>[^<]*runtime error/i;
function checkPage(response) {
  if (response.status !== 200) {
    throw new TransientError(`myDPD answered HTTP ${response.status}.`);
  }
  if (/\/error\.aspx|showerror/i.test(response.url) || ERROR_TITLE.test(response.body)) {
    throw new TransientError("myDPD showed its error page.");
  }
  if (!(response.headers.get("content-type") ?? "").includes("html")) {
    throw new UnexpectedResponseError("myDPD returned something other than a page.");
  }
  return response;
}
async function fetchDeAccount(context) {
  if (context.secret === null) {
    throw new SignInRejectedError("Enter the myDPD username and password for this source.");
  }
  return new AccountRun(context, context.secret).run();
}

// providers/dpd/email-rules.ts
var DPD_EMAIL_RULES = [
  {
    id: "parcel-dpd-de",
    name: "DPD Germany and Austria parcel notifications",
    kind: "parcel",
    senders: {
      domains: ["dpd.de", "dpd.at"]
    },
    carrier: "dpd",
    extractors: ["detect_tracking_numbers"],
    extract: {
      tracking_number: [
        {
          pattern: "(?:paketnummer|paketschein|sendungsnummer):?\\s*(?<tracking_number>\\d{14}[0-9A-Z]?)\\b"
        }
      ],
      tracking_url: [
        {
          pattern: '(?<tracking_url>https://(?:tracking|my)\\.dpd\\.(?:de|at)/[^\\s"<>]+)',
          in: ["text", "html"]
        }
      ],
      arrival: [
        {
          pattern: "(?<arrival>(?:zustellung|kommt|voraussichtlich|lieferung)[^\\n]{0,80})"
        }
      ]
    },
    status_keywords: [
      {
        status: "returning",
        patterns: ["retoure|zurück an den absender"]
      },
      {
        status: "problem",
        patterns: [
          "nicht zugestellt|zustellversuch|verzögert|adresse (?:ist )?(?:unvollständig|falsch)"
        ]
      },
      {
        status: "delivered",
        patterns: ["wurde zugestellt|erfolgreich zugestellt|paket zugestellt"]
      },
      {
        status: "at_pickup_point",
        patterns: ["im (?:dpd )?pickup paketshop|zur abholung bereit|abholbereit"]
      },
      {
        status: "out_for_delivery",
        patterns: ["kommt heute|zustellung (?:erfolgt )?heute|in zustellung"]
      },
      {
        status: "in_transit",
        patterns: ["unterwegs|kommt (?:morgen|bald)|paketinfo"]
      }
    ],
    require: ["tracking_number"],
    tests: [
      {
        fixture: "dpd-de-predict.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-dpd-de",
            carrier: "dpd",
            trackingNumbers: ["01505012345678"],
            status: "out_for_delivery",
            arrival: {
              from: "2026-11-18T13:15:00+01:00",
              to: "2026-11-18T14:15:00+01:00",
              allDay: false
            },
            trackingUrl: "https://tracking.dpd.de/status/de_DE/parcel/01505012345678"
          }
        ]
      },
      {
        fixture: "dpd-de-pickup.eml",
        expect: [
          {
            ruleId: "parcel-dpd-de",
            trackingNumbers: ["05309876543210T"],
            status: "at_pickup_point"
          }
        ]
      }
    ]
  }
];

// providers/dpd/tracking.ts
import { z as z3 } from "zod";
var TRACKING_HOST = "tracking.dpd.de";
var trackingApiUrl = (barcode) => new URL(`https://${TRACKING_HOST}/rest/plc/de_DE/${encodeURIComponent(barcode)}`);
var BARCODE = carrierPattern2("dpd");
var contentSchema = z3.object({ content: z3.array(z3.string()).optional() }).loose();
var statusInfoSchema = z3.object({
  status: z3.string(),
  statusHasBeenReached: z3.boolean().optional(),
  isCurrentStatus: z3.boolean().optional(),
  description: contentSchema.nullish()
}).loose();
var scanSchema = z3.object({
  date: z3.string(),
  scanData: z3.object({
    location: z3.string().nullish(),
    scanType: z3.object({ code: z3.string().nullish() }).loose().nullish()
  }).loose().nullish(),
  scanDescription: contentSchema.nullish()
}).loose();
var responseSchema = z3.object({
  parcellifecycleResponse: z3.object({
    parcelLifeCycleData: z3.object({
      statusInfo: z3.array(statusInfoSchema).nullish(),
      scanInfo: z3.object({ scan: z3.array(scanSchema).nullish() }).loose().nullish()
    }).loose().nullish()
  }).loose()
}).loose();
var firstLine = (value) => value?.content?.find((line) => line.trim() !== "")?.trim() ?? "";
function scanEvent(scan, report) {
  const at = localTimestamp(scan.date);
  if (at === null) {
    report("scan_date_shape", scan.date.replace(/\d/g, "0"));
    return null;
  }
  const code = scan.scanData?.scanType?.code ?? "";
  const text3 = firstLine(scan.scanDescription);
  const status = (code === "" ? null : mapDpd({ code })?.status) ?? textStatus(text3);
  if (status === null && code !== "") {
    report("scan_code", code);
  }
  return {
    at,
    status,
    rawStatus: text3 === "" ? code : text3,
    location: scan.scanData?.location?.trim() ?? null
  };
}
function lifeCycleSnapshot(barcode, data, report) {
  const steps = data.statusInfo ?? [];
  const current = steps.find((step) => step.isCurrentStatus === true) ?? steps.filter((step) => step.statusHasBeenReached === true).at(-1);
  let status = null;
  if (current !== void 0) {
    status = trackingStepStatus(current.status);
    if (status === null) {
      report("tracking_step", current.status);
    }
  }
  const history2 = (data.scanInfo?.scan ?? []).map((scan) => scanEvent(scan, report)).filter((event) => event !== null).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const latestText = history2.at(-1)?.rawStatus ?? null;
  if (history2.some((event) => event.status === "returning")) {
    status = "returning";
  }
  const delivered = status === "delivered";
  return snapshot2({
    carrier: "dpd",
    trackingNumber: barcode,
    status,
    rawStatus: current === void 0 ? latestText : current.status,
    delivered,
    deliveredAt: delivered ? history2.findLast((event) => event.status === "delivered")?.at ?? null : null,
    pickup: status === "at_pickup_point",
    url: publicUrl(barcode),
    history: history2,
    raw: { statusInfo: steps.map((step) => ({ ...step })) }
  });
}
function topKeys(body) {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return Array.isArray(body) ? "(an array)" : `(a ${typeof body})`;
  }
  const keys = Object.keys(body).slice(0, 8);
  return keys.length === 0 ? "(none)" : keys.join(", ");
}
var PUBLIC_TRACKING_OFF = "Public tracking off: nothing to look up.";
async function trackDe(context, barcodes) {
  if (!context.config.publicTracking) {
    return { snapshots: [], complete: false, idle: PUBLIC_TRACKING_OFF };
  }
  const report = (kind, key) => {
    context.reportUnknown(kind, key);
  };
  return await trackEach2(barcodes, BARCODE, async (barcode) => {
    const response = await context.http.request(trackingApiUrl(barcode), {
      headers: { accept: "application/json", "accept-language": "de-DE,de;q=0.9" }
    }).catch((error) => {
      if (error instanceof ConnectionResetError2) {
        throw new TransientError(
          "DPD's public tracking is blocked by DPD's bot protection (the connection was reset). Switch public tracking off for this source, or follow the parcels with a myDPD account."
        );
      }
      throw error;
    });
    if (response.status === 404) {
      return null;
    }
    const type = (response.headers.get("content-type") ?? "none").split(";")[0]?.trim();
    if (response.status !== 200) {
      throw new TransientError(
        `DPD tracking answered HTTP ${String(response.status)} (${type ?? "none"}), expected 200 or 404.`
      );
    }
    let body;
    try {
      body = response.json();
    } catch {
      throw new UnexpectedResponseError(
        `DPD tracking answered HTTP 200 with ${type ?? "none"} that is not JSON (${String(response.body.length)} bytes${/<html/i.test(response.body) ? ", an HTML page" : ""}).`
      );
    }
    const parsed = responseSchema.safeParse(body);
    if (!parsed.success) {
      const where = parsed.error.issues.slice(0, 3).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.code}`).join("; ");
      throw new UnexpectedResponseError(
        `DPD tracking returned JSON of an unexpected shape (${where}); top-level keys: ${topKeys(body)}.`
      );
    }
    const data = parsed.data.parcellifecycleResponse.parcelLifeCycleData;
    if (data === null || data === void 0) {
      return null;
    }
    return lifeCycleSnapshot(barcode, data, report);
  });
}

// providers/dpd/check-digits.ts
var FORMATS = [
  // DPD (28)
  {
    pattern: /^(?<SerialNumber>(?<DestinationZip>([0-9]){7})([0-9]){14}(?<ServiceType>([0-9]){3})(?<CountryCode>([0-9]){3}))(?<CheckDigit>[0-9A-Z])$/u,
    checksum: { name: "mod_37_36", modulo: 36, alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ" }
  },
  // DPD (14)
  {
    pattern: /^(?<SerialNumber>([0-9]){14})(?<CheckDigit>[0-9A-Z])$/u,
    checksum: { name: "mod_37_36", modulo: 36, alphabet: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ" }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/dpd/index.ts
var configSchema = z4.object({
  /**
   * Look tracked codes up on the public tracking endpoint. Off by default: since late 2026 DPD's
   * bot protection resets every connection to its lookup endpoint from a non-browser client (a
   * plain TLS client is reset before the request; a browser-fingerprinted client gets the HTML
   * page but its lookup request is still reset). Its robots.txt also asks crawlers to stay away.
   * Switch it on only if the endpoint answers again; the myDPD account works regardless.
   */
  publicTracking: z4.boolean().default(false).meta({ title: "Public tracking" })
});
var secretSchema = z4.object({
  username: z4.string().min(1).meta({ title: "Username" }),
  password: z4.string().min(1).meta({ title: "Password" })
}).nullable();
var ACCOUNT_LIMIT = { intervalMs: 4e3, burst: 2 };
var dpd = defineCarrier2({
  id: "dpd",
  checkTrackingNumber,
  emailRules: DPD_EMAIL_RULES,
  configSchema,
  secretSchema,
  signIn: [
    { type: "credentials", kinds: ["account"] },
    // Public tracking needs no sign-in.
    { type: "none", kinds: ["tracking"] }
  ],
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 3e3, burst: 2 },
      "www.dpd.com": ACCOUNT_LIMIT,
      "portal.dpd.de": ACCOUNT_LIMIT,
      "my.dpd.de": ACCOUNT_LIMIT,
      "*": ACCOUNT_LIMIT
    },
    userAgent: {
      value: carrierKey2("dpd", "browser_user_agent"),
      reason: "The myDPD sign-in and account pages are served to browsers; other clients get a page without the parcel list."
    }
  },
  fetchAccount: fetchDeAccount,
  track: trackDe
});

// dpd.entry.ts
var values = Object.values(dpd_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/dpd/index.ts must export one provider");
}
var dpd_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  dpd_entry_default as default
};
