// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/bpost/index.ts
var bpost_exports = {};
__export(bpost_exports, {
  bpost: () => bpost
});
import { z as z3 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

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
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var parseJsonBody2 = server.parseJsonBody;
var readObject = server.readObject;
var recipientPostcode2 = server.recipientPostcode;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;
var zonedIso2 = server.zonedIso;

// providers/bpost/account.ts
import { z as z2 } from "zod";

// providers/bpost/status.ts
var CARRIER_ID = "bpost";
function stepStatus(knownProcessStep, name, report) {
  const fromCode = ruleStatus2(CARRIER_ID, knownProcessStep);
  if (fromCode !== null) {
    return fromCode;
  }
  if (knownProcessStep !== null) {
    report(`knownProcessStep:${knownProcessStep}`);
  }
  if (name === null) {
    return null;
  }
  const exact = ruleStatus2(CARRIER_ID, name) ?? ruleStatus2(CARRIER_ID, `name:${name.toLowerCase()}`);
  if (exact !== null) {
    return exact;
  }
  report(`activeStep:${name}`);
  const segments = name.toLowerCase().split("_");
  for (let length = segments.length; length > 0; length -= 1) {
    const prefix = ruleStatus2(CARRIER_ID, `prefix:${segments.slice(0, length).join("_")}`);
    if (prefix !== null) {
      return prefix;
    }
  }
  return null;
}

// providers/bpost/account.ts
var ACCOUNT_HOST = "mybpost.bpost.cloud";
var API = `https://${ACCOUNT_HOST}/prod_v2`;
var ZONE = "Europe/Brussels";
var HISTORY_LIMIT = 20;
var tokensSchema = z2.object({ access: z2.string().min(1), refresh: z2.string().min(1) });
var Refused = class extends Error {
  name = "Refused";
};
function tokensFrom(payload) {
  const response = asObject2(asObject2(payload)["response"]);
  const access = text(response["accessToken"]) ?? text(response["token"]);
  const refresh = text(response["refreshToken"]);
  if (access === null || refresh === null) {
    throw new UnexpectedResponseError("My bpost answered a sign-in without tokens.");
  }
  return { access, refresh };
}
var Account = class {
  constructor(context) {
    this.context = context;
    const stored = tokensSchema.safeParse(context.session.load());
    this.#tokens = stored.success ? stored.data : null;
  }
  context;
  #tokens;
  /** One renewal per run (an Account lives for one run): a second refusal means sign in again. */
  #renewed = false;
  async #post(path, body, options) {
    const headers = {
      "x-api-key": carrierKey2("bpost", "app_key"),
      "content-type": "application/json",
      os: carrierKey2("bpost", "app_os"),
      osVersion: carrierKey2("bpost", "app_os_version")
    };
    if (options.app) {
      headers["appVersion"] = carrierKey2("bpost", "app_version");
      headers["appLang"] = "en";
    }
    if (options.auth && this.#tokens !== null) {
      headers["authorization"] = this.#tokens.access;
    }
    const response = await this.context.http.request(new URL(`${API}/${path}`), {
      method: "POST",
      headers,
      body: JSON.stringify(body)
    });
    const payload = parseJsonBody2(response.body);
    if (response.status === 401 || response.status === 403) {
      if (text(asObject2(payload)["code"]) === "APPVERSION_NOT_SUPPORTED" || !isObject2(payload)) {
        this.context.logger.warn({ path }, "My bpost refused the app's key or version.");
        throw new TransientError("My bpost no longer accepts this app version or key.");
      }
      throw new Refused(path);
    }
    if (response.status !== 200 || payload === null) {
      throw new TransientError(`My bpost ${path} answered HTTP ${response.status}.`);
    }
    return payload;
  }
  async #store(tokens) {
    this.#tokens = tokens;
    await this.context.session.save(tokens);
  }
  async #signIn() {
    try {
      const payload = await this.#post(
        "users/login",
        {
          userName: this.context.secret.username,
          password: this.context.secret.password,
          appLang: "en",
          mandatoryConsent: true,
          optionalConsent: false
        },
        { auth: false, app: true }
      );
      await this.#store(tokensFrom(payload));
    } catch (error) {
      if (error instanceof Refused) {
        throw new SignInRejectedError("My bpost rejected the e-mail address or password.");
      }
      throw error;
    }
  }
  async #renew() {
    if (this.#tokens === null) {
      await this.#signIn();
      return;
    }
    try {
      const payload = await this.#post(
        "users/refreshtoken",
        { refreshToken: this.#tokens.refresh },
        { auth: false, app: false }
      );
      await this.#store(tokensFrom(payload));
    } catch (error) {
      if (!(error instanceof Refused)) {
        throw error;
      }
      await this.#signIn();
    }
  }
  /** One signed-in call; a refused token is renewed once per run, not once per call. */
  async call(path, body) {
    if (this.#tokens === null) {
      await this.#signIn();
    }
    try {
      return await this.#post(path, body, { auth: true, app: true });
    } catch (error) {
      if (!(error instanceof Refused)) {
        throw error;
      }
    }
    if (this.#renewed) {
      throw new SignInRejectedError("My bpost refused the session again after renewing it.");
    }
    this.#renewed = true;
    await this.#renew();
    try {
      return await this.#post(path, body, { auth: true, app: true });
    } catch (error) {
      throw error instanceof Refused ? new SignInRejectedError("My bpost refused a freshly renewed session.") : error;
    }
  }
};
function localTime(value, fallback = "00:00") {
  const entry = asObject2(value);
  const day = text(entry["day"]) ?? text(entry["date"]);
  return day === null ? null : isoTime2(`${day}T${text(entry["time"]) ?? fallback}`, { naive: { zone: ZONE } });
}
function currentStatus(raw) {
  for (const key of ["currentStatus", "parcelMainStatus", "status"]) {
    const value = text(raw[key]);
    if (value !== null) {
      return value;
    }
  }
  const active = asArray2(raw["deliverySteps"]).filter(isObject2).find((step) => step["status"] === "active");
  return text(active?.["knownProcessStep"]) ?? text(active?.["name"]) ?? text(raw["parcelActiveStatus"]);
}
function accountSnapshot(raw, report) {
  const barcode = text(raw["itemCode"]) ?? text(raw["senderBarcode"]) ?? text(raw["itemId"]);
  if (barcode === null) {
    return null;
  }
  const rawStatus = currentStatus(raw);
  const status = stepStatus(rawStatus, null, report);
  const deliveredAt = localTime(raw["actualDeliveryTime"]);
  const delivered = deliveredAt !== null || status === "delivered";
  const eta = asObject2(raw["eta"]);
  const point = raw["deliveryPoint"];
  const details = asObject2(raw["viewParcelDetails"]);
  const grams = raw["weightInGrams"] ?? details["weightInGrams"];
  const day = text(eta["day"]);
  return snapshot2({
    carrier: "bpost",
    trackingNumber: barcode,
    direction: ["SENDER", "SHIPPER", "OUTGOING"].includes(
      (text(raw["userType"]) ?? "").toUpperCase()
    ) ? "sending" : "receiving",
    status,
    rawStatus,
    delivered,
    deliveredAt,
    expectedFrom: delivered || day === null ? null : localTime({ day, time: text(eta["time1"]) ?? "00:00" }),
    expectedTo: delivered || day === null ? null : localTime({ day, time: text(eta["time2"]) ?? "23:59:59" }),
    pickup: isObject2(point) || status === "at_pickup_point",
    pickupPoint: isObject2(point) ? text(point["name"]) : null,
    url: rulesTrackingUrl2("bpost", barcode),
    sender: text(asObject2(raw["sender"])["name"]),
    receiver: text(asObject2(raw["receiver"])["name"]),
    weightKg: weightKg(typeof grams === "number" ? grams : null, "g"),
    history: newestFirst2(
      asArray2(raw["events"]).filter(isObject2).flatMap((event) => {
        const at = localTime(event);
        const key = text(event["key"]) ?? text(asObject2(asObject2(event["key"])["EN"])["description"]);
        return at === null || key === null ? [] : [{ at, rawStatus: key, status: null, location: null }];
      })
    ).slice(0, HISTORY_LIMIT),
    raw
  });
}
async function fetchBpostAccount(context) {
  const account = new Account(context);
  const list = asObject2(await account.call("parcel/getparcelslist", { appLang: "en" }));
  if (list["dbError"] === "Err_1005") {
    return { snapshots: [], complete: true };
  }
  const items = asObject2(list["response"] ?? list)["items"];
  if (!Array.isArray(items)) {
    throw new UnexpectedResponseError("My bpost's parcel list has an unexpected shape.");
  }
  const summaries = items.filter(isObject2).filter((item) => text(item["itemCode"]) !== null);
  if (summaries.length === 0) {
    return { snapshots: [], complete: items.length === 0 };
  }
  const detail = asObject2(
    asObject2(
      await account.call("parcel/getparcelsv3", {
        appLang: "en",
        isFirstPageCall: true,
        items: summaries.map((item) => ({
          itemCode: item["itemCode"],
          Status: item["Status"] ?? null,
          LatestEventTimestamp: item["LatestEventTimestamp"] ?? null
        }))
      })
    )["response"]
  );
  const entries = [
    ...Object.values(asObject2(detail["active"])).flatMap((group) => asArray2(group).filter(isObject2)),
    ...asArray2(detail["history"]).filter(isObject2)
  ];
  const report = unknownReporter2(context, "status_code");
  const snapshots = entries.map((raw) => accountSnapshot(raw, report)).filter((parcel) => parcel !== null);
  return { snapshots, complete: false };
}

