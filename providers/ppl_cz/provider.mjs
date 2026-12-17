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
import { z as z3 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:kit/oauth.ts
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

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var RateLimitedError2 = server.RateLimitedError;
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var isOAuthRefusal = server.isOAuthRefusal;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var mayHaveMorePages2 = server.mayHaveMorePages;
var newestFirst2 = server.newestFirst;
var num = server.num;
var parseJsonBody2 = server.parseJsonBody;
var readObject = server.readObject;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/ppl_cz/account.ts
import { randomUUID } from "node:crypto";
import { z as z2 } from "zod";

// providers/ppl_cz/shared.ts
var CARRIER_ID = "ppl_cz";
var API_HOST = "api.dhl.com";
var HISTORY_LIMIT = 20;
function mapPpl(code) {
  if (code === null) {
    return null;
  }
  const exact = rulesStatus2(CARRIER_ID, { code });
  const base = code.split(".")[0] ?? code;
  return exact ?? (base === code ? null : rulesStatus2(CARRIER_ID, { code: base }));
}
function publicUrl(code) {
  return rulesTrackingUrl2(CARRIER_ID, code);
}

// providers/ppl_cz/account.ts
var B2C_HOST = "pplczmobidentity.b2clogin.com";
var TOKEN_URL = `https://${B2C_HOST}/PPLCZMobIdentity.onmicrosoft.com/B2C_1A_ROPC_AUTH/oauth2/v2.0/token`;
var MOBAPP = `https://${API_HOST}/ecs/ppl/mobapp`;
var MARGIN_MS = 12e4;
var appKey = () => carrierKey2(CARRIER_ID, "app_key");
var clientId = () => carrierKey2(CARRIER_ID, "client_id");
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
var flowState = z2.object({
  email: z2.string().optional(),
  deviceId: z2.string(),
  registration: z2.string().optional()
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
      const minted = text(asObject2(parseJsonBody2(response.body))["password"]);
      if (minted === null || state.email === void 0) {
        throw new UnexpectedResponseError("PPL's PIN check gave no password.");
      }
      const secret = { email: state.email, password: minted };
      await passwordGrant(context.http, secret);
      return { secret };
    }
  };
}
var storedSchema = z2.object({ access: z2.string(), expiresAt: z2.number() });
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
var PLAUSIBLE = carrierPattern2(CARRIER_ID);
var ZONE = "Europe/Prague";
var NOT_FOUND = "service.TrackAndTrace.ShipmentNotFound";
var SENDER_ADDRESS = 4;
var configSchema = z3.looseObject({});
var secretSchema = z3.object({
  email: z3.string().min(1).meta({ title: "Email" }),
  password: z3.string().min(1).meta({ title: "Password" })
}).nullable();
var when = (value) => isoTime2(value, { naive: { zone: ZONE }, epoch: "ms" });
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
    if (text(asObject2(parseJsonBody2(response.body))["detail"]) === NOT_FOUND) {
      return null;
    }
    throw new UnexpectedResponseError("PPL refused the tracking request.");
  }
  if (response.status !== 200) {
    throw new TransientError(`PPL tracking answered HTTP ${response.status}.`);
  }
  return readObject(response, "PPL tracking");
}
function history(events2, at, code, label) {
  return newestFirst2(
    events2.flatMap((event) => {
      const time = when(event[at]);
      const eventCode = text(event[code]);
      const rawStatus = eventCode ?? text(event[label]);
      return time === null || rawStatus === null ? [] : [{ at: time, rawStatus, status: mapPpl(eventCode)?.status ?? null, location: null }];
    })
  ).slice(0, HISTORY_LIMIT);
}
var RAW_FIELDS = ["phase", "lastEventCode", "lastEventText", "packagesInSet", "isBackToSender"];
function trackingSnapshot(raw, code, report) {
  const statusCode = text(raw["phase"]) ?? text(raw["lastEventCode"]);
  const mapped = mapPpl(statusCode);
  if (statusCode !== null && mapped === null) {
    report(statusCode);
  }
  const status = mapped?.status ?? null;
  const delivered = status === "delivered";
  const sender = asArray2(raw["addresses"]).filter(isObject2).find((entry) => entry["type"] === SENDER_ADDRESS || entry["type"] === "SENDER");
  const point = asObject2(raw["accessPoint"]);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: statusCode,
    delivered,
    deliveredAt: delivered ? when(raw["lastEventDate"]) : null,
    expectedFrom: delivered ? null : when(raw["expectedDeliveryDate"]),
    pickup: status === "at_pickup_point",
    pickupPoint: text(point["parcelshopName"]) ?? text(point["name"]),
    url: publicUrl(code),
    sender: text(sender?.["name"]),
    weightKg: num(raw["weight"]),
    history: history(asArray2(raw["events"]).filter(isObject2), "eventDate", "code", "eventText"),
    // Addresses and the access point's location stay out of what is stored.
    raw: Object.fromEntries(RAW_FIELDS.filter((key) => key in raw).map((key) => [key, raw[key]]))
  });
}
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code");
  return trackEach2(barcodes, { plausible: PLAUSIBLE }, async (code) => {
    const raw = await lookUp(context.http, code);
    return raw === null ? null : trackingSnapshot(raw, code, report);
  });
}
function direction(raw) {
  const discriminator = (text(raw["discriminator"]) ?? "").toLowerCase();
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
    const list = Array.isArray(payload) ? payload : asArray2(asObject2(payload)["items"]);
    return list.filter(isObject2);
  } catch (error) {
    if (error instanceof SignInRejectedError || error instanceof RateLimitedError2 || !(error instanceof TransientError)) {
      throw error;
    }
    return [];
  }
}
function accountSnapshot(raw, timeline, report) {
  const number = text(raw["number"]);
  if (number === null) {
    return null;
  }
  const code = text(raw["lastShipmentEvent"]);
  const status = mapPpl(code)?.status ?? null;
  if (code !== null && status === null) {
    report(code);
  }
  const entries = history(timeline, "createdAt", "event", "message");
  const delivered = status === "delivered";
  const way = direction(raw);
  const point = asObject2(raw["toDeliveryPoint"]);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: number,
    direction: way,
    status,
    rawStatus: code,
    delivered,
    deliveredAt: delivered ? entries.find((event) => event.status === "delivered")?.at ?? null : null,
    pickup: status === "at_pickup_point",
    pickupPoint: text(point["name"]),
    url: publicUrl(number),
    sender: way === "receiving" ? text(raw["sender"]) : null,
    receiver: way === "sending" ? text(raw["recipient"]) : null,
    history: entries,
    raw: { lastShipmentEvent: code, discriminator: raw["discriminator"] ?? null }
  });
}
var DETAIL_LIMIT = 25;
async function fetchAccount(context) {
  const secret = context.secret;
  if (secret === null) {
    throw new SignInRejectedError("The mojePPL account needs a sign-in.");
  }
  const account = new PplAccount({ ...context, secret });
  const report = unknownReporter2(context, "status_code");
  try {
    const envelope = readObject(
      await account.get("/api/v2/me/shipments?shipment_type=ALL"),
      "PPL shipments"
    );
    const items = envelope["items"];
    if (!Array.isArray(items)) {
      throw new UnexpectedResponseError("PPL's shipment list has no items.");
    }
    let complete = !mayHaveMorePages2(envelope, items.length);
    const snapshots = [];
    for (const [index, raw] of items.filter(isObject2).entries()) {
      const id = text(raw["id"]);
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
var pplCz = defineCarrier2({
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
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/ppl_cz/index.ts must export one provider");
}
var ppl_cz_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  ppl_cz_entry_default as default
};
