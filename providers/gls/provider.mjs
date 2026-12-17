// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/gls/index.ts
var gls_exports = {};
__export(gls_exports, {
  gls: () => gls
});
import { z as z3 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";
var GENERIC_POSTCODE = /^[A-Z0-9 -]{3,10}$/i;
var CLEANERS = {
  upper: (value) => value.trim().toUpperCase(),
  compact: (value) => value.replace(/\s+/g, "").toUpperCase(),
  spaced: (value) => value.trim().toUpperCase().replace(/\s+/g, " ")
};
function postcodeSchema(options = {}) {
  const pattern = options.pattern ?? GENERIC_POSTCODE;
  const clean = options.clean ?? "trim";
  if (clean === "none") return z.string().regex(pattern);
  if (clean === "trim") return z.string().trim().regex(pattern);
  return z.string().transform(CLEANERS[clean]).pipe(z.string().regex(pattern));
}

// open-parcels-api:api
var CaptchaError2 = server.CaptchaError;
var InvalidConfigError = server.InvalidConfigError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var epoch = server.epoch;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var joinParts2 = server.joinParts;
var newestFirst2 = server.newestFirst;
var num = server.num;
var parseJsonBody2 = server.parseJsonBody;
var readJson2 = server.readJson;
var recipientPostcode2 = server.recipientPostcode;
var requiredList2 = server.requiredList;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unescapeHtml2 = server.unescapeHtml;
var unknownReporter2 = server.unknownReporter;
var zonedIso2 = server.zonedIso;

// providers/gls/de.ts
import { randomUUID } from "node:crypto";
import { z as z2 } from "zod";

// providers/gls/shared.ts
var CARRIER_ID = "gls";
var NL_HOST = "apm.gls.nl";
var HISTORY_LIMIT = 20;
var group = (locale, timeZone, host = "gls-group.com", preferredType = "") => ({ host, locale, preferredType, timeZone });
var GROUP_COUNTRIES = {
  AT: group("AT/en", "Europe/Vienna"),
  BE: group("BE/en", "Europe/Brussels"),
  CH: group("GROUP/en", "Europe/Zurich", "gls-group.eu"),
  CZ: group("CZ/en", "Europe/Prague"),
  DK: group("DK/en", "Europe/Copenhagen"),
  FI: group("FI/en", "Europe/Helsinki"),
  FR: group("FR/en", "Europe/Paris"),
  HR: group("HR/en", "Europe/Zagreb"),
  HU: group("HU/en", "Europe/Budapest"),
  IE: group("IE/en", "Europe/Dublin"),
  IT: group("IT/en", "Europe/Rome", "gls-group.com", "NAT"),
  LI: group("LI/en", "Europe/Vaduz"),
  LU: group("LU/en", "Europe/Luxembourg"),
  RO: group("RO/en", "Europe/Bucharest"),
  RS: group("RS/en", "Europe/Belgrade", "gls-group.eu"),
  SI: group("SI/en", "Europe/Ljubljana"),
  SK: group("SK/sk", "Europe/Bratislava")
};
var NATIONAL_COUNTRIES = ["NL", "DE", "ES", "PT", "PL", "US", "CA"];
var COUNTRIES = [...NATIONAL_COUNTRIES, ...Object.keys(GROUP_COUNTRIES)];
var text3 = (value) => text(value, { numbers: false });
var isoTime3 = (value, zone) => isoTime2(value, { naive: { zone } });
function localTime(date, time, timeZone) {
  const day = typeof date === "string" ? /^(\d{2}|\d{4})-(\d{2})-(\d{2})$/.exec(date.trim()) : null;
  const clock = typeof time === "string" ? /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time.trim()) : null;
  if (day === null || clock === null) {
    return null;
  }
  return zonedIso2(
    {
      year: Number(day[1]) + (day[1]?.length === 2 ? 2e3 : 0),
      month: Number(day[2]),
      day: Number(day[3]),
      hour: Number(clock[1]),
      minute: Number(clock[2]),
      second: Number(clock[3] ?? "0")
    },
    timeZone
  );
}
function mapGls(code, description = null) {
  if (code === null && description === null) {
    return null;
  }
  return rulesStatus2(CARRIER_ID, {
    ...code === null ? {} : { code },
    ...description === null ? {} : { text: description }
  });
}
function publicUrl(barcode) {
  return rulesTrackingUrl2(CARRIER_ID, barcode);
}
function latestHistory(events) {
  return newestFirst2(events).slice(0, HISTORY_LIMIT);
}
function compactPostcode(postcode) {
  return postcode.replace(/\s+/g, "");
}

