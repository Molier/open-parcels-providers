// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/fedex/index.ts
var fedex_exports = {};
__export(fedex_exports, {
  fedex: () => fedex
});
import { z as z3 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:kit/oauth.ts
import { createHash } from "node:crypto";
async function oauthToken(http, url, request) {
  const response = await http.request(url, {
    method: "POST",
    headers: {
      accept: "application/json",
      ...request.json === true ? { "content-type": "application/json" } : {},
      ...request.headers
    },
    body: request.json === true ? JSON.stringify(request.grant) : new URLSearchParams(request.grant)
  });
  if (request.refused?.includes(response.status) === true || isOAuthRefusal(response)) {
    throw new SignInRejectedError(
      request.refusedMessage ?? `${request.carrier} refused the sign-in.`
    );
  }
  if (response.status !== 200) {
    throw new TransientError(`${request.carrier} answered HTTP ${response.status}.`);
  }
  const body = readObject(response, request.carrier);
  const accessToken = text(body["access_token"]);
  if (accessToken === null) {
    throw new UnexpectedResponseError(`${request.carrier} answered without an access token.`);
  }
  const expiresIn = num(body["expires_in"]);
  return {
    accessToken,
    refreshToken: text(body["refresh_token"]),
    expiresInMs: expiresIn === null ? null : expiresIn * 1e3,
    body
  };
}
function bindingOf(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}
var BoundSession = class {
  constructor(store, schema, signedInWith) {
    this.store = store;
    this.schema = schema;
    this.base = bindingOf(signedInWith);
  }
  store;
  schema;
  base;
  /** The stored value when it belongs to this sign-in and fits the schema, else null. */
  load() {
    const stored = this.store.load();
    if (typeof stored !== "object" || stored === null || !("base" in stored)) {
      return null;
    }
    if (stored.base !== this.base) {
      return null;
    }
    const parsed = this.schema.safeParse(stored);
    return parsed.success ? parsed.data : null;
  }
  save(value) {
    return this.store.save({ ...value, base: this.base });
  }
};

// open-parcels-kit:kit/units.ts
var KG_PER = {
  g: 1e-3,
  kg: 1,
  lb: 0.45359237,
  oz: 0.028349523125
};
function weightKg(value, unit, options = {}) {
  if (value === null || value === void 0 || !Number.isFinite(value)) {
    return null;
  }
  if (options.positive !== false && value <= 0) {
    return null;
  }
  const kg = unit === "g" ? value / 1e3 : unit === "kg" ? value : value * KG_PER[unit];
  if (options.digits === void 0) {
    return kg;
  }
  const scale = 10 ** options.digits;
  return Math.round(kg * scale) / scale;
}

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var epoch = server.epoch;
var isOAuthRefusal = server.isOAuthRefusal;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var num = server.num;
var objects2 = server.objects;
var readJson2 = server.readJson;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/fedex/api.ts
import { z as z2 } from "zod";
var HOST = "apis.fedex.com";
var MARGIN_MS = 6e4;
var storedSchema = z2.object({
  accessToken: z2.string().min(1),
  expiresAt: z2.number()
});
async function requestToken(deps, credentials, session) {
  const tokens = await oauthToken(deps.http, new URL(`https://${HOST}/oauth/token`), {
    carrier: "FedEx's token endpoint",
    grant: {
      grant_type: "client_credentials",
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret
    },
    refused: [401, 403],
    refusedMessage: "FedEx refused the API key."
  });
  if (tokens.expiresInMs === null) {
    throw new UnexpectedResponseError("FedEx's token response has no token.");
  }
  const stored = {
    accessToken: tokens.accessToken,
    expiresAt: deps.clock.now().getTime() + Math.max(0, tokens.expiresInMs - MARGIN_MS)
  };
  await session.save(stored);
  return stored;
}
var FedExSession = class {
  constructor(deps, credentials) {
    this.deps = deps;
    this.credentials = credentials;
    this.#session = new BoundSession(deps.session, storedSchema, credentials.clientId);
    this.#stored = this.#session.load();
  }
  deps;
  credentials;
  /** Bound to the client id: a changed key starts over. */
  #session;
  #stored;
  /** One renewal per run (a session lives for one run), never one per tracked code. */
  #renewed = false;
  async #token() {
    if (this.#stored === null || this.deps.clock.now().getTime() >= this.#stored.expiresAt) {
      this.#stored = await requestToken(this.deps, this.credentials, this.#session);
    }
    return this.#stored.accessToken;
  }
  async #post(code) {
    return this.deps.http.request(new URL(`https://${HOST}/track/v1/trackingnumbers`), {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: `Bearer ${await this.#token()}`,
        "x-locale": "en_US"
      },
      body: JSON.stringify({
        includeDetailedScans: true,
        trackingInfo: [{ trackingNumberInfo: { trackingNumber: code } }]
      })
    });
  }
  /** The track result for one number; null when FedEx does not know it. */
  async track(code) {
    let response = await this.#post(code);
    if (response.status === 401 && !this.#renewed) {
      this.#renewed = true;
      this.#stored = null;
      response = await this.#post(code);
    }
    if (response.status === 401 || response.status === 403) {
      throw new SignInRejectedError("FedEx refused the token after renewing it.");
    }
    if (response.status !== 200) {
      throw new TransientError(`FedEx tracking answered HTTP ${response.status}.`);
    }
    const output = asObject2(asObject2(readJson2(response, "FedEx tracking"))["output"]);
    const complete = output["completeTrackResults"];
    if (!Array.isArray(complete)) {
      throw new UnexpectedResponseError("FedEx tracking has no results.");
    }
    const result = objects2(asObject2(complete[0])["trackResults"])[0];
    if (result === void 0) {
      return null;
    }
    return isObject2(result["error"]) && !isObject2(result["latestStatusDetail"]) ? null : result;
  }
};

