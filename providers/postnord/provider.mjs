// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/postnord/index.ts
var postnord_exports = {};
__export(postnord_exports, {
  postnord: () => postnord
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
var CaptchaError2 = server.CaptchaError;
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var isOAuthRefusal = server.isOAuthRefusal;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var num = server.num;
var objects2 = server.objects;
var own2 = server.own;
var parseJsonBody2 = server.parseJsonBody;
var pastedRedirect2 = server.pastedRedirect;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/postnord/account.ts
import { createHash as createHash2, randomBytes } from "node:crypto";
import { z as z2 } from "zod";

// providers/postnord/parcel.ts
var CARRIER_ID = "postnord";
var STRINGS = { numbers: false };
var DECIMAL = { decimalComma: true };
var INSTANT = { naive: "utc", epoch: "ms" };
var statusOf = (status) => status === null ? null : ruleStatus2(CARRIER_ID, `status:${status}`);
var OTHER = "OTHER";
function events(raw) {
  return objects2(raw["items"]).flatMap((item) => objects2(item["events"])).map((event) => ({ event, at: isoTime2(event["eventTime"], INSTANT) })).filter((entry) => entry.at !== null).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
function eventCode(event) {
  const code = event["eventCode"];
  return typeof code === "string" || typeof code === "number" ? String(code) : "";
}
function eventStatus(event) {
  const code = eventCode(event);
  const byCode = code === "" ? null : ruleStatus2(CARRIER_ID, `event:${code}`);
  return byCode ?? statusOf(text(event["status"], STRINGS));
}
function history(ordered) {
  let previous = null;
  const entries = [];
  for (const { event, at } of ordered) {
    let status = eventStatus(event);
    if (status === null && event["status"] === OTHER) {
      status = previous;
    }
    previous = status ?? previous;
    const rawStatus = text(event["eventDescription"], STRINGS) ?? eventCode(event);
    if (rawStatus !== "") {
      entries.push({
        at,
        status,
        rawStatus,
        location: text(asObject2(event["location"])["displayName"], STRINGS)
      });
    }
  }
  return entries.reverse();
}
function weightKg2(raw) {
  const first = objects2(raw["items"])[0] ?? {};
  const candidates = [
    raw["totalWeight"],
    raw["assessedWeight"],
    asObject2(first["statedMeasurement"])["weight"],
    asObject2(first["assessedMeasurement"])["weight"],
    first["weight"]
  ];
  for (const candidate of candidates) {
    const weight = asObject2(candidate);
    const value = num(weight["value"], DECIMAL);
    const factor = own2({ kg: 1, g: 1e-3 }, String(weight["unit"]).toLowerCase());
    if (value !== null && factor !== void 0 && value > 0) {
      return value * factor;
    }
  }
  return null;
}
function pickupPoint(raw, ordered) {
  for (const key of ["destinationDeliveryPoint", "deliveryPoint"]) {
    const name = text(asObject2(raw[key])["name"], STRINGS);
    if (name !== null) {
      return name;
    }
  }
  const waiting = ordered.filter(({ event }) => event["status"] === "AVAILABLE_FOR_DELIVERY").at(-1);
  return waiting === void 0 ? null : text(asObject2(waiting.event["location"])["locationName"], STRINGS);
}
function shipmentSnapshot(raw, code, report) {
  const ordered = events(raw);
  const statusCode = text(raw["status"], STRINGS);
  let status = statusOf(statusCode);
  if (statusCode !== null && status === null) {
    report(statusCode);
  }
  const newest = ordered.at(-1)?.event;
  const newestCode = eventCode(newest ?? {});
  if (status === "in_transit" && newestCode !== "" && ruleStatus2(CARRIER_ID, `event:${newestCode}`) === "out_for_delivery") {
    status = "out_for_delivery";
  }
  if (status === "returning" && statusOf(text(newest?.["status"], STRINGS)) === "delivered") {
    status = "delivered";
  }
  const delivered = status === "delivered";
  const deliveries = ordered.filter(
    ({ event }) => statusOf(text(event["status"], STRINGS)) === "delivered"
  );
  const shipmentId = text(raw["shipmentId"], STRINGS) ?? code;
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: shipmentId,
    status,
    rawStatus: text(asObject2(raw["statusText"])["header"], STRINGS) ?? statusCode,
    delivered,
    deliveredAt: delivered ? deliveries.at(-1)?.at ?? null : null,
    expectedFrom: delivered ? null : isoTime2(raw["estimatedTimeOfArrival"], INSTANT),
    pickup: status === "at_pickup_point",
    pickupPoint: pickupPoint(raw, ordered),
    url: rulesTrackingUrl2(CARRIER_ID, shipmentId),
    sender: text(asObject2(raw["consignor"])["name"], STRINGS),
    receiver: text(asObject2(raw["consignee"])["name"], STRINGS),
    weightKg: weightKg2(raw),
    history: history(ordered),
    raw
  });
}

// providers/postnord/account.ts
var ACCOUNT_HOST = "account.postnord.com";
var GATEWAY = "https://api2.postnord.com/rest/customer/v2/receiverapp/tracking";
var REDIRECT_URI = "com.postnord.app://redirect";
var SCOPES = [
  "openid",
  "offline_access",
  "https://api.postnord.com/scopes/shipment/eventsorterservice/recipient",
  "https://api.postnord.com/scopes/receiverapp-bff/track",
  "https://api.postnord.com/scopes/trackedshipments/track",
  "https://api.postnord.com/scopes/recipientinstructions/read",
  "https://api.postnord.com/scopes/eta/livetracking",
  "https://api.postnord.com/scopes/preferences/recipient"
];
var MARGIN_MS = 6e4;
var clientId = () => carrierKey2(CARRIER_ID, "receiver_app_client_id");
async function postToken(http, form) {
  const tokens = await oauthToken(http, new URL(`https://${ACCOUNT_HOST}/oauth2/token`), {
    carrier: "PostNord's token endpoint",
    grant: { client_id: clientId(), ...form },
    refusedMessage: "PostNord refused the sign-in; sign in again."
  });
  return {
    access: tokens.accessToken,
    refresh: tokens.refreshToken,
    lifetimeMs: tokens.expiresInMs ?? 9e5
  };
}
var flowState = z2.object({ verifier: z2.string(), state: z2.string() });
function accountSignIn() {
  return pastedRedirect2({
    id: "account",
    label: "PostNord account (sign in in your browser)",
    kinds: ["account"],
    start: () => {
      const verifier = randomBytes(64).toString("base64url");
      const state = randomBytes(16).toString("base64url");
      const url = new URL(`https://${ACCOUNT_HOST}/auth`);
      url.search = new URLSearchParams({
        client_id: clientId(),
        redirect_uri: REDIRECT_URI,
        response_type: "code",
        scope: SCOPES.join(" "),
        code_challenge: createHash2("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
        state
      }).toString();
      return Promise.resolve({ url: url.toString(), state: { verifier, state } });
    },
    finish: async (context, raw, pasted) => {
      const expected = flowState.parse(raw);
      let value = pasted.trim().replace(/^["']|["']$/g, "");
      if (value.toLowerCase().startsWith("location:")) {
        value = value.slice("location:".length).trim().replace(/^["']|["']$/g, "");
      }
      const url = URL.canParse(value) ? new URL(value) : null;
      const code = url?.searchParams.get("code") ?? null;
      if (url === null || !value.startsWith(REDIRECT_URI) || code === null || url.searchParams.get("state") !== expected.state) {
        throw new SignInRejectedError("The pasted address is not this sign-in's redirect.");
      }
      const tokens = await postToken(context.http, {
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        code_verifier: expected.verifier
      });
      if (tokens.refresh === null) {
        throw new UnexpectedResponseError("PostNord granted no refresh token.");
      }
      return { refreshToken: tokens.refresh };
    }
  });
}
var storedSchema = z2.object({
  refreshToken: z2.string().min(1),
  accessToken: z2.string().nullable(),
  expiresAt: z2.number()
});
async function readInbox(context, secret) {
  const session = new BoundSession(context.session, storedSchema, secret.refreshToken);
  let stored = session.load() ?? {
    refreshToken: secret.refreshToken,
    accessToken: null,
    expiresAt: 0
  };
  const renew = async () => {
    const tokens = await postToken(context.http, {
      grant_type: "refresh_token",
      refresh_token: stored.refreshToken
    });
    stored = {
      ...stored,
      refreshToken: tokens.refresh ?? stored.refreshToken,
      accessToken: tokens.access,
      expiresAt: context.clock.now().getTime() + tokens.lifetimeMs
    };
    await session.save(stored);
    return tokens.access;
  };
  const url = new URL(GATEWAY);
  url.search = new URLSearchParams({
    summary: "false",
    apikey: carrierKey2(CARRIER_ID, "receiver_app_key")
  }).toString();
  const send = async (token) => context.http.request(url, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      "accept-language": "en",
      context: "mobileapp"
    }
  });
  const fresh = stored.accessToken !== null && context.clock.now().getTime() < stored.expiresAt - MARGIN_MS;
  const current = stored.accessToken;
  let response = await send(fresh && current !== null ? current : await renew());
  if ((response.status === 401 || response.status === 403) && fresh) {
    response = await send(await renew());
  }
  if (response.status === 401 || response.status === 403) {
    throw new TransientError("PostNord's gateway refused the app key.");
  }
  if (response.status !== 200) {
    throw new TransientError(`PostNord's account answered HTTP ${response.status}.`);
  }
  const payload = parseJsonBody2(response.body);
  if (!isObject2(payload)) {
    throw new UnexpectedResponseError("PostNord's account answered without a JSON object.");
  }
  return payload;
}
async function fetchPostnordAccount(context, secret) {
  const payload = await readInbox(context, secret);
  const report = unknownReporter2(context, "status_code");
  const snapshots = [];
  for (const bucket of ["activeShipments", "archivedShipments"]) {
    if (!Array.isArray(payload[bucket])) {
      throw new UnexpectedResponseError(`PostNord's account answered without ${bucket}.`);
    }
    for (const raw of asArray2(payload[bucket]).filter(isObject2)) {
      const item = asObject2(asArray2(raw["items"])[0]);
      const code = text(raw["shipmentId"]) ?? text(item["itemId"]);
      if (code === null) {
        continue;
      }
      const shaped = {
        ...raw,
        statusText: raw["statusText"] ?? item["statusText"],
        status: raw["status"] ?? item["status"]
      };
      const parcel = shipmentSnapshot(shaped, code, report);
      const outgoing = asObject2(raw["userData"])["direction"] === "OUTGOING";
      snapshots.push({ ...parcel, direction: outgoing ? "sending" : "receiving" });
    }
  }
  return { snapshots, complete: true };
}

// providers/postnord/check-digits.ts
var FORMATS = [
  // S10 (DK)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>DK)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  },
  // S10 (SE)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>SE)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/postnord/index.ts
var HOST = "api2.postnord.com";
var API = `https://${HOST}/rest/shipment/v5/trackandtrace/recipientview`;
var BARCODE = carrierPattern2("postnord");
var configSchema = z3.looseObject({});
var secretSchema = z3.object({ refreshToken: z3.string().min(1).meta({ title: "Refresh token" }) }).nullable();
function track(context, barcodes) {
  const report = (status) => {
    context.reportUnknown("status_code", status);
  };
  return trackEach2(barcodes, BARCODE, async (barcode) => {
    const url = new URL(API);
    url.search = new URLSearchParams({ id: barcode, locale: "en" }).toString();
    const response = await context.http.request(url, {
      headers: {
        accept: "application/json",
        // The tag PostNord's own tracking website sends; a public client name, not a secret.
        "x-bap-key": carrierKey2(CARRIER_ID, "web_client")
      }
    });
    if (response.status === 401 || response.status === 403) {
      throw new CaptchaError2(`PostNord refused its web client tag (HTTP ${response.status}).`);
    }
    if (response.status !== 200) {
      throw new TransientError(`PostNord tracking answered HTTP ${response.status}.`);
    }
    const envelope = readObject(response, "PostNord tracking")["TrackingInformationResponse"];
    if (!isObject2(envelope)) {
      throw new UnexpectedResponseError("PostNord answered without its tracking envelope.");
    }
    const first = asArray2(envelope["shipments"])[0];
    if (first === void 0) {
      return null;
    }
    if (!isObject2(first)) {
      throw new UnexpectedResponseError("PostNord listed something that is not a shipment.");
    }
    return shipmentSnapshot(first, barcode, report);
  });
}
var postnord = defineCarrier2({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: [accountSignIn(), { type: "none", kinds: ["tracking"] }],
  http: {
    limits: {
      [HOST]: { intervalMs: 4e3, burst: 2 },
      [ACCOUNT_HOST]: { intervalMs: 1e4, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track,
  async fetchAccount(context) {
    if (context.secret === null) {
      throw new SignInRejectedError("Sign in to your PostNord account first.");
    }
    return fetchPostnordAccount(context, context.secret);
  }
});

// postnord.entry.ts
var values = Object.values(postnord_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/postnord/index.ts must export one provider");
}
var postnord_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  postnord_entry_default as default
};
