// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/hermes/index.ts
var hermes_exports = {};
__export(hermes_exports, {
  hermes: () => hermes
});
import { z as z3 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var NetworkError2 = server.NetworkError;
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var parseJsonBody2 = server.parseJsonBody;
var readJson2 = server.readJson;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/hermes/shared.ts
var CARRIER_ID = "hermes";
var TRACKING_HOST = "api.my-deliveries.de";
var ACCOUNT_HOST = "mobile-app-api.a0930.prd.hc.de";
var text3 = (value) => text(value, { numbers: false });
var isoTime3 = (value) => isoTime2(value, { naive: { zone: "Europe/Berlin" }, epoch: "ms" });
function mapCode(code, description = null) {
  if (code === null && description === null) {
    return null;
  }
  return rulesStatus2(CARRIER_ID, {
    ...code === null ? {} : { code },
    ...description === null ? {} : { text: description }
  });
}
function publicUrl(barcode) {
  return rulesTrackingUrl2(CARRIER_ID, barcode, "de");
}

// providers/hermes/account-parcels.ts
function pickupPoint(address) {
  if (address["addressType"] !== "PARCELSHOP") {
    return null;
  }
  const locality = [text3(address["zipCode"]), text3(address["city"])].filter((part) => part !== null).join(" ");
  const parts = [
    text3(address["lastName"]),
    text3(address["street"]),
    locality === "" ? null : locality
  ];
  const joined = parts.filter((part) => part !== null).join(", ");
  return joined === "" ? null : joined;
}
function historyEvents(raw) {
  const entries = Array.isArray(raw["parcelHistory"]) ? raw["parcelHistory"] : [];
  const events = [];
  for (const entry of entries) {
    const event = asObject2(entry);
    const at = isoTime3(event["timestamp"]);
    const code = text3(event["status"]);
    const rawStatus = text3(event["statusHistoryText"]) ?? text3(event["statusHistoryShortText"]) ?? code;
    if (at === null || rawStatus === null) {
      continue;
    }
    events.push({ at, rawStatus, status: mapCode(code)?.status ?? null, location: null });
  }
  return newestFirst2(events);
}
function accountSnapshot(raw, report) {
  const barcode = text3(raw["barcode"]);
  if (barcode === null) {
    return null;
  }
  const block = asObject2(raw["status"]);
  const code = text3(block["parcelStatus"]);
  const mapped = mapCode(code);
  if (code !== null && mapped === null) {
    report(code);
  }
  const status = mapped?.status ?? null;
  const delivered = asObject2(raw["metaInformation"])["delivered"] === true && status !== "at_pickup_point";
  const address = asObject2(raw["address"]);
  const statusText = asObject2(block["text"]);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text3(statusText["shortText"]) ?? code,
    delivered,
    deliveredAt: delivered ? isoTime3(block["deliveryTime"]) ?? isoTime3(block["timestamp"]) : null,
    pickup: mapped?.pickup === true || status === "at_pickup_point",
    pickupPoint: pickupPoint(address),
    url: publicUrl(barcode),
    sender: text3(asObject2(raw["atg"])["companyName"]),
    receiver: text3(address["firstName"]),
    history: historyEvents(raw),
    raw
  });
}