// providers/fedex/email-rules.ts
var FEDEX_EMAIL_RULES = [
  {
    id: "parcel-fedex",
    name: "FedEx shipment notifications",
    kind: "parcel",
    senders: {
      addresses: ["trackingupdates@fedex.com", "fedexcanada@fedex.com"]
    },
    carrier: "fedex",
    extractors: ["detect_tracking_numbers"],
    extract: {
      arrival: [
        {
          pattern: "(?<arrival>(?:scheduled delivery|estimated delivery|delivery)[^\\n]{0,80})",
          in: ["text"]
        }
      ]
    },
    status_keywords: [
      {
        status: "delivered",
        patterns: ["package has been delivered|packages have been delivered"],
        in: ["subject"]
      },
      {
        status: "problem",
        patterns: ["delivery exception|delayed|unable to deliver"]
      },
      {
        status: "out_for_delivery",
        patterns: ["scheduled for delivery today|out for delivery|delivery scheduled for today"]
      }
    ],
    default_status: "in_transit",
    require: ["tracking_number"],
    tests: [
      {
        fixture: "fedex-out-for-delivery.eml",
        time_zone: "America/Chicago",
        expect: [
          {
            ruleId: "parcel-fedex",
            carrier: "fedex",
            trackingNumbers: ["798765432104"],
            status: "out_for_delivery",
            arrival: {
              from: "2026-11-18T00:00:00-06:00",
              to: "2026-11-18T20:00:00-06:00",
              allDay: false
            }
          }
        ]
      }
    ]
  }
];

// providers/fedex/check-digits.ts
var FORMATS = [
  // FedEx Express (12)
  {
    pattern: /^(?<SerialNumber>([0-9]){11})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "sum_product_with_weightings_and_modulo",
      weightings: [3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1],
      modulo1: 11,
      modulo2: 10
    }
  },
  // FedEx Express (34)
  {
    pattern: /^[0-8]([0-9]){14}(?<DestinationZip>([0-9]){5})(?<SerialNumber>([0-9]){13})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "sum_product_with_weightings_and_modulo",
      weightings: [1, 7, 3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1],
      modulo1: 11,
      modulo2: 10
    }
  },
  // FedEx ASTRA (32)
  {
    pattern: /^3(?:[0-9]){5}(?:[0-9]){3}(?:[0-9]){7}(?<SerialNumber>(?:[0-9]){11})(?<CheckDigit>[0-9])(?:[0-9]){4}$/u,
    checksum: {
      name: "sum_product_with_weightings_and_modulo",
      weightings: [3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1],
      modulo1: 11,
      modulo2: 10
    }
  },
  // FedEx Ground
  {
    pattern: /^(?<SerialNumber>([0-9]){14})(?<CheckDigit>([0-9]))$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 3,
      reverse: false
    }
  },
  // FedEx Ground (SSCC-18)
  {
    pattern: /^(?<ShippingContainerType>([0-9]){2})(?<SerialNumber>([0-9]){15})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false
    }
  },
  // FedEx Ground 96 (22)
  {
    pattern: /^(?<ApplicationIdentifier>96)(?<SCNC>([0-9]){2})(?<ServiceType>([0-9]){3})(?<SerialNumber>(?<ShipperId>([0-9]){7})(?<PackageId>([0-9]){7}))(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 1,
      odds_multiplier: 3,
      reverse: false
    }
  },
  // FedEx Ground GSN
  {
    pattern: /^(?<ApplicationIdentifier>96)(?<SCNC>([0-9]){2})([0-9]){5}(?<GSN>([0-9]){10})[0-9](?<SerialNumber>([0-9]){13})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "sum_product_with_weightings_and_modulo",
      weightings: [1, 7, 3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1],
      modulo1: 11,
      modulo2: 10
    }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/fedex/index.ts
