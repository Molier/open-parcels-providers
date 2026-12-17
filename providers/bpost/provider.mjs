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
import { z as z2 } from "zod";
import {
  asArray,
  asObject as asObject2,
  carrierPattern,
  defineCarrier,
  isObject as isObject2,
  newestFirst as newestFirst2,
  readObject,
  recipientPostcode,
  rulesTrackingUrl as rulesTrackingUrl2,
  SignInRejectedError as SignInRejectedError2,
  snapshot as snapshot2,
  text as text2,
  trackEach,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError2,
  zonedIso,
  weightKg as weightKg2,
  postcodeSchema
} from "open-parcels/provider";

// providers/bpost/account.ts
import { z } from "zod";
import {
  asArray as asList,
  asObject,
  carrierKey,
  isObject,
  isoTime,
  newestFirst,
  parseJsonBody,
  SignInRejectedError,
  snapshot,
  TransientError,
  UnexpectedResponseError,
  unknownReporter,
  text,
  weightKg,
  rulesTrackingUrl
} from "open-parcels/provider";

// providers/bpost/status.ts
import { ruleStatus } from "open-parcels/provider";
var CARRIER_ID = "bpost";
function stepStatus(knownProcessStep, name, report) {
  const fromCode = ruleStatus(CARRIER_ID, knownProcessStep);
  if (fromCode !== null) {
    return fromCode;
  }
  if (knownProcessStep !== null) {
    report(`knownProcessStep:${knownProcessStep}`);
  }
  if (name === null) {
    return null;
  }
  const exact = ruleStatus(CARRIER_ID, name) ?? ruleStatus(CARRIER_ID, `name:${name.toLowerCase()}`);
  if (exact !== null) {
    return exact;
  }
  report(`activeStep:${name}`);
  const segments = name.toLowerCase().split("_");
  for (let length = segments.length; length > 0; length -= 1) {
    const prefix = ruleStatus(CARRIER_ID, `prefix:${segments.slice(0, length).join("_")}`);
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
var tokensSchema = z.object({ access: z.string().min(1), refresh: z.string().min(1) });
var Refused = class extends Error {
  name = "Refused";
};
function tokensFrom(payload) {
  const response = asObject(asObject(payload)["response"]);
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
      "x-api-key": carrierKey("bpost", "app_key"),
      "content-type": "application/json",
      os: carrierKey("bpost", "app_os"),
      osVersion: carrierKey("bpost", "app_os_version")
    };
    if (options.app) {
      headers["appVersion"] = carrierKey("bpost", "app_version");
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
    const payload = parseJsonBody(response.body);
    if (response.status === 401 || response.status === 403) {
      if (text(asObject(payload)["code"]) === "APPVERSION_NOT_SUPPORTED" || !isObject(payload)) {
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
  const entry = asObject(value);
  const day = text(entry["day"]) ?? text(entry["date"]);
  return day === null ? null : isoTime(`${day}T${text(entry["time"]) ?? fallback}`, { naive: { zone: ZONE } });
}
function currentStatus(raw) {
  for (const key of ["currentStatus", "parcelMainStatus", "status"]) {
    const value = text(raw[key]);
    if (value !== null) {
      return value;
    }
  }
  const active = asList(raw["deliverySteps"]).filter(isObject).find((step) => step["status"] === "active");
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
  const eta = asObject(raw["eta"]);
  const point = raw["deliveryPoint"];
  const details = asObject(raw["viewParcelDetails"]);
  const grams = raw["weightInGrams"] ?? details["weightInGrams"];
  const day = text(eta["day"]);
  return snapshot({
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
    pickup: isObject(point) || status === "at_pickup_point",
    pickupPoint: isObject(point) ? text(point["name"]) : null,
    url: rulesTrackingUrl("bpost", barcode),
    sender: text(asObject(raw["sender"])["name"]),
    receiver: text(asObject(raw["receiver"])["name"]),
    weightKg: weightKg(typeof grams === "number" ? grams : null, "g"),
    history: newestFirst(
      asList(raw["events"]).filter(isObject).flatMap((event) => {
        const at = localTime(event);
        const key = text(event["key"]) ?? text(asObject(asObject(event["key"])["EN"])["description"]);
        return at === null || key === null ? [] : [{ at, rawStatus: key, status: null, location: null }];
      })
    ).slice(0, HISTORY_LIMIT),
    raw
  });
}
async function fetchBpostAccount(context) {
  const account = new Account(context);
  const list = asObject(await account.call("parcel/getparcelslist", { appLang: "en" }));
  if (list["dbError"] === "Err_1005") {
    return { snapshots: [], complete: true };
  }
  const items = asObject(list["response"] ?? list)["items"];
  if (!Array.isArray(items)) {
    throw new UnexpectedResponseError("My bpost's parcel list has an unexpected shape.");
  }
  const summaries = items.filter(isObject).filter((item) => text(item["itemCode"]) !== null);
  if (summaries.length === 0) {
    return { snapshots: [], complete: items.length === 0 };
  }
  const detail = asObject(
    asObject(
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
    ...Object.values(asObject(detail["active"])).flatMap((group) => asList(group).filter(isObject)),
    ...asList(detail["history"]).filter(isObject)
  ];
  const report = unknownReporter(context, "status_code");
  const snapshots = entries.map((raw) => accountSnapshot(raw, report)).filter((parcel) => parcel !== null);
  return { snapshots, complete: false };
}

// providers/bpost/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // S10 (BE)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>BE)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/bpost/index.ts
var CARRIER_ID2 = "bpost";
var HOST = "track.bpost.cloud";
var ZONE2 = "Europe/Brussels";
var PLAUSIBLE = carrierPattern("bpost");
var LANGUAGES = ["en", "nl", "fr"];
var NOT_FOUND = /^(NO_DATA_FOUND|ITEM_NOT_FOUND|NOT_FOUND)$/i;
async function lookUp(http, barcode, postalCode) {
  const url = new URL(`https://${HOST}/track/items`);
  url.searchParams.set("itemIdentifier", barcode);
  url.searchParams.set("postalCode", postalCode);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError2(`bpost tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "bpost tracking");
  if ("error" in payload) {
    if (NOT_FOUND.test(text2(payload["error"]) ?? "")) {
      return null;
    }
    throw new UnexpectedResponseError2("bpost tracking answered with an error it does not explain.");
  }
  if (!Array.isArray(payload["items"])) {
    throw new UnexpectedResponseError2("bpost tracking answered without its item list.");
  }
  const item = asArray(payload["items"])[0];
  return isObject2(item) ? item : null;
}
function localTime2(day, time, fallback = "00:00") {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text2(day) ?? "");
  const clock = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text2(time) ?? fallback);
  if (date === null || clock === null) {
    return null;
  }
  return zonedIso(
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
  return text2(asObject2(texts[language.toUpperCase()])["description"]) ?? text2(asObject2(texts["EN"])["description"]);
}
function history(item, language) {
  const events = [];
  for (const entry of asArray(item["events"])) {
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
    from: localTime2(range["day"], text2(range["time1"]) ?? "00:00"),
    to: localTime2(range["day"], text2(range["time2"]) ?? "23:59:59")
  };
}
function bpostSnapshot(input, report) {
  const { item, barcode, postalCode, language } = input;
  const step = asObject2(item["activeStep"]);
  const knownStep = text2(step["knownProcessStep"]);
  const status = stepStatus(knownStep, text2(step["name"]), report);
  const deliveredTime = asObject2(asObject2(item["actualDeliveryInformation"])["actualDeliveryTime"]);
  const delivered = text2(deliveredTime["day"]) !== null;
  const window = delivered ? { from: null, to: null } : plannedWindow(item);
  const point = item["deliveryPoint"];
  const grams = item["weightInGrams"];
  return snapshot2({
    carrier: CARRIER_ID2,
    trackingNumber: barcode,
    status,
    rawStatus: knownStep ?? text2(step["name"]),
    delivered,
    deliveredAt: delivered ? localTime2(deliveredTime["day"], deliveredTime["time"]) : null,
    expectedFrom: window.from,
    expectedTo: window.to,
    // bpost names the pickup point as soon as the parcel is routed there.
    pickup: isObject2(point) || status === "at_pickup_point",
    pickupPoint: isObject2(point) ? text2(point["name"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID2, barcode, language, { postcode: postalCode }),
    sender: text2(item["senderCommercialName"]) ?? text2(asObject2(item["sender"])["name"]),
    receiver: text2(asObject2(item["receiver"])["name"]) ?? text2(asObject2(item["announcedReceiver"])["name"]),
    weightKg: weightKg2(typeof grams === "number" ? grams : null, "g"),
    history: history(item, language),
    raw: item
  });
}
var configSchema = z2.looseObject({
  postalCode: postcodeSchema({ clean: "none" }).optional().describe("The recipient's postcode; bpost's tracking needs it with every barcode.").meta({ title: "Postcode" }),
  language: z2.enum(LANGUAGES).default("en").describe("Language of bpost's event texts.").meta({ title: "Language" })
});
var secretSchema = z2.object({
  username: z2.string().min(1).meta({ title: "Username" }),
  password: z2.string().min(1).meta({ title: "Password" })
}).nullable();
var bpost = defineCarrier({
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
      throw new SignInRejectedError2("The My bpost account needs an e-mail address and password.");
    }
    return await fetchBpostAccount({ ...context, secret });
  },
  track: (context, barcodes) => trackEach(barcodes, PLAUSIBLE, async (barcode) => {
    const postalCode = recipientPostcode(context, context.config.postalCode, "bpost");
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/bpost/index.ts must export one provider");
}
var bpost_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  bpost_entry_default as default
};