// providers/gls/de.ts
var DE_IDENTITY_HOST = "api-backend.glsnxt.com";
var DE_PARCEL_HOST = "gls-pakete-de-backend-app.ooh.glsnxt.com";
var IDENTITY = `https://${DE_IDENTITY_HOST}/ecosystem/user-service/v1/users`;
var TRACKINGS = `https://${DE_PARCEL_HOST}/api/v1/trackings`;
var REFRESH_MARGIN_MS = 6 * 36e5;
var FALLBACK_LIFETIME_MS = 60 * 36e5;
var MAX_REMEMBERED = 200;
var stateSchema = z2.object({
  instanceId: z2.string().min(1),
  token: z2.string().min(1).nullable(),
  expiresAt: z2.number().nullable(),
  parcels: z2.record(z2.string(), z2.string())
});
function stopOnCaptcha(response) {
  if (/recaptcha/i.test(response.body) || response.headers.has("x-recaptcha-token")) {
    throw new CaptchaError2("GLS Germany asked for a captcha; the guest route may be closing.");
  }
}
function expiry(payload, now) {
  const read = (value) => {
    const iso = isoTime2(value, { naive: "utc", epoch: "s" });
    return iso === null ? null : Date.parse(iso);
  };
  return read(payload["expiresAt"]) ?? now + FALLBACK_LIFETIME_MS;
}
var GlsGermany = class {
  constructor(http, logger, now, stored) {
    this.http = http;
    this.logger = logger;
    this.now = now;
    const parsed = stateSchema.safeParse(asObject2(stored)["de"]);
    this.#state = parsed.success ? parsed.data : null;
  }
  http;
  logger;
  now;
  #state;
  #changed = false;
  get state() {
    return this.#state;
  }
  async save(session) {
    if (this.#changed && this.#state !== null) {
      await session.save({ de: this.#state });
    }
  }
  async #identity(path, instanceId) {
    const response = await this.http.request(new URL(`${IDENTITY}/${path}`), {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ appInstanceId: instanceId })
    });
    stopOnCaptcha(response);
    if (path === "validate" && response.status === 404) {
      return null;
    }
    if (response.status !== (path === "register" ? 201 : 200)) {
      throw new TransientError(`GLS Germany ${path} answered HTTP ${response.status}.`);
    }
    const payload = parseJsonBody2(response.body);
    if (!isObject2(payload) || text3(payload["accessToken"]) === null) {
      throw new UnexpectedResponseError(`GLS Germany ${path} answered without a token.`);
    }
    return payload;
  }
  #store(instanceId, payload, parcels) {
    this.#state = {
      instanceId,
      token: text3(payload["accessToken"]),
      expiresAt: expiry(payload, this.now()),
      parcels
    };
    this.#changed = true;
  }
  async #register() {
    const instanceId = randomUUID();
    const payload = await this.#identity("register", instanceId);
    if (payload === null) {
      throw new UnexpectedResponseError("GLS Germany register answered 404.");
    }
    if (this.#state !== null) {
      this.logger.warn({}, "GLS Germany forgot this app instance; registered a new one.");
    }
    this.#store(instanceId, payload, {});
  }
  async #refresh() {
    if (this.#state === null) {
      await this.#register();
      return;
    }
    const payload = await this.#identity("validate", this.#state.instanceId);
    if (payload === null) {
      await this.#register();
      return;
    }
    this.#store(this.#state.instanceId, payload, this.#state.parcels);
  }
  async #token() {
    const state = this.#state;
    if (state?.token === null || state?.token === void 0 || state.expiresAt === null || this.now() >= state.expiresAt - REFRESH_MARGIN_MS) {
      await this.#refresh();
    }
    const token = this.#state?.token;
    if (token === null || token === void 0) {
      throw new UnexpectedResponseError("GLS Germany gave no token.");
    }
    return token;
  }
  async #call(url, body) {
    const send = async (token) => {
      const response = await this.http.request(url, {
        method: body === void 0 ? "GET" : "POST",
        headers: {
          accept: "application/json",
          "accept-language": "de-DE",
          authorization: `Bearer ${token}`,
          ...body === void 0 ? {} : { "content-type": "application/json" }
        },
        ...body === void 0 ? {} : { body: JSON.stringify(body) }
      });
      stopOnCaptcha(response);
      return response;
    };
    const first = await send(await this.#token());
    if (first.status !== 401) {
      return first;
    }
    await this.#refresh();
    return send(await this.#token());
  }
  #remember(reference, parcelNumber) {
    if (this.#state === null) {
      return;
    }
    const entries = Object.entries(this.#state.parcels).filter(([key]) => key !== reference);
    entries.push([reference, parcelNumber]);
    const parcels = Object.fromEntries(entries.slice(-MAX_REMEMBERED));
    this.#state = { ...this.#state, parcels };
    this.#changed = true;
  }
  /**
   * One parcel: added (with the postcode) the first time, which answers its details; read by
   * GLS's parcel number afterwards, because adding it again only answers 409.
   */
  async parcel(reference, postcode) {
    const known = this.#state?.parcels[reference];
    if (known !== void 0) {
      const instance = this.#state?.instanceId;
      const response = await this.#call(new URL(`${TRACKINGS}/${encodeURIComponent(known)}`));
      if (this.#state?.instanceId === instance) {
        return this.#read(reference, response);
      }
    }
    const added = await this.#call(new URL(TRACKINGS), {
      trackingReference: reference,
      postcode: compactPostcode(postcode)
    });
    return this.#read(reference, added);
  }
  #read(reference, response) {
    if (response.status === 404) {
      return null;
    }
    if (response.status !== 200) {
      throw new TransientError(`GLS Germany answered HTTP ${response.status}.`);
    }
    const payload = parseJsonBody2(response.body);
    if (!isObject2(payload)) {
      throw new UnexpectedResponseError("GLS Germany answered without a parcel.");
    }
    const number = text3(payload["parcelNumber"]);
    if (number !== null) {
      this.#remember(reference, number);
    }
    return payload;
  }
};
var deTime = (value) => isoTime2(value, { naive: "utc" });
function deSnapshot(raw, reference, report) {
  const rows2 = asArray2(raw["deliveryEvents"]).filter(isObject2);
  const rawStatus = text3(raw["latestStatusText"]) ?? text3(rows2[0]?.["description"]);
  const deliveredAt = deTime(raw["deliveredAt"]);
  const textStatus = mapGls(null, rawStatus)?.status ?? null;
  if (rawStatus !== null && textStatus === null && deliveredAt === null) {
    report(rawStatus);
  }
  const status = deliveredAt === null ? raw["hasDeliveryAttemptFailed"] === true ? "problem" : textStatus : "delivered";
  const shop = raw["shopInformation"];
  const pickup = isObject2(shop) || text3(shop) !== null;
  const number = text3(raw["parcelNumber"]) ?? reference;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: reference,
    externalRef: echoRef2(text3(raw["trackingReference"]), reference),
    status,
    rawStatus,
    delivered: deliveredAt !== null,
    deliveredAt,
    pickup,
    pickupPoint: isObject2(shop) ? text3(shop["name"]) : text3(shop),
    url: publicUrl(number),
    sender: text3(asObject2(raw["senderInformation"])["name"]),
    receiver: text3(raw["recipientName"]) ?? text3(asObject2(raw["consigneeInformation"])["name"]),
    // Event texts follow the language asked for; they are never read for a status.
    history: latestHistory(
      rows2.flatMap((row) => {
        const at = deTime(row["occurrenceDateTime"]);
        const description = text3(row["description"]);
        return at === null || description === null ? [] : [{ at, rawStatus: description, status: null, location: null }];
      })
    ),
    raw
  });
}