var CARRIER_ID = "fedex";
var secretSchema = z3.object({
  clientId: z3.string().min(1).meta({ title: "Client ID" }),
  clientSecret: z3.string().min(1).meta({ title: "Client secret" })
});
var PLAUSIBLE = carrierPattern2("fedex");
function place(location) {
  const block = asObject2(location);
  const parts = [block["city"], block["stateOrProvinceCode"], block["countryCode"]].map((part) => text(part)).filter((part) => part !== null);
  return parts.length === 0 ? null : parts.join(", ");
}
function history(raw) {
  const events = [];
  for (const event of objects2(raw["scanEvents"])) {
    const at = isoTime2(event["date"], { naive: "reject", epoch: "auto", epochStrings: true });
    const code = text(event["eventType"]) ?? text(event["derivedStatusCode"]);
    const rawStatus = text(event["eventDescription"]) ?? code;
    if (at !== null && rawStatus !== null) {
      events.push({
        at,
        rawStatus,
        status: ruleStatus2(CARRIER_ID, code),
        location: place(event["scanLocation"])
      });
    }
  }
  return newestFirst2(events);
}
function readWeight(raw) {
  const weights = objects2(
    asObject2(asObject2(raw["packageDetails"])["weightAndDimensions"])["weight"]
  );
  const kg = num(weights.find((weight) => weight["unit"] === "KG")?.["value"]);
  const lb = num(weights.find((weight) => weight["unit"] === "LB")?.["value"]);
  return kg ?? weightKg(lb, "lb", { digits: 3, positive: false });
}
function deliveredAt(raw) {
  const actual = asObject2(raw["deliveryDetails"])["actualDeliveryTimestamp"];
  const dated = objects2(raw["dateAndTimes"]).find((entry) => entry["type"] === "ACTUAL_DELIVERY");
  return isoTime2(actual, { naive: "reject", epoch: "auto", epochStrings: true }) ?? isoTime2(dated?.["dateTime"], { naive: "reject", epoch: "auto", epochStrings: true });
}
function toSnapshot(raw, barcode, report) {
  const latest = asObject2(raw["latestStatusDetail"]);
  const code = text(latest["code"]) ?? text(latest["derivedCode"]);
  const status = ruleStatus2(CARRIER_ID, code);
  if (code !== null && status === null) {
    report(code);
  }
  const delivered = status === "delivered";
  const window = asObject2(asObject2(raw["estimatedDeliveryTimeWindow"])["window"]);
  const from = isoTime2(window["begins"], { naive: "reject", epoch: "auto", epochStrings: true });
  const to = isoTime2(window["ends"], { naive: "reject", epoch: "auto", epochStrings: true });
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(latest["statusByLocale"]) ?? text(latest["description"]) ?? code,
    deliveredAt: delivered ? deliveredAt(raw) : null,
    expectedFrom: delivered ? null : from,
    expectedTo: delivered || epoch(to) === epoch(from) ? null : to,
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" ? place(latest["scanLocation"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    weightKg: readWeight(raw),
    history: history(raw),
    raw
  });
}
async function track(context, barcodes) {
  const session = new FedExSession(context, context.secret);
  const report = unknownReporter2(context, "status_code");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
    const raw = await session.track(code);
    return raw === null ? null : toSnapshot(raw, tracked, report);
  });
}
var fedex = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  emailRules: FEDEX_EMAIL_RULES,
  configSchema: z3.looseObject({}),
  secretSchema,
  signIn: { type: "api_key" },
  // The free API tier allows far more; a household never needs it.
  http: {
    limits: { [HOST]: { intervalMs: 3e3, burst: 3 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// fedex.entry.ts
var values = Object.values(fedex_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/fedex/index.ts must export one provider");
}
var fedex_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  fedex_entry_default as default
};
