// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/postnl/index.ts
var postnl_exports = {};
__export(postnl_exports, {
  postnl: () => postnl
});
import { z as z3 } from "zod";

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
var carrierKey2 = server.carrierKey;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var num = server.num;
var objects2 = server.objects;
var pastedRedirect2 = server.pastedRedirect;
var readObject = server.readObject;
var rulesStatus2 = server.rulesStatus;
var snapshot2 = server.snapshot;
var text = server.text;

// providers/postnl/auth.ts
import { createHash as createHash2, randomBytes } from "node:crypto";
import { z as z2 } from "zod";
var STRINGS = { numbers: false };
var DECIMAL = { decimalComma: true };
var LOGIN_HOST = "login.postnl.nl";
var base = () => `https://${LOGIN_HOST}/${carrierKey2("postnl", "tenant_id")}/login`;
var clientId = () => carrierKey2("postnl", "client_id");
var REDIRECT_URI = "https://www.postnl.nl/";
var SCOPE = "openid poa-profiles-api offline_access";
var DEFAULT_LIFETIME_S = 300;
var MARGIN_MS = 6e4;
var signInStateSchema = z2.object({ verifier: z2.string(), state: z2.string() });
function startSignIn() {
  const verifier = randomBytes(48).toString("base64url");
  const state = randomBytes(24).toString("base64url");
  const url = new URL(`${base()}/authorize`);
  url.search = new URLSearchParams({
    client_id: clientId(),
    response_type: "code",
    scope: SCOPE,
    redirect_uri: REDIRECT_URI,
    state,
    nonce: randomBytes(24).toString("base64url"),
    code_challenge: createHash2("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256"
  }).toString();
  return { url: url.toString(), state: { verifier, state } };
}
async function postToken(http, form) {
  const response = await http.request(new URL(`${base()}/token`), {
    method: "POST",
    redirect: "manual",
    headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId(), ...form })
  });
  let payload;
  try {
    payload = response.json();
  } catch {
    throw new UnexpectedResponseError(
      `PostNL sign-in answered HTTP ${response.status} without JSON.`
    );
  }
  const body = isObject2(payload) ? payload : {};
  const accessToken = text(body["access_token"], STRINGS);
  if (response.status === 200 && accessToken !== null) {
    return {
      accessToken,
      refreshToken: text(body["refresh_token"], STRINGS),
      lifetimeMs: (num(body["expires_in"], DECIMAL) ?? DEFAULT_LIFETIME_S) * 1e3
    };
  }
  const error = text(body["error"], STRINGS);
  if ((response.status === 400 || response.status === 401) && error === "invalid_grant") {
    throw new SignInRejectedError("PostNL no longer accepts this sign-in; sign in again.");
  }
  throw new TransientError(
    `PostNL sign-in answered HTTP ${response.status} (${error ?? "no error"}).`
  );
}
async function finishSignIn(http, rawState, pasted) {
  const expected = signInStateSchema.parse(rawState);
  let url;
  try {
    url = new URL(pasted.trim());
  } catch {
    throw new SignInRejectedError("Paste the full address the browser ended on.");
  }
  const code = url.searchParams.get("code");
  if (url.origin + url.pathname !== REDIRECT_URI || url.searchParams.get("state") !== expected.state || code === null) {
    throw new SignInRejectedError("The pasted address does not belong to this sign-in.");
  }
  const tokens = await postToken(http, {
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: expected.verifier
  });
  if (tokens.refreshToken === null) {
    throw new SignInRejectedError("PostNL did not grant offline access.");
  }
  return { refreshToken: tokens.refreshToken };
}
var storedSchema = z2.object({
  refreshToken: z2.string(),
  accessToken: z2.string().nullable(),
  expiresAt: z2.number()
});
var PostnlSession = class {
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
  /** Bound to the refresh token signed in with. */
  #session;
  #stored;
  #renewed = false;
  async accessToken() {
    const { accessToken, expiresAt } = this.#stored;
    if (accessToken !== null && expiresAt - MARGIN_MS > this.deps.clock.now().getTime()) {
      return accessToken;
    }
    return this.renew();
  }
  /**
   * Refreshes now, at most once per run: a token renewed this run (for its age, or after a
   * refusal) that PostNL refuses again means the sign-in itself is gone.
   */
  async renew() {
    if (this.#renewed) {
      throw new SignInRejectedError("PostNL refused a freshly renewed session.");
    }
    this.#renewed = true;
    const tokens = await postToken(this.deps.http, {
      grant_type: "refresh_token",
      refresh_token: this.#stored.refreshToken
    });
    this.#stored = {
      refreshToken: tokens.refreshToken ?? this.#stored.refreshToken,
      accessToken: tokens.accessToken,
      expiresAt: this.deps.clock.now().getTime() + tokens.lifetimeMs
    };
    await this.#session.save(this.#stored);
    return tokens.accessToken;
  }
};

