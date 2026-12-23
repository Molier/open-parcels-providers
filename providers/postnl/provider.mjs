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
import {
  asObject as asObject3,
  defineCarrier,
  pastedRedirect,
  isObject as isObject3,
  objects as objects2,
  readObject as readObject2,
  SignInRejectedError as SignInRejectedError2,
  text as text4,
  TransientError as TransientError3,
  UnexpectedResponseError as UnexpectedResponseError3
} from "open-parcels/provider";

// providers/postnl/config.ts
import { z } from "zod";
import { postcodeSchema } from "open-parcels/provider";
var API_HOST = "jouw.postnl.nl";
var COUNTRIES = ["NL", "BE"];
var postcode = postcodeSchema({ clean: "compact" });
var configSchema = z.looseObject({
  postalCode: postcode.optional().describe("The recipient's postcode; PostNL's tracking needs it with every tracking number.").meta({ title: "Postcode" }),
  country: z.enum(COUNTRIES).optional().meta({ title: "Country" })
});
var secretSchema = z.object({ refreshToken: z.string().min(1).meta({ title: "Refresh token" }) }).nullable();

// providers/postnl/auth.ts
import { createHash, randomBytes } from "node:crypto";
import { z as z2 } from "zod";
import {
  BoundSession,
  carrierKey,
  isObject,
  num,
  SignInRejectedError,
  text,
  TransientError,
  UnexpectedResponseError
} from "open-parcels/provider";
var STRINGS = { numbers: false };
var DECIMAL = { decimalComma: true };
var LOGIN_HOST = "login.postnl.nl";
var base = () => `https://${LOGIN_HOST}/${carrierKey("postnl", "tenant_id")}/login`;
var clientId = () => carrierKey("postnl", "client_id");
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
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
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
  const body = isObject(payload) ? payload : {};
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

// providers/postnl/parcel.ts
import {
  asObject,
  isoTime,
  num as num2,
  objects,
  snapshot,
  text as text2,
  weightKg
} from "open-parcels/provider";

// providers/postnl/status.ts
import { rulesStatus } from "open-parcels/provider";
var CARRIER_ID = "postnl";
function observationStatus(code) {
  const status = rulesStatus(CARRIER_ID, { code })?.status ?? null;
  return status === "unknown" ? null : status;
}
function isMetaCode(code) {
  return rulesStatus(CARRIER_ID, { code })?.status === "unknown";
}
function phaseStatus(message) {
  const folded = message.toLowerCase().replace(/-/g, " ");
  return rulesStatus(CARRIER_ID, { text: folded })?.status ?? null;
}

