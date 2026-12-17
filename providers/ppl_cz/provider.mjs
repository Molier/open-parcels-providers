// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/ppl_cz/index.ts
var ppl_cz_exports = {};
__export(ppl_cz_exports, {
  pplCz: () => pplCz
});
import { z as z2 } from "zod";
import {
  asArray as asList,
  asObject as asObject2,
  carrierKey as carrierKey2,
  carrierPattern,
  defineCarrier,
  isObject,
  mayHaveMorePages,
  isoTime,
  newestFirst,
  num,
  parseJsonBody as parseJsonBody2,
  RateLimitedError,
  readObject,
  snapshot,
  SignInRejectedError as SignInRejectedError2,
  trackEach,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError2,
  unknownReporter,
  text as text2
} from "open-parcels/provider";

// providers/ppl_cz/account.ts
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  asObject,
  carrierKey,
  oauthToken,
  parseJsonBody,
  SignInRejectedError,
  TransientError,
  UnexpectedResponseError,
  text
} from "open-parcels/provider";

// providers/ppl_cz/shared.ts
import { rulesStatus, rulesTrackingUrl } from "open-parcels/provider";
var CARRIER_ID = "ppl_cz";
var API_HOST = "api.dhl.com";
var HISTORY_LIMIT = 20;
function mapPpl(code) {
  if (code === null) {
    return null;
  }
  const exact = rulesStatus(CARRIER_ID, { code });
  const base = code.split(".")[0] ?? code;
  return exact ?? (base === code ? null : rulesStatus(CARRIER_ID, { code: base }));
}
function publicUrl(code) {
  return rulesTrackingUrl(CARRIER_ID, code);
}