// providers/hermes/account.ts
import { z as z2 } from "zod";
var BASE = `https://${ACCOUNT_HOST}/api/v12/`;
var appKey = () => carrierKey2("hermes", "app_key");
var tokensSchema = z2.object({ accessToken: z2.string().min(1), refreshToken: z2.string().min(1) });
var Refused = class extends Error {
  name = "Refused";
};
function isHtml(response) {
  const type = response.headers.get("content-type") ?? "";
  return type.toLowerCase().includes("html") || response.body.trimStart().startsWith("<");
}
function parseJson(response, what) {
  return readJson2(response, `Hermes ${what}`);
}
var HermesAccount = class {
  constructor(http, logger) {
    this.http = http;
    this.logger = logger;
  }
  http;
  logger;
  async #call(path, options) {
    const headers = {
      "api-key": appKey(),
      accept: "application/json",
      "accept-language": "de-de"
    };
    if (options.token !== void 0) {
      headers["authorization"] = `Bearer ${options.token}`;
    }
    if (options.body !== void 0) {
      headers["content-type"] = "application/json";
    }
    const response = await this.http.request(new URL(path, BASE), {
      method: options.body === void 0 ? "GET" : "POST",
      headers,
      ...options.body === void 0 ? {} : { body: JSON.stringify(options.body) }
    });
    if (response.status === 401 || response.status === 403) {
      if (isHtml(response)) {
        this.logger.warn({ path, status: response.status }, "Hermes gateway refused the app.");
        throw new TransientError(`Hermes refused ${path} before checking the sign-in.`);
      }
      throw new Refused(path);
    }
    if (response.status !== 200) {
      throw new TransientError(`Hermes ${path} answered HTTP ${response.status}.`);
    }
    return response;
  }
  async #tokens(path, body) {
    const parsed = tokensSchema.safeParse(parseJson(await this.#call(path, { body }), path));
    if (!parsed.success) {
      throw new UnexpectedResponseError(`Hermes ${path} returned no tokens.`);
    }
    return parsed.data;
  }
  login(username, password) {
    return this.#tokens("users/login", { username, password });
  }
  refresh(tokens) {
    return this.#tokens("users/refreshtoken", { refreshToken: tokens.refreshToken });
  }
  async shipments(tokens) {
    const payload = parseJson(
      await this.#call("shipments", { token: tokens.accessToken }),
      "shipments"
    );
    if (!Array.isArray(payload)) {
      throw new UnexpectedResponseError("Hermes shipments is not a list.");
    }
    return payload.filter(isObject2);
  }
};
async function signIn(client, credentials) {
  if (credentials.password === void 0) {
    throw new SignInRejectedError(
      "Hermes needs a sign-in: the stored tokens are not valid and no password is stored."
    );
  }
  try {
    return await client.login(credentials.username, credentials.password);
  } catch (error) {
    if (error instanceof Refused) {
      throw new SignInRejectedError("Hermes refused the username or password.");
    }
    throw error;
  }
}
async function renew(client, tokens, credentials) {
  try {
    return await client.refresh(tokens);
  } catch (error) {
    if (error instanceof Refused) {
      return signIn(client, credentials);
    }
    throw error;
  }
}
async function readInbox(client, session, credentials) {
  const stored = tokensSchema.safeParse(session.load());
  let tokens;
  let fresh = false;
  if (stored.success) {
    tokens = stored.data;
  } else {
    tokens = await signIn(client, credentials);
    fresh = true;
    await session.save(tokens);
  }
  try {
    return await client.shipments(tokens);
  } catch (error) {
    if (!(error instanceof Refused)) {
      throw error;
    }
    if (fresh) {
      throw new SignInRejectedError("Hermes refused a token it had just issued.");
    }
  }
  tokens = await renew(client, tokens, credentials);
  await session.save(tokens);
  try {
    return await client.shipments(tokens);
  } catch (error) {
    if (error instanceof Refused) {
      throw new SignInRejectedError("Hermes refused the renewed sign-in.");
    }
    throw error;
  }
}