// providers/postnl/parcel.ts
var CARRIER_ID2 = "postnl";
var STRINGS2 = { numbers: false };
var DECIMAL2 = { decimalComma: true };
var INSTANT = { naive: "utc", epoch: "ms" };
function walk(observations) {
  const ordered = observations.map((entry) => ({ entry, at: isoTime(entry["observationDate"], INSTANT) })).filter((item) => item.at !== null).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  let stage = "registered";
  let recognised = false;
  let deliveredAt = null;
  const unknownCodes = [];
  const history = [];
  for (const { entry, at } of ordered) {
    const code = text2(entry["observationCode"], STRINGS2) ?? "";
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
    const description = text2(entry["description"], STRINGS2) ?? code;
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
  const all = objects(asObject(colli2["analyticsInfo"])["allObservations"]);
  return all.length > 0 ? all : objects(colli2["observations"]);
};
function plannedWindow(shipment, colli2) {
  const route = asObject(colli2["routeInformation"]);
  const eta = asObject(colli2["eta"]);
  if (Object.keys(route).length > 0) {
    const window = asObject(route["plannedDeliveryTimeWindow"]);
    const from = isoTime(window["startDateTime"], INSTANT);
    const to = isoTime(window["endDateTime"], INSTANT);
    const expected = isoTime(route["expectedDeliveryTime"], INSTANT);
    const inside = expected !== null && from !== null && to !== null && Date.parse(from) <= Date.parse(expected) && Date.parse(expected) <= Date.parse(to);
    return { from: inside ? expected : from, to };
  }
  if (Object.keys(eta).length > 0) {
    return { from: isoTime(eta["start"], INSTANT), to: isoTime(eta["end"], INSTANT) };
  }
  return {
    from: isoTime(shipment["deliveryWindowFrom"], INSTANT),
    to: isoTime(shipment["deliveryWindowTo"], INSTANT)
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
  const phase = text2(asObject(details["statusPhase"])["message"], STRINGS2);
  let status = walked.stage ?? (phase === null ? null : phaseStatus(phase));
  if (walked.stage === null && phase !== null && status === null) {
    report("status_text", phase);
  }
  if (shipment["delivered"] === true) {
    status = "delivered";
  }
  const delivered = status === "delivered";
  const window = delivered ? { from: null, to: null } : plannedWindow(shipment, details);
  const dimensions = asObject(asObject(details["details"])["dimensions"]);
  const grams = num2(dimensions["weight"], DECIMAL2);
  const receiverTitle = text2(shipment["receiverTitle"], STRINGS2);
  return snapshot({
    carrier: CARRIER_ID2,
    trackingNumber: text2(shipment["barcode"], STRINGS2) ?? "",
    direction: input.direction,
    status,
    rawStatus: phase ?? (delivered ? "Pakket is bezorgd" : null),
    delivered,
    deliveredAt: delivered ? isoTime(shipment["deliveredTimeStamp"], INSTANT) ?? walked.deliveredAt : null,
    expectedFrom: window.from,
    expectedTo: window.to,
    pickup: shipment["deliveryAddressType"] === "ServicePoint",
    url: postnlLink(text2(shipment["detailsUrl"], STRINGS2)),
    sender: text2(shipment["title"], STRINGS2),
    receiver: text2(asObject(asObject(details["recipient"])["names"])["personName"], STRINGS2) ?? receiverTitle,
    weightKg: weightKg(grams, "g"),
    history: walked.history,
    externalRef: text2(shipment["key"], STRINGS2),
    raw: { shipment, colli: colli2 }
  });
}

// providers/postnl/tracking.ts
import {
  asObject as asObject2,
  InvalidConfigError,
  isObject as isObject2,
  readObject,
  recipientPostcode,
  text as text3,
  trackEach,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError2
} from "open-parcels/provider";
var STRINGS3 = { numbers: false };
var PLAUSIBLE = /^(?=(?:.{13}|.{15})$)3S[A-Z]{1,4}[0-9]+$/;
function deliveryCountry(context) {
  const country = context.config.country ?? COUNTRIES.find((known) => known === context.home?.country);
  if (country === void 0) {
    throw new InvalidConfigError(
      "PostNL's tracking needs the delivery country: set it on the connection, or Home's in Settings.",
      "country_missing"
    );
  }
  return country;
}
async function lookUp(http, barcode, { country, postalCode }) {
  const key = encodeURIComponent(`${barcode}-${country}-${postalCode}`);
  const url = new URL(`https://${API_HOST}/track-and-trace/api/trackAndTrace/${key}`);
  url.searchParams.set("language", "nl");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError2(`PostNL track & trace answered HTTP ${response.status}.`);
  }
  const colli2 = readObject(response, "PostNL track & trace")["colli"];
  if (!isObject2(colli2)) {
    throw new UnexpectedResponseError2("PostNL track & trace answered without its colli.");
  }
  const found = colli2[barcode];
  if (isObject2(found)) {
    return found;
  }
  if (Object.keys(colli2).length > 0) {
    throw new UnexpectedResponseError2("PostNL track & trace answered about another number.");
  }
  return null;
}
function trackingPage(barcode, { country, postalCode }) {
  const url = new URL("https://postnl.nl/tracktrace/");
  url.search = new URLSearchParams({ B: barcode, P: postalCode, D: country, T: "C" }).toString();
  return url.toString();
}
function publicShipment(colli2, barcode, destination) {
  const sender = asObject2(asObject2(colli2["sender"])["names"]);
  return {
    barcode,
    title: text3(sender["companyName"], STRINGS3) ?? text3(sender["personName"], STRINGS3),
    delivered: colli2["isDelivered"] === true,
    deliveryAddressType: colli2["isAtRetailLocation"] === true ? "ServicePoint" : colli2["deliveryAddressType"],
    detailsUrl: trackingPage(barcode, destination)
  };
}
async function track(context, barcodes) {
  const destination = {
    country: deliveryCountry(context),
    postalCode: recipientPostcode(context, context.config.postalCode, "PostNL", postcode)
  };
  const report = (kind, key) => {
    context.reportUnknown(kind, key);
  };
  return await trackEach(barcodes, PLAUSIBLE, async (barcode) => {
    const colli2 = await lookUp(context.http, barcode, destination);
    if (colli2 === null) {
      return null;
    }
    const shipment = publicShipment(colli2, barcode, destination);
    return shipmentSnapshot({ shipment, direction: "receiving", colli: colli2 }, report);
  });
}

// providers/postnl/index.ts
var STRINGS4 = { numbers: false };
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
      throw new SignInRejectedError2("PostNL refuses a freshly refreshed sign-in.");
    }
  }
  return response;
}
async function shipments(context, session) {
  const url = new URL(`https://${API_HOST}/account/api/graphql`);
  const response = await signed(context, session, url, JSON.stringify({ query: SHIPMENTS_QUERY }));
  if (response.status !== 200) {
    throw new TransientError3(`PostNL's account answered HTTP ${response.status}.`);
  }
  const payload = readObject2(response, "PostNL's account");
  const tracked = asObject3(payload["data"])["trackedShipments"];
  if (!isObject3(tracked)) {
    throw new UnexpectedResponseError3("PostNL's account answered without a shipment list.");
  }
  return tracked;
}
async function colli(context, session, shipment) {
  const key = text4(shipment["key"], STRINGS4);
  const barcode = text4(shipment["barcode"], STRINGS4);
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
    throw new TransientError3(`PostNL track & trace answered HTTP ${response.status}.`);
  }
  const found = asObject3(readObject2(response, "PostNL track & trace")["colli"])[barcode];
  return isObject3(found) ? found : null;
}
async function fetchAccount(context) {
  if (context.secret === null) {
    throw new SignInRejectedError2("Sign in to your PostNL account first.");
  }
  const session = new PostnlSession(context, context.secret.refreshToken);
  const tracked = await shipments(context, session);
  if (!Array.isArray(tracked["receiverShipments"]) && !Array.isArray(tracked["senderShipments"])) {
    throw new UnexpectedResponseError3("PostNL answered without its shipment lists.");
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
      if (text4(shipment["barcode"], STRINGS4) === null) {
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
var postnl = defineCarrier({
  id: CARRIER_ID2,
  configSchema,
  secretSchema,
  signIn: [
    pastedRedirect({
      kinds: ["account"],
      start: () => Promise.resolve(startSignIn()),
      finish: (context, state, pasted) => finishSignIn(context.http, state, pasted)
    }),
    { type: "none", kinds: ["tracking"] }
  ],
  http: {
    limits: {
      [API_HOST]: { intervalMs: 4e3, burst: 2 },
      [LOGIN_HOST]: { intervalMs: 3e4, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount,
  track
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