// providers/gls/es.ts
import { createHmac } from "node:crypto";
var ES_HOST = "api.consignee.gls-spain.es";
var FIND_PATH = "/expeditions/find";
function requestStamp(now) {
  return now.toISOString();
}
function signRequest(key, method, path, stamp) {
  return createHmac("sha256", key).update(`${method}
${path}
${stamp}`).digest("hex");
}
async function lookUpEs(http, logger, now, barcode, postcode) {
  const stamp = requestStamp(now);
  const response = await http.request(new URL(`https://${ES_HOST}/api/v5${FIND_PATH}`), {
    method: "POST",
    headers: {
      accept: "application/json",
      "accept-language": "en_US",
      "content-type": "application/json; charset=utf-8",
      "mygls-agent": carrierKey2("gls", "es_agent"),
      "x-timestamp": stamp,
      "x-signature": signRequest(carrierKey2("gls", "es_signing_key"), "POST", FIND_PATH, stamp)
    },
    body: JSON.stringify({
      find: {
        reference: barcode,
        destination: { address: { postalCode: compactPostcode(postcode) } }
      }
    })
  });
  const payload = parseJsonBody2(response.body);
  if (!isObject2(payload)) {
    throw new UnexpectedResponseError(`GLS Spain answered HTTP ${response.status} without JSON.`);
  }
  const error = asObject2(payload["error"]);
  if (response.status === 404 && error["details"] === "notFound") {
    return null;
  }
  if (response.status === 401 || response.status === 403) {
    logger.warn(
      { status: response.status, error: text3(error["name"]) },
      response.status === 401 ? "GLS Spain rejected the request stamp; check this machine's clock." : "GLS Spain rejected its own website's request signature."
    );
    throw new TransientError(`GLS Spain refused the signed request (HTTP ${response.status}).`);
  }
  if (response.status !== 200) {
    throw new TransientError(`GLS Spain answered HTTP ${response.status}.`);
  }
  const found = payload["found"];
  if (!isObject2(found)) {
    throw new UnexpectedResponseError("GLS Spain answered 200 without a shipment.");
  }
  return found;
}
function mapEs(code, sentence) {
  if (code === "incidence") {
    const read = mapGls(null, sentence?.replace(/\s+/g, " ").trim() ?? null);
    return read?.status === "in_transit" ? read : mapGls(code);
  }
  return mapGls(code);
}
function rows(found) {
  const seen = /* @__PURE__ */ new Set();
  return asArray2(found["tracking"]).filter(isObject2).filter((row) => {
    const identity = JSON.stringify([row["code"], row["description"], row["at"]]);
    if (seen.has(identity)) {
      return false;
    }
    seen.add(identity);
    return true;
  });
}
function history(scans2, zone) {
  return latestHistory(
    scans2.flatMap((row) => {
      const at = isoTime3(row["at"], zone);
      const code = text3(row["code"]);
      const description = text3(row["description"]);
      const rawStatus = description ?? code;
      return at === null || rawStatus === null ? [] : [{ at, rawStatus, status: mapEs(code, description)?.status ?? null, location: null }];
    })
  );
}
var PICKUP_SCANS = /* @__PURE__ */ new Set(["deliveredOnParcel", "receivedOnParcel"]);
function pickupPoint(found, scans2) {
  const shop = found["parcelShop"];
  if (!isObject2(shop) || !scans2.some((row) => PICKUP_SCANS.has(text3(row["code"]) ?? ""))) {
    return null;
  }
  return text3(shop["name"]);
}
function esUrl(country, barcode, postcode) {
  return rulesTrackingUrl2(CARRIER_ID, barcode, country === "PT" ? "pt" : "es", {
    postcode: compactPostcode(postcode)
  });
}
function esSnapshot(found, ids, report) {
  const state = asObject2(found["state"]);
  const code = text3(state["code"]);
  const scans2 = rows(found);
  const events = history(scans2, ids.country === "PT" ? "Europe/Lisbon" : "Europe/Madrid");
  const mapped = mapEs(code, text3(state["description"]));
  if (code !== null && mapped === null && code !== "stored") {
    report(code);
  }
  const status = mapped?.status ?? events.find((event) => event.status !== null)?.status ?? null;
  const delivered = status === "delivered";
  const deliveredScan = events.find((event) => event.status === "delivered");
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: ids.barcode,
    status,
    rawStatus: code,
    delivered,
    deliveredAt: delivered ? deliveredScan?.at ?? events[0]?.at ?? null : null,
    pickup: status === "at_pickup_point",
    pickupPoint: pickupPoint(found, scans2),
    url: esUrl(ids.country, ids.barcode, ids.postcode),
    sender: text3(asObject2(found["sender"])["name"]),
    weightKg: num(asObject2(found["attributes"])["weight"], { decimalComma: true }),
    history: events,
    raw: found
  });
}