// providers/hermes/email-rules.ts
var HERMES_EMAIL_RULES = [
  {
    id: "parcel-hermes",
    name: "Hermes Germany parcel notifications",
    kind: "parcel",
    senders: {
      domains: ["myhermes.de", "hermesworld.com"]
    },
    carrier: "hermes",
    extractors: ["detect_tracking_numbers"],
    extract: {
      tracking_number: [
        {
          pattern: "\\b(?<tracking_number>H\\d{19})\\b"
        }
      ],
      tracking_url: [
        {
          pattern: '(?<tracking_url>https://(?:www\\.)?myhermes\\.de/[^\\s"<>]+)',
          in: ["text", "html"]
        }
      ],
      arrival: [
        {
          pattern: "(?<arrival>(?:voraussichtlich|zustellung|kommt|lieferung|expected|arriving|delivery)[^\\n]{0,80})"
        }
      ]
    },
    status_keywords: [
      {
        status: "returning",
        patterns: ["rücksendung|retoure|returned to sender"]
      },
      {
        status: "at_pickup_point",
        patterns: [
          "paketshop .{0,40}(?:abholbereit|zur abholung)|abholbereit|ready to collect|parcelshop.{0,40}collect"
        ]
      },
      {
        status: "problem",
        patterns: ["nicht angetroffen|zustellversuch|could not deliver|nicht zustellbar"]
      },
      {
        status: "delivered",
        patterns: [
          "wurde zugestellt|erfolgreich zugestellt|erfolgreiche (?:haustür|nachbarschafts|ablageort)?zustellung|zustellung (?:war )?erfolgreich",
          "haustürzustellung|an der empfangsadresse zugestellt|an einem ablageort hinterlegt",
          "successfully delivered|has been delivered|was delivered|delivered to (?:your|the) (?:door|address|neighbour|safe place)"
        ]
      },
      {
        status: "out_for_delivery",
        patterns: [
          "kommt heute|wird heute zugestellt|with your local (?:hermes )?courier|out for delivery"
        ]
      },
      {
        status: "in_transit",
        patterns: ["ist auf dem weg|unterwegs|on (?:its|the) way"]
      }
    ],
    require: ["tracking_number"],
    tests: [
      {
        fixture: "hermes-de-announced.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-hermes",
            carrier: "hermes",
            trackingNumbers: ["H1000012000000101001"],
            status: "in_transit",
            arrival: {
              from: "2026-11-20T00:00:00+01:00",
              to: "2026-11-21T00:00:00+01:00",
              allDay: true
            }
          }
        ]
      },
      {
        fixture: "hermes-de-today.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-hermes",
            trackingNumbers: ["09123456789013"],
            status: "out_for_delivery",
            arrival: {
              from: "2026-11-18T10:00:00+01:00",
              to: "2026-11-18T13:00:00+01:00",
              allDay: false
            }
          }
        ]
      },
      {
        fixture: "hermes-de-delivered.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-hermes",
            carrier: "hermes",
            trackingNumbers: ["H1000012000000101002"],
            status: "delivered"
          }
        ]
      },
      {
        fixture: "hermes-de-delivered-en.eml",
        time_zone: "Europe/Berlin",
        expect: [
          {
            ruleId: "parcel-hermes",
            carrier: "hermes",
            trackingNumbers: ["H1000012000000101003"],
            status: "delivered"
          }
        ]
      }
    ]
  }
];

// providers/hermes/tracking.ts
var BARCODE_PATTERN = carrierPattern2("hermes");
function isPlausibleBarcode(barcode) {
  return BARCODE_PATTERN.test(barcode);
}
async function lookUp(http, barcode) {
  const url = new URL(
    `https://${TRACKING_HOST}/tnt/v2/shipments/search/${encodeURIComponent(barcode)}`
  );
  const response = await http.request(url, {
    headers: { accept: "application/json", "x-language": "de" }
  });
  const malformed = response.status === 400 && isObject2(parseJsonBody2(response.body));
  if (malformed || response.status === 404) {
    return null;
  }
  expectStatus2(response, "Hermes tracking", 200);
  const payload = readJson2(response, "Hermes tracking");
  if (!Array.isArray(payload)) {
    throw new UnexpectedResponseError("Hermes tracking did not answer with a list.");
  }
  if (payload.length === 0) {
    return null;
  }
  if (!payload.every(isObject2)) {
    throw new UnexpectedResponseError("Hermes tracking listed something that is not a shipment.");
  }
  const compact = (code) => String(code).replace(/\s+/gu, "").toUpperCase();
  const asked = payload.find((entry) => compact(entry["barcode"]) === compact(barcode));
  if (asked !== void 0) {
    return asked;
  }
  if (payload.length > 1) {
    throw new UnexpectedResponseError("Hermes tracking answered with shipments not asked for.");
  }
  return payload[0] ?? null;
}
function readForecast(raw) {
  const forecast = asObject2(raw["forecast"]);
  const from = isoTime3(forecast["deliveryTimeFromUTC"]);
  const to = isoTime3(forecast["deliveryTimeToUTC"]);
  if (from !== null && to !== null) {
    return { expectedFrom: from, expectedTo: to };
  }
  return { expectedFrom: from ?? isoTime3(forecast["pickupReadyFromUTC"]), expectedTo: null };
}
function progressEvents(raw) {
  const progress = asArray2(raw["parcelProgress"]);
  const events = [];
  for (const entry of progress) {
    const event = asObject2(entry);
    const at = isoTime3(event["timestamp"]);
    const code = text3(event["parcelStatus"]);
    const description = text3(event["historyText"]);
    const rawStatus = description ?? code;
    if (at === null || rawStatus === null) {
      continue;
    }
    events.push({ at, rawStatus, status: mapCode(code)?.status ?? null, location: null });
  }
  return newestFirst2(events);
}
function trackingSnapshot(raw, barcode, report) {
  const progress = asArray2(raw["parcelProgress"]);
  const latest = asObject2(progress[0]);
  const code = text3(latest["parcelStatus"]);
  const mapped = mapCode(code);
  if (code !== null && mapped === null) {
    report(code);
  }
  const status = mapped?.status ?? null;
  const attributes = asObject2(raw["parcelAttributes"]);
  const delivered = status === "delivered" || attributes["delivered"] === true && status !== "at_pickup_point";
  const forecast = readForecast(raw);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(text3(raw["barcode"]), barcode),
    status,
    rawStatus: text3(latest["historyText"]) ?? code,
    delivered,
    deliveredAt: delivered ? status === "delivered" ? isoTime3(latest["timestamp"]) : isoTime3(attributes["deliveredTimestamp"]) : null,
    expectedFrom: delivered ? null : forecast.expectedFrom,
    expectedTo: delivered ? null : forecast.expectedTo,
    pickup: mapped?.pickup === true || status === "at_pickup_point",
    url: publicUrl(barcode),
    sender: text3(asObject2(raw["atg"])["companyName"]),
    history: progressEvents(raw),
    raw
  });
}

