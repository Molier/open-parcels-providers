// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/dao/index.ts
var dao_exports = {};
__export(dao_exports, {
  dao: () => dao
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

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var defineCarrier2 = server.defineCarrier;
var isOAuthRefusal = server.isOAuthRefusal;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var mayHaveMorePages2 = server.mayHaveMorePages;
var newestFirst2 = server.newestFirst;
var num = server.num;
var objects2 = server.objects;
var pastedRedirect2 = server.pastedRedirect;
var readJson2 = server.readJson;
var readObject = server.readObject;
var ruleFieldsStatus2 = server.ruleFieldsStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var unknownReporter2 = server.unknownReporter;

// providers/dao/normalize.ts
var CARRIER_ID = "dao";
var ZONE = "Europe/Copenhagen";
var isoTime3 = (value, zone) => isoTime2(value, { naive: { zone }, epoch: "auto", epochStrings: true });
var isKnown = (fields) => ruleFieldsStatus2(CARRIER_ID, fields) !== null;
function mapStatus2(type, code, hasPickupPoint) {
  if (type === null) {
    return null;
  }
  const status = ruleFieldsStatus2(CARRIER_ID, {
    statusType: type,
    ...code === null ? {} : { statusCode: String(code) },
    pickupPoint: hasPickupPoint ? "yes" : "no"
  });
  return status === "unknown" ? null : status;
}
function readStatus(block, reports) {
  const status = asObject2(block);
  const type = text(status["statusType"]);
  const code = num(status["statusCode"]);
  if (type !== null && !isKnown({ statusType: type })) {
    reports.type(type);
  }
  if (code !== null && !isKnown({ statusCode: String(code) })) {
    reports.code(String(code));
  }
  return { type, code };
}
function history(events, hasPickupPoint, reports) {
  const result = [];
  for (const event of objects2(events)) {
    const at = isoTime3(event["timestamp"], ZONE);
    const { type, code } = readStatus(event["status"], reports);
    const rawStatus = text(asObject2(event["status"])["statusText"]) ?? (code === null ? null : String(code));
    if (at !== null && rawStatus !== null) {
      result.push({ at, rawStatus, status: mapStatus2(type, code, hasPickupPoint), location: null });
    }
  }
  return newestFirst2(result);
}
function toSnapshot(raw, extras, reports) {
  const barcode = text(raw["trackingId"]);
  if (barcode === null) {
    return null;
  }
  const last = asObject2(raw["lastEvent"]);
  const hasPickupPoint = text(asObject2(raw["delivery"])["pickupPointId"]) !== null;
  const { type, code } = readStatus(last["status"], reports);
  const status = mapStatus2(type, code, hasPickupPoint);
  const bound = text(raw["bound"])?.toUpperCase();
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    direction: bound === "OUT" ? "sending" : "receiving",
    status,
    rawStatus: text(asObject2(last["status"])["statusText"]) ?? (code === null ? null : String(code)),
    deliveredAt: status === "delivered" ? isoTime3(last["timestamp"], ZONE) : null,
    pickup: status === "at_pickup_point",
    pickupPoint: extras.pickupPointName,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    sender: text(asObject2(raw["sender"])["name"]),
    receiver: text(asObject2(raw["receiver"])["name"]),
    history: history(extras.events, hasPickupPoint, reports),
    raw
  });
}