// providers/gls/group.ts
var caller = () => carrierKey2("gls", "group_caller");
async function getJson(http, url) {
  const response = await http.request(url, { headers: { accept: "application/json" } });
  const payload = parseJsonBody2(response.body);
  if (!isObject2(payload)) {
    throw new UnexpectedResponseError(
      `GLS group tracking answered HTTP ${response.status} without a JSON object.`
    );
  }
  return { status: response.status, body: payload };
}
var NOT_FOUND_ERRORS = /* @__PURE__ */ new Set(["E206", "E800"]);
function notFoundOrFail(status, lastError) {
  if (status < 500 && NOT_FOUND_ERRORS.has(lastError)) {
    return null;
  }
  throw new TransientError(`GLS group tracking answered HTTP ${status} with ${lastError}.`);
}
function base(country, path) {
  return new URL(`https://${country.host}/app/service/open/rest/${country.locale}/${path}`);
}
async function overview(http, millis, country, barcode) {
  const types = [country.preferredType, country.preferredType === "NAT" ? "" : "NAT"];
  for (const [attempt, type] of types.entries()) {
    const url = base(country, "rstt029");
    url.search = new URLSearchParams({
      match: barcode,
      type,
      caller: caller(),
      millis: String(millis)
    }).toString();
    const { status, body } = await getJson(http, url);
    const lastError = text3(body["lastError"]);
    const retry = status >= 500 || status === 404 && lastError === "E206";
    if (retry && attempt < types.length - 1) {
      continue;
    }
    if (status >= 500) {
      throw new TransientError(`GLS group tracking answered HTTP ${status}.`);
    }
    if (lastError !== null) {
      return notFoundOrFail(status, lastError);
    }
    const first = asArray2(body["tuStatus"])[0];
    return isObject2(first) ? first : null;
  }
  return null;
}
async function lookUpGroup(http, millis, country, barcode, postcode) {
  const url = base(country, `rstt028/${encodeURIComponent(barcode)}`);
  url.search = new URLSearchParams({
    caller: caller(),
    millis: String(millis),
    tuOwnerCode: "",
    postalCode: compactPostcode(postcode)
  }).toString();
  const { status, body } = await getJson(http, url);
  const lastError = text3(body["lastError"]);
  if (lastError === "E609" || lastError === "E800") {
    return overview(http, millis, country, barcode);
  }
  if (lastError !== null) {
    return notFoundOrFail(status, lastError);
  }
  if (status !== 200) {
    throw new TransientError(`GLS group tracking answered HTTP ${status}.`);
  }
  return body;
}
function unescape(value) {
  return value === null ? null : unescapeHtml2(value);
}
function history2(raw, timeZone) {
  const events = [];
  for (const entry of asArray2(raw["history"])) {
    const event = asObject2(entry);
    const at = localTime(event["date"], event["time"], timeZone);
    const rawStatus = unescape(text3(event["evtDscr"])) ?? text3(event["evtNo"]);
    if (at === null || rawStatus === null) {
      continue;
    }
    const code = text3(event["evtNo"]);
    const location = text3(asObject2(event["address"])["city"]);
    events.push({ at, rawStatus, status: mapGls(code)?.status ?? null, location });
  }
  return latestHistory(events);
}
function weightKg2(raw) {
  for (const entry of asArray2(raw["infos"])) {
    const info = asObject2(entry);
    const value = text3(info["value"]);
    const match = info["type"] === "WEIGHT" && value !== null ? /^(\d+(?:[.,]\d+)?)\s*kg$/i.exec(value) : null;
    if (match?.[1] !== void 0) {
      return Number(match[1].replace(",", "."));
    }
  }
  return null;
}
function groupSnapshot(raw, barcode, country, report) {
  const progress = asObject2(raw["progressBar"]);
  const code = text3(progress["statusInfo"]);
  const mapped = mapGls(code);
  if (code !== null && mapped === null) {
    report(code);
  }
  const returning = progress["retourFlag"] === true;
  const status = returning ? "returning" : mapped?.status ?? null;
  const events = history2(raw, country.timeZone);
  const newest = asObject2(asArray2(raw["history"])[0]);
  const delivered = mapped?.status === "delivered" && !returning;
  return snapshot2({
    carrier: CARRIER_ID,
    // The service's own numbers are not always the code on the label; keep the one asked for.
    trackingNumber: barcode,
    status,
    rawStatus: unescape(text3(newest["evtDscr"]) ?? text3(progress["statusText"])) ?? code,
    delivered,
    deliveredAt: delivered ? localTime(newest["date"], newest["time"], country.timeZone) : null,
    pickup: mapped?.pickup === true,
    url: publicUrl(barcode),
    weightKg: weightKg2(raw),
    history: events,
    raw
  });
}