// providers/postnl/status.ts
var CARRIER_ID = "postnl";
function observationStatus(code) {
  const status = rulesStatus2(CARRIER_ID, { code })?.status ?? null;
  return status === "unknown" ? null : status;
}
function isMetaCode(code) {
  return rulesStatus2(CARRIER_ID, { code })?.status === "unknown";
}
function phaseStatus(message) {
  const folded = message.toLowerCase().replace(/-/g, " ");
  return rulesStatus2(CARRIER_ID, { text: folded })?.status ?? null;
}

// providers/postnl/parcel.ts
var CARRIER_ID2 = "postnl";
var STRINGS2 = { numbers: false };
var DECIMAL2 = { decimalComma: true };
var INSTANT = { naive: "utc", epoch: "ms" };
function walk(observations) {
  const ordered = observations.map((entry) => ({ entry, at: isoTime2(entry["observationDate"], INSTANT) })).filter((item) => item.at !== null).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  let stage = "registered";
  let recognised = false;
  let deliveredAt = null;
  const unknownCodes = [];
  const history = [];
  for (const { entry, at } of ordered) {
    const code = text(entry["observationCode"], STRINGS2) ?? "";
    let status = observationStatus(code);
    if (status !== null) {
      stage = status;
      recognised = true;
      deliveredAt = status === "delivered" ? at : deliveredAt;
    } else if (isMetaCode(code)) {
      status = stage;
      recognised = true;
    } else if (code !== "") {
      unknownCodes.push(code);
    }
    const description = text(entry["description"], STRINGS2) ?? code;
    if (description !== "") {
      history.push({ at, status, rawStatus: description, location: null });
    }
  }
  return {
    history: history.reverse(),
    stage: recognised ? stage : null,
    deliveredAt,
    unknownCodes
  };
}
var observationsOf = (colli2) => {
  const all = objects2(asObject2(colli2["analyticsInfo"])["allObservations"]);
  return all.length > 0 ? all : objects2(colli2["observations"]);
};
function plannedWindow(shipment, colli2) {
  const route = asObject2(colli2["routeInformation"]);
  const eta = asObject2(colli2["eta"]);
  if (Object.keys(route).length > 0) {
    const window = asObject2(route["plannedDeliveryTimeWindow"]);
    const from = isoTime2(window["startDateTime"], INSTANT);
    const to = isoTime2(window["endDateTime"], INSTANT);
    const expected = isoTime2(route["expectedDeliveryTime"], INSTANT);
    const inside = expected !== null && from !== null && to !== null && Date.parse(from) <= Date.parse(expected) && Date.parse(expected) <= Date.parse(to);
    return { from: inside ? expected : from, to };
  }
  if (Object.keys(eta).length > 0) {
    return { from: isoTime2(eta["start"], INSTANT), to: isoTime2(eta["end"], INSTANT) };
  }
  return {
    from: isoTime2(shipment["deliveryWindowFrom"], INSTANT),
    to: isoTime2(shipment["deliveryWindowTo"], INSTANT)
  };
}
function postnlLink(value) {
  const url = value === null ? null : URL.parse(value);
  return url !== null && url.protocol === "https:" && (url.hostname === "postnl.nl" || url.hostname.endsWith(".postnl.nl")) ? url.toString() : null;
}
function shipmentSnapshot(input, report) {
  const { shipment, colli: colli2 } = input;
  const details = colli2 ?? {};
  const walked = walk(observationsOf(details));
  for (const code of walked.unknownCodes) {
    report("observation_code", code);
  }
  const phase = text(asObject2(details["statusPhase"])["message"], STRINGS2);
  let status = walked.stage ?? (phase === null ? null : phaseStatus(phase));
  if (walked.stage === null && phase !== null && status === null) {
    report("status_text", phase);
  }
  if (shipment["delivered"] === true) {
    status = "delivered";
  }
  const delivered = status === "delivered";
  const window = delivered ? { from: null, to: null } : plannedWindow(shipment, details);
  const dimensions = asObject2(asObject2(details["details"])["dimensions"]);
  const grams = num(dimensions["weight"], DECIMAL2);
  const receiverTitle = text(shipment["receiverTitle"], STRINGS2);
  return snapshot2({
    carrier: CARRIER_ID2,
    trackingNumber: text(shipment["barcode"], STRINGS2) ?? "",
    direction: input.direction,
    status,
    rawStatus: phase ?? (delivered ? "Pakket is bezorgd" : null),
    delivered,
    deliveredAt: delivered ? isoTime2(shipment["deliveredTimeStamp"], INSTANT) ?? walked.deliveredAt : null,
    expectedFrom: window.from,
    expectedTo: window.to,
    pickup: shipment["deliveryAddressType"] === "ServicePoint",
    url: postnlLink(text(shipment["detailsUrl"], STRINGS2)),
    sender: text(shipment["title"], STRINGS2),
    receiver: text(asObject2(asObject2(details["recipient"])["names"])["personName"], STRINGS2) ?? receiverTitle,
    weightKg: weightKg(grams, "g"),
    history: walked.history,
    externalRef: text(shipment["key"], STRINGS2),
    raw: { shipment, colli: colli2 }
  });
}