// providers/bpost/check-digits.ts
var FORMATS = [
  // S10 (BE)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>BE)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/bpost/index.ts
var CARRIER_ID2 = "bpost";
var HOST = "track.bpost.cloud";
var ZONE2 = "Europe/Brussels";
var PLAUSIBLE = carrierPattern2("bpost");
var LANGUAGES = ["en", "nl", "fr"];
var NOT_FOUND = /^(NO_DATA_FOUND|ITEM_NOT_FOUND|NOT_FOUND)$/i;
async function lookUp(http, barcode, postalCode) {
  const url = new URL(`https://${HOST}/track/items`);
  url.searchParams.set("itemIdentifier", barcode);
  url.searchParams.set("postalCode", postalCode);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError(`bpost tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "bpost tracking");
  if ("error" in payload) {
    if (NOT_FOUND.test(text(payload["error"]) ?? "")) {
      return null;
    }
    throw new UnexpectedResponseError("bpost tracking answered with an error it does not explain.");
  }
  if (!Array.isArray(payload["items"])) {
    throw new UnexpectedResponseError("bpost tracking answered without its item list.");
  }
  const item = asArray2(payload["items"])[0];
  return isObject2(item) ? item : null;
}
function localTime2(day, time, fallback = "00:00") {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(day) ?? "");
  const clock = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text(time) ?? fallback);
  if (date === null || clock === null) {
    return null;
  }
  return zonedIso2(
    {
      year: Number(date[1]),
      month: Number(date[2]),
      day: Number(date[3]),
      hour: Number(clock[1]),
      minute: Number(clock[2]),
      second: Number(clock[3] ?? "0")
    },
    ZONE2
  );
}
function localized(node, language) {
  const texts = asObject2(node);
  return text(asObject2(texts[language.toUpperCase()])["description"]) ?? text(asObject2(texts["EN"])["description"]);
}
function history(item, language) {
  const events = [];
  for (const entry of asArray2(item["events"])) {
    const event = asObject2(entry);
    const at = localTime2(event["date"], event["time"]);
    const rawStatus = localized(event["key"], language);
    if (at !== null && rawStatus !== null) {
      events.push({ at, rawStatus, status: null, location: null });
    }
  }
  return newestFirst2(events);
}
function plannedWindow(item) {
  const range = asObject2(item["expectedDeliveryTimeRange"]);
  return {
    from: localTime2(range["day"], text(range["time1"]) ?? "00:00"),
    to: localTime2(range["day"], text(range["time2"]) ?? "23:59:59")
  };
}
function bpostSnapshot(input, report) {
  const { item, barcode, postalCode, language } = input;
  const step = asObject2(item["activeStep"]);
  const knownStep = text(step["knownProcessStep"]);
  const status = stepStatus(knownStep, text(step["name"]), report);
  const deliveredTime = asObject2(asObject2(item["actualDeliveryInformation"])["actualDeliveryTime"]);
  const delivered = text(deliveredTime["day"]) !== null;
  const window = delivered ? { from: null, to: null } : plannedWindow(item);
  const point = item["deliveryPoint"];
  const grams = item["weightInGrams"];
  return snapshot2({
    carrier: CARRIER_ID2,
    trackingNumber: barcode,
    status,
    rawStatus: knownStep ?? text(step["name"]),
    delivered,
    deliveredAt: delivered ? localTime2(deliveredTime["day"], deliveredTime["time"]) : null,
    expectedFrom: window.from,
    expectedTo: window.to,
    // bpost names the pickup point as soon as the parcel is routed there.
    pickup: isObject2(point) || status === "at_pickup_point",
    pickupPoint: isObject2(point) ? text(point["name"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID2, barcode, language, { postcode: postalCode }),
    sender: text(item["senderCommercialName"]) ?? text(asObject2(item["sender"])["name"]),
    receiver: text(asObject2(item["receiver"])["name"]) ?? text(asObject2(item["announcedReceiver"])["name"]),
    weightKg: weightKg(typeof grams === "number" ? grams : null, "g"),
    history: history(item, language),
    raw: item
  });
}
var configSchema = z3.looseObject({
  postalCode: postcodeSchema({ clean: "none" }).optional().describe("The recipient's postcode; bpost's tracking needs it with every barcode.").meta({ title: "Postcode" }),
  language: z3.enum(LANGUAGES).default("en").describe("Language of bpost's event texts.").meta({ title: "Language" })
});
var secretSchema = z3.object({
  username: z3.string().min(1).meta({ title: "Username" }),
  password: z3.string().min(1).meta({ title: "Password" })
}).nullable();
var bpost = defineCarrier2({
  id: CARRIER_ID2,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: [
    { type: "credentials", kinds: ["account"] },
    { type: "none", kinds: ["tracking"] }
  ],
  http: {
    limits: {
      [HOST]: { intervalMs: 5e3, burst: 2 },
      [ACCOUNT_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount: async (context) => {
    const secret = context.secret;
    if (secret === null) {
      throw new SignInRejectedError("The My bpost account needs an e-mail address and password.");
    }
    return await fetchBpostAccount({ ...context, secret });
  },
  track: (context, barcodes) => trackEach2(barcodes, PLAUSIBLE, async (barcode) => {
    const postalCode = recipientPostcode2(context, context.config.postalCode, "bpost");
    const item = await lookUp(context.http, barcode, postalCode);
    return item === null ? null : bpostSnapshot(
      {
        item,
        barcode,
        postalCode,
        language: context.config.language
      },
      (key) => {
        context.reportUnknown("status_code", key);
      }
    );
  })
});

// bpost.entry.ts
var values = Object.values(bpost_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/bpost/index.ts must export one provider");
}
var bpost_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  bpost_entry_default as default
};