// providers/gls/na.ts
var US_HOST = "connect.gls-us.com";
var CA_HOST = "web.gls-canada.com";
function naTime(value) {
  const raw = text3(value);
  if (raw === null || /^(0001|1900)-/.test(raw)) {
    return null;
  }
  return isoTime2(raw.replace(" ", "T"), { naive: "utc" });
}
function mapText(value) {
  if (value === null) {
    return null;
  }
  const collapsed = value.replace(/\s+/g, " ").trim();
  return mapGls(null, collapsed) ?? mapGls(null, collapsed.split(" - ")[0] ?? null);
}
async function getJson2(http, url, init) {
  const response = await http.request(url, init);
  if (response.status !== 200) {
    return { status: response.status, body: null };
  }
  const body = parseJsonBody2(response.body);
  if (!isObject2(body)) {
    throw new UnexpectedResponseError(`GLS answered ${url.hostname} without a JSON object.`);
  }
  return { status: 200, body };
}
var sameNumber = (shipment, barcode) => text3(shipment["trackingNumber"])?.toUpperCase() === barcode.toUpperCase();
function newestUsShipment(raw, barcode) {
  const matching = asArray2(raw["shipments"]).filter(isObject2).filter((shipment) => sameNumber(shipment, barcode));
  const recency = (shipment) => {
    const events = asArray2(shipment["transitDetails"]).filter(isObject2).map((detail) => epoch(naTime(detail["eventDateTime"])));
    const latest = Math.max(0, ...events);
    return latest > 0 ? latest : epoch(naTime(shipment["deliveryDate"]) ?? naTime(shipment["shipDate"]));
  };
  let best = null;
  for (const shipment of matching) {
    if (best === null || recency(shipment) >= recency(best)) {
      best = shipment;
    }
  }
  return best;
}
async function lookUpUs(http, barcode) {
  const url = new URL(
    `https://${US_HOST}/api/public/tracking/TrackShipmentSummariesByTrackingNumbers`
  );
  const response = await http.request(url, {
    method: "POST",
    headers: {
      accept: "application/json",
      "accept-language": "en-US",
      "content-type": "application/json"
    },
    body: JSON.stringify({ trackingNumbers: barcode, isFreight: false })
  });
  if (response.status === 204) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`GLS US answered HTTP ${response.status}.`);
  }
  const body = parseJsonBody2(response.body);
  if (!isObject2(body)) {
    throw new UnexpectedResponseError("GLS US answered without a JSON object.");
  }
  requiredList2(body, "shipments", "GLS US");
  return newestUsShipment(body, barcode);
}
function deriveUs(shipment, events) {
  if (naTime(shipment["deliveryDate"]) !== null) {
    return "delivered";
  }
  if (events.length > 0) {
    return "in_transit";
  }
  return naTime(shipment["shipDate"]) === null ? null : "registered";
}
function usSnapshot(shipment, barcode, report) {
  const events = latestHistory(
    asArray2(shipment["transitDetails"]).filter(isObject2).flatMap((detail) => {
      const at = naTime(detail["eventDateTime"]);
      const rawStatus2 = text3(detail["eventDetails"]);
      return at === null || rawStatus2 === null ? [] : [{ at, rawStatus: rawStatus2, status: mapText(rawStatus2)?.status ?? null, location: null }];
    })
  );
  const rawStatus = text3(shipment["status"]);
  const mapped = mapText(rawStatus);
  if (rawStatus !== null && mapped === null) {
    report(rawStatus);
  }
  const status = mapped?.status ?? deriveUs(shipment, events);
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(text3(shipment["trackingNumber"]), barcode),
    status,
    rawStatus,
    delivered,
    deliveredAt: delivered ? naTime(shipment["deliveryDate"]) ?? events[0]?.at ?? null : null,
    url: publicUrl(barcode),
    history: events,
    raw: shipment
  });
}
function caShipment(body, barcode) {
  const shipment = asArray2(body?.["shipments"]).filter(isObject2).find((entry) => sameNumber(entry, barcode));
  if (shipment === void 0) {
    return null;
  }
  const name = text3(asObject2(shipment["currentStatus"])["name"]);
  return name?.toUpperCase() === "NORECORD" ? null : shipment;
}
async function lookUpCa(http, barcode, postcode) {
  const headers = { accept: "application/json", "accept-language": "en-CA" };
  const code = encodeURIComponent(barcode);
  const zip = encodeURIComponent(compactPostcode(postcode).toUpperCase());
  const detailed = await getJson2(http, new URL(`https://${CA_HOST}/api/tracking/${zip}/${code}`), {
    headers
  });
  if (detailed.status === 200) {
    return caShipment(detailed.body, barcode);
  }
  if (detailed.status !== 404) {
    throw new TransientError(`GLS Canada answered HTTP ${detailed.status}.`);
  }
  const basic = await getJson2(http, new URL(`https://${CA_HOST}/api/tracking/${code}`), {
    headers
  });
  if (basic.status !== 200) {
    throw new TransientError(`GLS Canada answered HTTP ${basic.status}.`);
  }
  return caShipment(basic.body, barcode);
}
function party(value) {
  if (typeof value === "string") {
    return text3(value);
  }
  const entry = asObject2(value);
  return text3(entry["name"]) ?? joinParts2(text3(entry["city"]), text3(entry["provinceCode"]), text3(entry["countryCode"]));
}
function caSnapshot(shipment, barcode, report) {
  const events = latestHistory(
    asArray2(shipment["parcels"]).filter(isObject2).flatMap((parcel) => asArray2(parcel["activities"]).filter(isObject2)).flatMap((activity) => {
      const at = naTime(activity["activityDate"]);
      const rawStatus2 = text3(activity["status"]);
      return at === null || rawStatus2 === null ? [] : [{ at, rawStatus: rawStatus2, status: mapText(rawStatus2)?.status ?? null, location: null }];
    })
  );
  const current = asObject2(shipment["currentStatus"]);
  const rawStatus = text3(current["name"]);
  const mapped = mapText(rawStatus);
  if (rawStatus !== null && mapped === null) {
    report(rawStatus);
  }
  const status = mapped?.status ?? null;
  const delivered = status === "delivered";
  const number = text3(shipment["trackingNumber"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(number, barcode),
    status,
    rawStatus,
    delivered,
    deliveredAt: delivered ? naTime(current["date"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID, number, "en-CA"),
    sender: party(shipment["sender"]),
    receiver: party(shipment["consignee"]),
    weightKg: num(shipment["totalWeight"]),
    history: events,
    raw: shipment
  });
}

// providers/gls/nl.ts
var NL_ZONE = "Europe/Amsterdam";
async function lookUpNl(http, barcode, postcode) {
  const url = new URL(
    `https://${NL_HOST}/api/tracktrace/v1/${encodeURIComponent(barcode)}/postalcode/${encodeURIComponent(compactPostcode(postcode))}/details/nl-NL`
  );
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status === 204 || response.status === 404) {
    return null;
  }
  expectStatus2(response, "GLS Netherlands", 200);
  if (response.body.trim() === "") {
    return null;
  }
  const payload = readJson2(response, "GLS Netherlands");
  if (!isObject2(payload)) {
    throw new UnexpectedResponseError("GLS Netherlands answered with something not a parcel.");
  }
  return payload;
}
function stateCode(value) {
  return typeof value === "number" && Number.isInteger(value) ? `state:${value}` : null;
}
function scans(raw) {
  const events = [];
  for (const entry of asArray2(raw["scans"])) {
    const scan = asObject2(entry);
    const at = isoTime3(scan["dateTime"], NL_ZONE);
    const code = stateCode(scan["state"]);
    const rawStatus = text3(scan["eventReasonDescr"]) ?? code;
    if (at === null || rawStatus === null) {
      continue;
    }
    events.push({ at, rawStatus, status: mapGls(code)?.status ?? null, location: null });
  }
  return latestHistory(events);
}
function pickupPoint2(raw) {
  const shop = asObject2(raw["deliveryScanInfo"])["parcelShop"];
  return isObject2(shop) ? text3(shop["name"]) : text3(shop);
}
function weight(raw) {
  const value = raw["weighedWeight"] ?? raw["suppliedWeight"];
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}
function nlSnapshot(raw, barcode, postcode, report) {
  const code = stateCode(raw["state"]);
  const mapped = mapGls(code);
  if (code !== null && mapped === null) {
    report(code);
  }
  const scanInfo = asObject2(raw["deliveryScanInfo"]);
  const status = mapped?.status ?? null;
  const delivered = scanInfo["isDelivered"] === true || status === "delivered";
  const eta = asObject2(raw["deliveryStatus"]);
  const address = asObject2(raw["addressInfo"]);
  const pickup = raw["isPickup"] === true || asObject2(raw["deliveryListInfo"])["isParcelShop"] === true;
  const parcelNo = text3(raw["parcelNo"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(parcelNo, barcode),
    status: delivered ? "delivered" : status,
    rawStatus: text3(asObject2(asArray2(raw["parcels"])[0])["lastStatus"]) ?? code,
    delivered,
    deliveredAt: delivered ? isoTime3(scanInfo["dateTime"], NL_ZONE) : null,
    expectedFrom: delivered ? null : isoTime3(eta["etaTimestampMin"], NL_ZONE),
    expectedTo: delivered ? null : isoTime3(eta["etaTimestampMax"], NL_ZONE),
    pickup,
    pickupPoint: pickup ? pickupPoint2(raw) : null,
    url: rulesTrackingUrl2(CARRIER_ID, parcelNo, "nl", { postcode: compactPostcode(postcode) }),
    sender: text3(asObject2(address["from"])["name"]),
    receiver: text3(asObject2(address["to"])["name"]),
    weightKg: weight(raw),
    history: scans(raw),
    raw
  });
}

