// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/posten_bring/index.ts
var posten_bring_exports = {};
__export(posten_bring_exports, {
  postenBring: () => postenBring
});
import { randomBytes } from "node:crypto";
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:kit/oauth.ts
import { createHash } from "node:crypto";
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

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var defineCarrier2 = server.defineCarrier;
var epoch = server.epoch;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var num = server.num;
var parseJsonBody2 = server.parseJsonBody;
var pastedRedirect2 = server.pastedRedirect;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var unknownReporter2 = server.unknownReporter;

// providers/posten_bring/index.ts
var CARRIER_ID = "posten_bring";
var API_HOST = "api.posten.no";
var MARGIN_MS = 3e5;
var LOOKBACK_DAYS = 30;
var MAX_PAGES = 25;
var HISTORY_LIMIT = 20;
var BRANDS = {
  posten: { host: "id.posten.no", redirect: "posten://login" },
  bring: { host: "login.bring.com", redirect: "bring://login" }
};
var configSchema = z2.looseObject({
  brand: z2.enum(["posten", "bring"]).default("bring").meta({ title: "Brand" })
});
var secretSchema = z2.object({ refreshToken: z2.string().min(1).meta({ title: "Refresh token" }) });
function clientAuth(brand) {
  const pair = `${carrierKey2(CARRIER_ID, `${brand}_client_id`)}:${carrierKey2(CARRIER_ID, `${brand}_client_secret`)}`;
  return `Basic ${Buffer.from(pair).toString("base64")}`;
}
async function postToken(http, brand, form) {
  const response = await http.request(
    new URL(`https://${BRANDS[brand].host}/api/oauth/accesstoken`),
    {
      method: "POST",
      headers: { accept: "application/json", authorization: clientAuth(brand) },
      body: new URLSearchParams(form)
    }
  );
  const body = asObject2(parseJsonBody2(response.body));
  const error = text(body["error"]);
  if ([400, 401, 403].includes(response.status) && (error === "invalid_grant" || error === "invalid_client" || error === "unauthorized_client")) {
    throw new SignInRejectedError(`Posten Bring refused the sign-in (${error}).`);
  }
  if (response.status !== 200) {
    throw new TransientError(`Posten Bring's token endpoint answered HTTP ${response.status}.`);
  }
  const access = text(body["access_token"]);
  if (access === null) {
    throw new UnexpectedResponseError("Posten Bring's token answer has no access token.");
  }
  return {
    access,
    refresh: text(body["refresh_token"]),
    lifetimeMs: (num(body["expires_in"]) ?? 3600) * 1e3
  };
}
var signInState = z2.object({ state: z2.string(), brand: z2.enum(["posten", "bring"]) });
var signIn = pastedRedirect2({
  message: "Open the address and sign in. The browser then tries to open the app; copy that posten:// or bring:// address (from the address bar or the developer tools) and paste it.",
  start: (context) => {
    const brand = context.config.brand;
    const state = randomBytes(24).toString("base64url");
    const url = new URL(`https://${BRANDS[brand].host}/api/oauth/authorizations/new`);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: carrierKey2(CARRIER_ID, `${brand}_client_id`),
      redirect_uri: BRANDS[brand].redirect,
      state,
      lang: "en",
      is_app: "true",
      brand
    }).toString();
    return Promise.resolve({ url: url.toString(), state: { state, brand } });
  },
  finish: async (context, raw, pasted) => {
    const expected = signInState.parse(raw);
    const redirect = BRANDS[expected.brand].redirect;
    const trimmed = pasted.trim();
    const url = URL.canParse(trimmed) ? new URL(trimmed) : null;
    if (url === null || !trimmed.startsWith(redirect)) {
      throw new SignInRejectedError(`The pasted address does not start with ${redirect}.`);
    }
    const code = url.searchParams.get("code");
    if (code === null || url.searchParams.get("state") !== expected.state) {
      throw new SignInRejectedError("The pasted address does not belong to this sign-in.");
    }
    const tokens = await postToken(context.http, expected.brand, {
      grant_type: "authorization_code",
      code,
      redirect_uri: redirect,
      response_type: "code"
    });
    if (tokens.refresh === null) {
      throw new UnexpectedResponseError("Posten Bring gave no refresh token.");
    }
    return { refreshToken: tokens.refresh };
  }
});
var storedSchema = z2.object({
  refreshToken: z2.string().min(1),
  accessToken: z2.string().nullable(),
  expiresAt: z2.number()
});
var Session = class {
  constructor(context) {
    this.context = context;
    const signedInWith = context.secret.refreshToken;
    this.#session = new BoundSession(context.session, storedSchema, signedInWith);
    this.#stored = this.#session.load() ?? {
      refreshToken: signedInWith,
      accessToken: null,
      expiresAt: 0
    };
  }
  context;
  #session;
  #stored;
  async #renew() {
    const tokens = await postToken(this.context.http, this.context.config.brand, {
      grant_type: "refresh_token",
      refresh_token: this.#stored.refreshToken
    });
    this.#stored = {
      ...this.#stored,
      refreshToken: tokens.refresh ?? this.#stored.refreshToken,
      accessToken: tokens.access,
      expiresAt: this.context.clock.now().getTime() + tokens.lifetimeMs
    };
    await this.#session.save(this.#stored);
    return tokens.access;
  }
  async inbox(body) {
    const send = async (token) => this.context.http.request(new URL(`https://${API_HOST}/parcel-api/v1/parcel`), {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: `Bearer ${token}`
      },
      body: JSON.stringify(body)
    });
    const { accessToken, expiresAt } = this.#stored;
    const fresh = accessToken !== null && this.context.clock.now().getTime() < expiresAt - MARGIN_MS;
    let response = await send(fresh ? accessToken : await this.#renew());
    if (response.status === 401 || response.status === 403) {
      response = await send(await this.#renew());
    }
    if (response.status !== 200) {
      throw new TransientError(`Posten Bring's inbox answered HTTP ${response.status}.`);
    }
    const payload = parseJsonBody2(response.body);
    if (!isObject2(payload)) {
      throw new UnexpectedResponseError("Posten Bring's inbox answered without a JSON object.");
    }
    return payload;
  }
};
var when = (value) => isoTime2(value, { naive: "utc", epoch: "ms" });
var eventStatus = (event) => {
  const type = text(event["type"])?.toLowerCase() ?? null;
  return type === null ? null : ruleStatus2(CARRIER_ID, `event:${type}`);
};
function latestConclusive(events, wanted) {
  let best = null;
  for (const event of events) {
    const concludes = eventStatus(event);
    if (concludes !== null && (wanted === void 0 || concludes === wanted) && when(event["date"]) !== null && (best === null || epoch(when(event["date"])) >= epoch(when(best["date"])))) {
      best = event;
    }
  }
  return best;
}
function statusOf(raw, events, report) {
  const status = text(raw["status"])?.toLowerCase() ?? null;
  if (status !== "archived" && status !== "archived_by_user") {
    return ruleStatus2(CARRIER_ID, status, report);
  }
  const conclusive = latestConclusive(events);
  return conclusive === null ? null : eventStatus(conclusive);
}
function window(raw) {
  const time = asObject2(asObject2(raw["delivery"])["deliveryTime"]);
  const range = asObject2(time["deliveryWindow"]);
  const start = when(range["start"]);
  const end = when(range["end"]);
  return start !== null || end !== null ? { expectedFrom: start, expectedTo: end } : { expectedFrom: when(time["date"]), expectedTo: null };
}
function toSnapshot(raw, report) {
  const number = text(raw["parcelNumber"]);
  if (number === null) {
    return null;
  }
  const events = asArray2(raw["events"]).filter(isObject2);
  const status = statusOf(raw, events, report);
  const delivered = status === "delivered";
  const pickup = status === "at_pickup_point";
  const history = newestFirst2(
    events.flatMap((event) => {
      const at = when(event["date"]);
      const rawStatus = text(event["description"]) ?? text(event["type"]);
      return at === null || rawStatus === null ? [] : [{ at, rawStatus, status: null, location: null }];
    })
  ).slice(0, HISTORY_LIMIT);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: number,
    direction: text(raw["direction"])?.toLowerCase() === "send" ? "sending" : "receiving",
    status,
    rawStatus: text(raw["status"]),
    delivered,
    deliveredAt: delivered ? when(latestConclusive(events, "delivered")?.["date"]) : null,
    ...delivered ? {} : window(raw),
    pickup,
    pickupPoint: pickup ? text(asObject2(raw["pickupPoint"])["name"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID, number),
    sender: text(asObject2(raw["sender"])["name"]),
    receiver: text(asObject2(raw["recipient"])["name"]),
    weightKg: num(raw["weightInKg"]),
    history,
    raw
  });
}
async function fetchAccount(context) {
  const session = new Session(context);
  const since = new Date(context.clock.now().getTime() - LOOKBACK_DAYS * 864e5).toISOString().replace(/\.\d{3}Z$/, "Z");
  const parcels = /* @__PURE__ */ new Map();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const envelope = await session.inbox({ lastUpdated: since, exclude: [...parcels.keys()] });
    let added = 0;
    for (const parcel of asArray2(envelope["parcels"]).filter(isObject2)) {
      const number = text(parcel["parcelNumber"]);
      if (number !== null) {
        added += parcels.has(number) ? 0 : 1;
        parcels.set(number, parcel);
      }
    }
    const remaining = num(envelope["remainingCount"]) ?? 0;
    if (remaining <= 0) {
      break;
    }
    if (added === 0) {
      context.logger.warn({ remaining }, "Posten Bring's inbox stopped advancing.");
      break;
    }
  }
  const report = unknownReporter2(context, "status");
  const snapshots = [...parcels.values()].map((raw) => toSnapshot(raw, report)).filter((parcel) => parcel !== null);
  return { snapshots, complete: false };
}
var postenBring = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn,
  http: {
    limits: {
      [API_HOST]: { intervalMs: 5e3, burst: 2 },
      "id.posten.no": { intervalMs: 1e4, burst: 2 },
      "login.bring.com": { intervalMs: 1e4, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount
});

// posten_bring.entry.ts
var values = Object.values(posten_bring_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/posten_bring/index.ts must export one provider");
}
var posten_bring_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  posten_bring_entry_default as default
};