// providers/ppl_cz/account.ts
var B2C_HOST = "pplczmobidentity.b2clogin.com";
var TOKEN_URL = `https://${B2C_HOST}/PPLCZMobIdentity.onmicrosoft.com/B2C_1A_ROPC_AUTH/oauth2/v2.0/token`;
var MOBAPP = `https://${API_HOST}/ecs/ppl/mobapp`;
var MARGIN_MS = 12e4;
var appKey = () => carrierKey(CARRIER_ID, "app_key");
var clientId = () => carrierKey(CARRIER_ID, "client_id");
async function passwordGrant(http, secret) {
  const tokens = await oauthToken(http, new URL(TOKEN_URL), {
    carrier: "PPL's token endpoint",
    grant: {
      client_id: clientId(),
      scope: `openid ${clientId()} offline_access`,
      grant_type: "password",
      username: secret.email,
      password: secret.password
    },
    refusedMessage: "PPL refused the stored sign-in; signing in to the mojePPL app replaces it."
  });
  return { access: tokens.accessToken, lifetimeMs: tokens.expiresInMs ?? 36e5 };
}
var flowState = z.object({
  email: z.string().optional(),
  deviceId: z.string(),
  registration: z.string().optional()
});
function pinSignIn() {
  return {
    type: "interactive",
    id: "email_pin",
    label: "Sign in with an e-mailed PIN",
    kinds: ["account"],
    start: () => Promise.resolve({
      step: {
        kind: "form",
        fields: [{ name: "email", label: "E-mail address", type: "email" }],
        message: "PPL e-mails a PIN to this address. Signing in here signs the app out."
      },
      state: { deviceId: randomUUID() }
    }),
    async continue(context, raw, input) {
      const state = flowState.parse(raw);
      if (state.registration === void 0) {
        const email = (input["email"] ?? "").trim();
        const registration = randomUUID();
        const response2 = await context.http.request(new URL(`${MOBAPP}/api/v1/registrations`), {
          method: "POST",
          headers: { "dhl-api-key": appKey(), "content-type": "application/json" },
          body: JSON.stringify({
            email,
            deviceId: state.deviceId,
            registrationSessionId: registration
          })
        });
        if (response2.status !== 204) {
          throw new TransientError(`PPL's PIN request answered HTTP ${response2.status}.`);
        }
        return {
          step: { kind: "otp_code", channel: "email", destination: null },
          state: { ...state, email, registration }
        };
      }
      const response = await context.http.request(
        new URL(`${MOBAPP}/api/v1/registrations/${encodeURIComponent(state.registration)}`),
        {
          method: "PUT",
          headers: { "dhl-api-key": appKey(), "content-type": "application/json" },
          body: JSON.stringify({ pin: (input["code"] ?? "").trim(), deviceId: state.deviceId })
        }
      );
      if ([400, 401, 422].includes(response.status)) {
        throw new SignInRejectedError("PPL did not accept the PIN.");
      }
      if (response.status === 404) {
        throw new UnexpectedResponseError(
          "PPL's PIN check did not know the registration (HTTP 404)."
        );
      }
      if (response.status !== 200) {
        throw new TransientError(`PPL's PIN check answered HTTP ${response.status}.`);
      }
      const minted = text(asObject(parseJsonBody(response.body))["password"]);
      if (minted === null || state.email === void 0) {
        throw new UnexpectedResponseError("PPL's PIN check gave no password.");
      }
      const secret = { email: state.email, password: minted };
      await passwordGrant(context.http, secret);
      return { secret };
    }
  };
}
var storedSchema = z.object({ access: z.string(), expiresAt: z.number() });
var PplAccount = class {
  constructor(context) {
    this.context = context;
    const stored = storedSchema.safeParse(context.session.load());
    this.#access = stored.success ? stored.data.access : null;
    this.#expiresAt = stored.success ? stored.data.expiresAt : 0;
  }
  context;
  #access;
  #expiresAt;
  #changed = false;
  #renewedAfterRefusal = false;
  async #renew() {
    const tokens = await passwordGrant(this.context.http, this.context.secret);
    this.#access = tokens.access;
    this.#expiresAt = this.context.clock.now().getTime() + tokens.lifetimeMs;
    this.#changed = true;
    return tokens.access;
  }
  async save() {
    if (this.#changed && this.#access !== null) {
      await this.context.session.save({ access: this.#access, expiresAt: this.#expiresAt });
    }
  }
  async get(path) {
    const now = this.context.clock.now().getTime();
    const send = async (token) => this.context.http.request(new URL(`${MOBAPP}${path}`), {
      headers: {
        "dhl-api-key": appKey(),
        authorization: `Bearer ${token}`,
        accept: "application/json"
      }
    });
    let response = await send(
      this.#access !== null && now < this.#expiresAt - MARGIN_MS ? this.#access : await this.#renew()
    );
    if (response.status === 401) {
      if (this.#renewedAfterRefusal) {
        throw new SignInRejectedError("PPL refused the session again after renewing it.");
      }
      this.#renewedAfterRefusal = true;
      response = await send(await this.#renew());
      if (response.status === 401) {
        throw new SignInRejectedError("PPL refused a freshly renewed session.");
      }
    }
    if (response.status !== 200) {
      throw new TransientError(`PPL ${path} answered HTTP ${response.status}.`);
    }
    return response;
  }
};

// providers/ppl_cz/index.ts
var PLAUSIBLE = carrierPattern(CARRIER_ID);
var ZONE = "Europe/Prague";
var NOT_FOUND = "service.TrackAndTrace.ShipmentNotFound";
var SENDER_ADDRESS = 4;
var configSchema = z2.looseObject({});
var secretSchema = z2.object({
  email: z2.string().min(1).meta({ title: "Email" }),
  password: z2.string().min(1).meta({ title: "Password" })
}).nullable();
var when = (value) => isoTime(value, { naive: { zone: ZONE }, epoch: "ms" });
async function lookUp(http, code) {
  const response = await http.request(
    new URL(`https://${API_HOST}/ecs/ppl/webapi/TrackAndTrace/${encodeURIComponent(code)}`),
    {
      method: "POST",
      headers: {
        "dhl-api-key": carrierKey2(CARRIER_ID, "website_key"),
        "content-type": "application/json",
        accept: "application/json"
      },
      body: "{}"
    }
  );
  if (response.status === 400) {
    if (text2(asObject2(parseJsonBody2(response.body))["detail"]) === NOT_FOUND) {
      return null;
    }
    throw new UnexpectedResponseError2("PPL refused the tracking request.");
  }
  if (response.status !== 200) {
    throw new TransientError2(`PPL tracking answered HTTP ${response.status}.`);
  }
  return readObject(response, "PPL tracking");
}
function history(events2, at, code, label) {
  return newestFirst(
    events2.flatMap((event) => {
      const time = when(event[at]);
      const eventCode = text2(event[code]);
      const rawStatus = eventCode ?? text2(event[label]);
      return time === null || rawStatus === null ? [] : [{ at: time, rawStatus, status: mapPpl(eventCode)?.status ?? null, location: null }];
    })
  ).slice(0, HISTORY_LIMIT);
}
var RAW_FIELDS = ["phase", "lastEventCode", "lastEventText", "packagesInSet", "isBackToSender"];
function trackingSnapshot(raw, code, report) {
  const statusCode = text2(raw["phase"]) ?? text2(raw["lastEventCode"]);
  const mapped = mapPpl(statusCode);
  if (statusCode !== null && mapped === null) {
    report(statusCode);
  }
  const status = mapped?.status ?? null;
  const delivered = status === "delivered";
  const sender = asList(raw["addresses"]).filter(isObject).find((entry) => entry["type"] === SENDER_ADDRESS || entry["type"] === "SENDER");
  const point = asObject2(raw["accessPoint"]);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: statusCode,
    delivered,
    deliveredAt: delivered ? when(raw["lastEventDate"]) : null,
    expectedFrom: delivered ? null : when(raw["expectedDeliveryDate"]),
    pickup: status === "at_pickup_point",
    pickupPoint: text2(point["parcelshopName"]) ?? text2(point["name"]),
    url: publicUrl(code),
    sender: text2(sender?.["name"]),
    weightKg: num(raw["weight"]),
    history: history(asList(raw["events"]).filter(isObject), "eventDate", "code", "eventText"),
    // Addresses and the access point's location stay out of what is stored.
    raw: Object.fromEntries(RAW_FIELDS.filter((key) => key in raw).map((key) => [key, raw[key]]))
  });
}
async function track(context, barcodes) {
  const report = unknownReporter(context, "status_code");
  return trackEach(barcodes, { plausible: PLAUSIBLE }, async (code) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : trackingSnapshot(raw, code, report);
  });
}
function direction(raw) {
  const discriminator = (text2(raw["discriminator"]) ?? "").toLowerCase();
  if (discriminator.includes("outgoing")) {
    return "sending";
  }
  if (discriminator.includes("incoming")) {
    return "receiving";
  }
  return "recipient" in raw && !("sender" in raw) ? "sending" : "receiving";
}
async function events(account, id) {
  try {
    const payload = parseJsonBody2(
      (await account.get(`/api/v1/me/shipments/${encodeURIComponent(id)}/events`)).body
    );
    const list = Array.isArray(payload) ? payload : asList(asObject2(payload)["items"]);
    return list.filter(isObject);
  } catch (error) {
    if (error instanceof SignInRejectedError2 || error instanceof RateLimitedError || !(error instanceof TransientError2)) {
      throw error;
    }
    return [];
  }
}
function accountSnapshot(raw, timeline, report) {
  const number = text2(raw["number"]);
  if (number === null) {
    return null;
  }
  const code = text2(raw["lastShipmentEvent"]);
  const status = mapPpl(code)?.status ?? null;
  if (code !== null && status === null) {
    report(code);
  }
  const entries = history(timeline, "createdAt", "event", "message");
  const delivered = status === "delivered";
  const way = direction(raw);
  const point = asObject2(raw["toDeliveryPoint"]);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: number,
    direction: way,
    status,
    rawStatus: code,
    delivered,
    deliveredAt: delivered ? entries.find((event) => event.status === "delivered")?.at ?? null : null,
    pickup: status === "at_pickup_point",
    pickupPoint: text2(point["name"]),
    url: publicUrl(number),
    sender: way === "receiving" ? text2(raw["sender"]) : null,
    receiver: way === "sending" ? text2(raw["recipient"]) : null,
    history: entries,
    raw: { lastShipmentEvent: code, discriminator: raw["discriminator"] ?? null }
  });
}
var DETAIL_LIMIT = 25;
async function fetchAccount(context) {
  const secret = context.secret;
  if (secret === null) {
    throw new SignInRejectedError2("The mojePPL account needs a sign-in.");
  }
  const account = new PplAccount({ ...context, secret });
  const report = unknownReporter(context, "status_code");
  try {
    const envelope = readObject(
      await account.get("/api/v2/me/shipments?shipment_type=ALL"),
      "PPL shipments"
    );
    const items = envelope["items"];
    if (!Array.isArray(items)) {
      throw new UnexpectedResponseError2("PPL's shipment list has no items.");
    }
    let complete = !mayHaveMorePages(envelope, items.length);
    const snapshots = [];
    for (const [index, raw] of items.filter(isObject).entries()) {
      const id = text2(raw["id"]);
      const timeline = id === null || index >= DETAIL_LIMIT ? [] : await events(account, id);
      const parcel = accountSnapshot(raw, timeline, report);
      if (parcel === null) {
        complete = false;
      } else {
        snapshots.push(parcel);
      }
    }
    return { snapshots, complete };
  } finally {
    await account.save();
  }
}
var pplCz = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: [pinSignIn(), { type: "none", kinds: ["tracking"] }],
  http: {
    limits: {
      [API_HOST]: { intervalMs: 4e3, burst: 2 },
      [B2C_HOST]: { intervalMs: 1e4, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track,
  fetchAccount
});

// ppl_cz.entry.ts
var values = Object.values(ppl_cz_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/ppl_cz/index.ts must export one provider");
}
var ppl_cz_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  ppl_cz_entry_default as default
};