// providers/gls/pl.ts
var PL_HOST = "mygls.gls-poland.com.pl";
var UNKNOWN_PARCEL = "mygls-tracking-400(111)";
var PL_ZONE = "Europe/Warsaw";
async function lookUpPl(http, barcode) {
  const url = new URL(
    `https://${PL_HOST}/api/v1/mygls-tracking/public/tracking/shipment/track/${encodeURIComponent(barcode)}`
  );
  const response = await http.request(url, { headers: { accept: "application/json" } });
  const body = parseJsonBody2(response.body);
  if (!isObject2(body)) {
    throw new UnexpectedResponseError(`GLS Poland answered HTTP ${response.status} without JSON.`);
  }
  if (response.status === 400 && body["code"] === UNKNOWN_PARCEL) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`GLS Poland answered HTTP ${response.status}.`);
  }
  return body;
}
function eventStatus(name) {
  return name === null ? null : mapGls(null, name.normalize("NFC"));
}
function plSnapshot(raw, barcode, report) {
  const rows2 = asArray2(raw["eventReasons"]).filter(isObject2);
  const events = latestHistory(
    rows2.flatMap((row) => {
      const at = isoTime3(row["packageStatusDate"], PL_ZONE);
      const name = text3(row["packageStatusName"]);
      const rawStatus = text3(row["packageStatusDescription"]) ?? name;
      return at === null || rawStatus === null ? [] : [{ at, rawStatus, status: eventStatus(name)?.status ?? null, location: null }];
    })
  );
  const ident = text3(raw["progressBarIdent"])?.toUpperCase() ?? null;
  const mapped = mapGls(ident);
  if (ident !== null && mapped === null) {
    report(ident);
  }
  const status = mapped?.status ?? events.find((event) => event.status !== null)?.status ?? null;
  const delivered = status === "delivered";
  const number = text3(raw["parcelNumber"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(number, barcode),
    status,
    rawStatus: events[0]?.rawStatus ?? text3(raw["progressBar"]) ?? ident,
    delivered,
    deliveredAt: delivered ? isoTime3(raw["stateDate"], PL_ZONE) ?? events[0]?.at ?? null : null,
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl2(CARRIER_ID, number, "en-PL"),
    history: events,
    raw
  });
}