// providers/postnl/index.ts
var API_HOST = "jouw.postnl.nl";
var STRINGS3 = { numbers: false };
var DETAIL_LIMIT = 25;
var SHIPMENTS_QUERY = `query {
  trackedShipments {
    receiverShipments { ...shipment }
    senderShipments { ...shipment }
  }
}
fragment shipment on TrackedShipmentResultType {
  key creationDateTime title barcode delivered deliveredTimeStamp deliveryWindowFrom
  deliveryWindowTo deliveryWindowType detailsUrl shipmentType receiverTitle deliveryAddressType
}`;
var configSchema = z3.object({});
var secretSchema = z3.object({ refreshToken: z3.string().min(1).meta({ title: "Refresh token" }) }).nullable();
async function signed(context, session, url, body) {
  const send = async (token) => context.http.request(url, {
    method: body === void 0 ? "GET" : "POST",
    redirect: "manual",
    headers: {
      accept: "application/json",
      authorization: `Bearer ${token}`,
      ...body === void 0 ? {} : { "content-type": "application/json" }
    },
    ...body === void 0 ? {} : { body }
  });
  let response = await send(await session.accessToken());
  if (response.status === 401) {
    response = await send(await session.renew());
    if (response.status === 401) {
      throw new SignInRejectedError("PostNL refuses a freshly refreshed sign-in.");
    }
  }
  return response;
}
async function shipments(context, session) {
  const url = new URL(`https://${API_HOST}/account/api/graphql`);
  const response = await signed(context, session, url, JSON.stringify({ query: SHIPMENTS_QUERY }));
  if (response.status !== 200) {
    throw new TransientError(`PostNL's account answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "PostNL's account");
  const tracked = asObject2(payload["data"])["trackedShipments"];
  if (!isObject2(tracked)) {
    throw new UnexpectedResponseError("PostNL's account answered without a shipment list.");
  }
  return tracked;
}
async function colli(context, session, shipment) {
  const key = text(shipment["key"], STRINGS3);
  const barcode = text(shipment["barcode"], STRINGS3);
  if (key === null || barcode === null) {
    return null;
  }
  const url = new URL(
    `https://${API_HOST}/track-and-trace/api/trackAndTrace/${encodeURIComponent(key)}`
  );
  url.searchParams.set("language", "nl");
  const response = await signed(context, session, url);
  if (response.status === 404) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`PostNL track & trace answered HTTP ${response.status}.`);
  }
  const found = asObject2(readObject(response, "PostNL track & trace")["colli"])[barcode];
  return isObject2(found) ? found : null;
}
async function fetchAccount(context) {
  if (context.secret === null) {
    throw new SignInRejectedError("Sign in to your PostNL account first.");
  }
  const session = new PostnlSession(context, context.secret.refreshToken);
  const tracked = await shipments(context, session);
  if (!Array.isArray(tracked["receiverShipments"]) && !Array.isArray(tracked["senderShipments"])) {
    throw new UnexpectedResponseError("PostNL answered without its shipment lists.");
  }
  const report = (kind, key) => {
    context.reportUnknown(kind, key);
  };
  const snapshots = [];
  let details = 0;
  const lists = [
    ["receiverShipments", "receiving"],
    ["senderShipments", "sending"]
  ];
  for (const [list, direction] of lists) {
    for (const shipment of objects2(tracked[list])) {
      if (text(shipment["barcode"], STRINGS3) === null) {
        continue;
      }
      const wantDetail = shipment["delivered"] !== true && details < DETAIL_LIMIT;
      details += wantDetail ? 1 : 0;
      const found = wantDetail ? await colli(context, session, shipment) : null;
      snapshots.push(shipmentSnapshot({ shipment, direction, colli: found }, report));
    }
  }
  return { snapshots, complete: true };
}
var postnl = defineCarrier2({
  id: CARRIER_ID2,
  configSchema,
  secretSchema,
  signIn: pastedRedirect2({
    start: () => Promise.resolve(startSignIn()),
    finish: (context, state, pasted) => finishSignIn(context.http, state, pasted)
  }),
  http: {
    limits: {
      [API_HOST]: { intervalMs: 4e3, burst: 2 },
      [LOGIN_HOST]: { intervalMs: 3e4, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount
});

// postnl.entry.ts
var values = Object.values(postnl_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/postnl/index.ts must export one provider");
}
var postnl_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  postnl_entry_default as default
};