// providers/dao/session.ts
import { createHash as createHash2, randomBytes } from "node:crypto";
import { z as z2 } from "zod";
var AUTH_HOST = "auth.dao.as";
var API_HOST = "apiv2.dao.as";
var REALM = `https://${AUTH_HOST}/realms/consumers/protocol/openid-connect`;
var clientId = () => carrierKey2("dao", "client_id");
var REDIRECT_URI = "daoapp://auth-callback";
var DEFAULT_LIFETIME_S = 300;
var MARGIN_MS = 12e4;
var base64Url = (bytes) => bytes.toString("base64url");
var signInStateSchema = z2.object({ verifier: z2.string(), state: z2.string() });
function startSignIn() {
  const verifier = base64Url(randomBytes(48));
  const state = base64Url(randomBytes(24));
  const url = new URL(`${REALM}/auth`);
  url.search = new URLSearchParams({
    client_id: clientId(),
    response_type: "code",
    redirect_uri: REDIRECT_URI,
    scope: "openid profile email",
    state,
    code_challenge: base64Url(createHash2("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    ui_locales: "da"
  }).toString();
  return { url: url.toString(), state: { verifier, state } };
}
async function postToken(http, form) {
  const tokens = await oauthToken(http, new URL(`${REALM}/token`), {
    carrier: "DAO's token endpoint",
    grant: { client_id: clientId(), ...form },
    refusedMessage: "DAO refused the sign-in."
  });
  if (tokens.refreshToken === null) {
    throw new UnexpectedResponseError("DAO's token response is missing a token.");
  }
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    lifetimeMs: tokens.expiresInMs ?? DEFAULT_LIFETIME_S * 1e3
  };
}
async function finishSignIn(http, rawState, pasted) {
  const expected = signInStateSchema.parse(rawState);
  let url;
  try {
    url = new URL(pasted.trim());
  } catch {
    throw new SignInRejectedError("The pasted text is not an address.");
  }
  const code = url.searchParams.get("code");
  if (url.searchParams.get("state") !== expected.state || code === null) {
    throw new SignInRejectedError("The pasted address does not belong to this sign-in.");
  }
  const tokens = await postToken(http, {
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: expected.verifier
  });
  return { refreshToken: tokens.refreshToken };
}
var storedSchema = z2.object({
  refreshToken: z2.string().min(1),
  accessToken: z2.string().nullable(),
  expiresAt: z2.number()
});
var DaoSession = class {
  constructor(deps, signedInWith) {
    this.deps = deps;
    this.#session = new BoundSession(deps.session, storedSchema, signedInWith);
    this.#stored = this.#session.load() ?? {
      refreshToken: signedInWith,
      accessToken: null,
      expiresAt: 0
    };
  }
  deps;
  /** Bound to the refresh token signed in with: a new sign-in starts from that one. */
  #session;
  #stored;
  #renewed = false;
  /** Renews the bearer at most once per run, across every `get()` of the run. */
  async #renew() {
    if (this.#renewed) {
      throw new SignInRejectedError("DAO refused a freshly renewed session.");
    }
    this.#renewed = true;
    const tokens = await postToken(this.deps.http, {
      grant_type: "refresh_token",
      refresh_token: this.#stored.refreshToken
    });
    this.#stored = {
      ...this.#stored,
      refreshToken: tokens.refreshToken,
      accessToken: tokens.accessToken,
      expiresAt: this.deps.clock.now().getTime() + tokens.lifetimeMs
    };
    await this.#session.save(this.#stored);
    return tokens.accessToken;
  }
  async #bearer() {
    const { accessToken, expiresAt } = this.#stored;
    return accessToken !== null && this.deps.clock.now().getTime() < expiresAt - MARGIN_MS ? accessToken : this.#renew();
  }
  /** One authenticated GET; anything but 200 after at most one renewal is an error. */
  async get(path, query = {}) {
    const url = new URL(`https://${API_HOST}${path}`);
    url.search = new URLSearchParams(query).toString();
    const send = async (token) => this.deps.http.request(url, {
      headers: { accept: "application/json", authorization: `Bearer ${token}` }
    });
    let response = await send(await this.#bearer());
    if (response.status === 401) {
      response = await send(await this.#renew());
      if (response.status === 401) {
        throw new SignInRejectedError("DAO refused a freshly renewed session.");
      }
    }
    if (response.status !== 200) {
      throw new TransientError(`DAO ${path} answered HTTP ${response.status}.`);
    }
    return response;
  }
};

// providers/dao/index.ts
var TRACKING = "/consumer/shipment/tracking/v1/tracking";
var PICKUP_POINTS = "/consumer/shipment/pickup-point/v1/pickup-points";
var EXTRA_LOOKUPS = 15;
var configSchema = z3.object({
  /** Language of DAO's status texts: Danish or English. */
  language: z3.enum(["da", "en"]).default("da").meta({ title: "Language" })
});
var secretSchema = z3.object({ refreshToken: z3.string().min(1).meta({ title: "Refresh token" }) });
function unwrap(payload, keys) {
  if (!isObject2(payload)) {
    return payload;
  }
  const key = keys.find((name) => payload[name] !== void 0);
  return key === void 0 ? payload : payload[key];
}
async function list(session, language) {
  const parcels = [];
  let complete = true;
  for (const bound of ["IN", "OUT"]) {
    const response = await session.get(TRACKING, { bound, archived: "FALSE", lang: language });
    const envelope = readJson2(response, "DAO's parcel list");
    const items = unwrap(envelope, ["items", "data"]);
    if (!Array.isArray(items)) {
      throw new UnexpectedResponseError("DAO's parcel list is not a list.");
    }
    complete &&= !mayHaveMorePages2(envelope, items.length);
    parcels.push(...items.filter(isObject2).map((item) => ({ bound, ...item })));
  }
  return { parcels, complete };
}
async function object(session, path, query) {
  const found = unwrap(readJson2(await session.get(path, query), `DAO ${path}`), ["data", "item"]);
  if (!isObject2(found)) {
    throw new UnexpectedResponseError("DAO answered without an object.");
  }
  return found;
}
var isActive = (raw) => {
  const type = text(asObject2(asObject2(raw["lastEvent"])["status"])["statusType"]);
  return type !== "STATUS_OK";
};
async function enrich(context, session, parcels) {
  const extras = /* @__PURE__ */ new Map();
  const names = /* @__PURE__ */ new Map();
  let budget = EXTRA_LOOKUPS;
  const ordered = [...parcels.filter(isActive), ...parcels.filter((raw) => !isActive(raw))];
  for (const raw of ordered) {
    const id = text(raw["trackingId"]);
    const pickupId = text(asObject2(raw["delivery"])["pickupPointId"]);
    let events = null;
    try {
      if (id !== null && isActive(raw) && budget > 0) {
        budget -= 1;
        events = (await object(session, `${TRACKING}/${encodeURIComponent(id)}`, {
          lang: context.config.language
        }))["events"];
      }
      if (pickupId !== null && !names.has(pickupId) && budget > 0) {
        budget -= 1;
        names.set(
          pickupId,
          text(
            (await object(session, `${PICKUP_POINTS}/${encodeURIComponent(pickupId)}`, {}))["name"]
          )
        );
      }
    } catch (error) {
      if (!(error instanceof TransientError) || error instanceof UnexpectedResponseError) {
        throw error;
      }
      context.logger.debug({ error: error.name }, "A DAO detail lookup failed.");
    }
    extras.set(raw, {
      events,
      pickupPointName: pickupId === null ? null : names.get(pickupId) ?? null
    });
  }
  return extras;
}
async function fetchAccount(context) {
  const session = new DaoSession(context, context.secret.refreshToken);
  const { parcels, complete } = await list(session, context.config.language);
  const extras = await enrich(context, session, parcels);
  const reports = {
    type: unknownReporter2(context, "status_type"),
    code: unknownReporter2(context, "status_code")
  };
  const snapshots = parcels.map(
    (raw) => toSnapshot(raw, extras.get(raw) ?? { events: null, pickupPointName: null }, reports)
  ).filter((parcel) => parcel !== null);
  return { snapshots, complete: complete && snapshots.length === parcels.length };
}
var dao = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: pastedRedirect2({
    start: () => Promise.resolve(startSignIn()),
    finish: (context, state, pasted) => finishSignIn(context.http, state, pasted)
  }),
  http: {
    limits: {
      [API_HOST]: { intervalMs: 4e3, burst: 2 },
      [AUTH_HOST]: { intervalMs: 1e4, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount
});

// dao.entry.ts
var values = Object.values(dao_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/dao/index.ts must export one provider");
}
var dao_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  dao_entry_default as default
};