// providers/gls/check-digits.ts
var FORMATS = [
  // GLS (12)
  {
    pattern: /^(?<SerialNumber>([0-9]){11})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 3,
      reverse: false
    },
    prepend: { when: /^[0-9]/u, digits: "1" }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/gls/index.ts
var BARCODE_PATTERN = carrierPattern2("gls");
var POSTCODE = postcodeSchema({ pattern: /^[A-Za-z0-9 -]{3,10}$/ });
var configSchema = z3.looseObject({
  country: z3.enum(COUNTRIES).optional().meta({ title: "Country" }),
  postalCode: POSTCODE.optional().meta({ title: "Postcode" })
});
var secretSchema = z3.null();
function nationalLookup(context, postcode, country, report, germany) {
  const { http, logger, clock } = context;
  switch (country) {
    case "NL":
      return async (code) => {
        const raw = await lookUpNl(http, code, postcode);
        return raw === null ? null : nlSnapshot(raw, code, postcode, report);
      };
    case "DE":
      return async (code) => {
        const raw = await germany().parcel(code, postcode);
        return raw === null ? null : deSnapshot(raw, code, report);
      };
    case "ES":
    case "PT":
      return async (code) => {
        const raw = await lookUpEs(http, logger, clock.now(), code, postcode);
        return raw === null ? null : esSnapshot(raw, { barcode: code, postcode, country }, report);
      };
    case "PL":
      return async (code) => {
        const raw = await lookUpPl(http, code);
        return raw === null ? null : plSnapshot(raw, code, report);
      };
    case "US":
      return async (code) => {
        const raw = await lookUpUs(http, code);
        return raw === null ? null : usSnapshot(raw, code, report);
      };
    case "CA":
      return async (code) => {
        const raw = await lookUpCa(http, code, postcode);
        return raw === null ? null : caSnapshot(raw, code, report);
      };
  }
}
function deliveryCountry(context) {
  const own2 = context.config.country;
  if (own2 !== void 0) return own2;
  const home = COUNTRIES.find((country) => country === context.home?.country);
  if (home === void 0) {
    throw new InvalidConfigError(
      "GLS's tracking needs the delivery country: set it on the connection, or Home's in Settings.",
      "country_missing"
    );
  }
  return home;
}
async function track(context, barcodes) {
  const country = deliveryCountry(context);
  const postalCode = recipientPostcode2(context, context.config.postalCode, "GLS", POSTCODE);
  const report = unknownReporter2(context, "status_code", { once: false });
  let germany = null;
  const openGermany = () => {
    germany ??= new GlsGermany(
      context.http,
      context.logger,
      () => context.clock.now().getTime(),
      context.session.load()
    );
    return germany;
  };
  const group2 = GROUP_COUNTRIES[country];
  const lookUp = group2 === void 0 ? nationalLookup(context, postalCode, country, report, openGermany) : async (code) => {
    const millis = context.clock.now().getTime();
    const raw = await lookUpGroup(context.http, millis, group2, code, postalCode);
    return raw === null ? null : groupSnapshot(raw, code, group2, report);
  };
  try {
    return await trackEach2(barcodes, BARCODE_PATTERN, lookUp);
  } finally {
    await germany?.save(context.session);
  }
}
var paced = { intervalMs: 5e3, burst: 2 };
var gls = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [NL_HOST]: paced,
      "gls-group.com": paced,
      "gls-group.eu": paced,
      [DE_IDENTITY_HOST]: { intervalMs: 3e4, burst: 1 },
      [DE_PARCEL_HOST]: paced,
      [ES_HOST]: paced,
      [PL_HOST]: paced,
      [US_HOST]: paced,
      [CA_HOST]: paced,
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// gls.entry.ts
var values = Object.values(gls_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/gls/index.ts must export one provider");
}
var gls_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  gls_entry_default as default
};