// providers/hermes/check-digits.ts
var FORMATS = [
  // Hermes (14)
  {
    pattern: /^(?<SerialNumber>([0-9]){13})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false
    }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/hermes/index.ts
var FORECAST_CONCURRENCY = 2;
var FORECAST_LIMIT = 20;
var configSchema = z3.looseObject({
  /** Look account parcels up on the public tracking too, for the delivery window. Default on. */
  publicForecast: z3.boolean().optional().meta({ title: "Delivery window from public tracking" })
});
var secretSchema = z3.object({
  username: z3.string().min(1).meta({ title: "Username" }),
  password: z3.string().min(1).optional().meta({ title: "Password" })
}).nullable();
async function addForecasts(http, logger, snapshots) {
  const result = [...snapshots];
  const todo = result.map((parcel, index) => ({ parcel, index })).filter(({ parcel }) => !parcel.delivered && isPlausibleBarcode(parcel.trackingNumber)).slice(0, FORECAST_LIMIT);
  let stopped = false;
  const worker = async () => {
    for (let next = todo.shift(); next !== void 0 && !stopped; next = todo.shift()) {
      try {
        const raw = await lookUp(http, next.parcel.trackingNumber);
        if (raw !== null) {
          result[next.index] = { ...next.parcel, ...readForecast(raw) };
        }
      } catch (error) {
        stopped ||= !(error instanceof TransientError) || error instanceof NetworkError2;
        logger.debug(
          { error: error instanceof Error ? error.name : "unknown" },
          "Hermes forecast lookup failed."
        );
      }
    }
  };
  await Promise.all(Array.from({ length: FORECAST_CONCURRENCY }, worker));
  return result;
}
async function fetchAccount(context) {
  if (context.secret === null) {
    throw new SignInRejectedError("The Hermes account needs a username and password.");
  }
  const client = new HermesAccount(context.http, context.logger);
  const raws = await readInbox(client, context.session, context.secret);
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  const snapshots = raws.map((raw) => accountSnapshot(raw, report)).filter((parcel) => parcel !== null);
  const withForecast = context.config.publicForecast === false ? snapshots : await addForecasts(context.http, context.logger, snapshots);
  return { snapshots: withForecast, complete: true };
}
function track(context, barcodes) {
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var hermes = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  emailRules: HERMES_EMAIL_RULES,
  signIn: [
    { type: "credentials", kinds: ["account"] },
    // Public tracking needs no sign-in.
    { type: "none", kinds: ["tracking"] }
  ],
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 4e3, burst: 2 },
      [ACCOUNT_HOST]: { intervalMs: 1e4, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount,
  track
});

// hermes.entry.ts
var values = Object.values(hermes_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/hermes/index.ts must export one provider");
}
var hermes_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  hermes_entry_default as default
};
