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
import { z as z2 } from "zod";
import {
  carrierPattern,
  asArray,
  CaptchaError,
  carrierKey as carrierKey2,
  defineCarrier,
  isObject as isObject2,
  readObject,
  SignInRejectedError as SignInRejectedError2,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError2,
  trackEach
} from "open-parcels/provider";

// providers/postnord/account.ts
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import {
  asArray as asList,
  asObject as asObject2,
  BoundSession,
  carrierKey,
  isObject,
  oauthToken,
  parseJsonBody,
  pastedRedirect,
  SignInRejectedError,
  TransientError,
  UnexpectedResponseError,
  unknownReporter,
  text as text2
} from "open-parcels/provider";

// providers/postnord/parcel.ts
import {
  own,
  asObject,
  isoTime,
  num,
  objects,
  ruleStatus,
  snapshot,
  text,
  rulesTrackingUrl
} from "open-parcels/provider";
var CARRIER_ID = "postnord";
var STRINGS = { numbers: false };
var DECIMAL = { decimalComma: true };
var INSTANT = { naive: "utc", epoch: "ms" };
var statusOf = (status) => status === null ? null : ruleStatus(CARRIER_ID, `status:${status}`);
var OTHER = "OTHER";
function events(raw) {
  return objects(raw["items"]).flatMap((item) => objects(item["events"])).map((event) => ({ event, at: isoTime(event["eventTime"], INSTANT) })).filter((entry) => entry.at !== null).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
function eventCode(event) {
  const code = event["eventCode"];
  return typeof code === "string" || typeof code === "number" ? String(code) : "";
}
function eventStatus(event) {
  const code = eventCode(event);
  const byCode = code === "" ? null : ruleStatus(CARRIER_ID, `event:${code}`);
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
        location: text(asObject(event["location"])["displayName"], STRINGS)
      });
    }
  }
  return entries.reverse();
}
function weightKg(raw) {
  const first = objects(raw["items"])[0] ?? {};
  const candidates = [
    raw["totalWeight"],
    raw["assessedWeight"],
    asObject(first["statedMeasurement"])["weight"],
    asObject(first["assessedMeasurement"])["weight"],
    first["weight"]
  ];
  for (const candidate of candidates) {
    const weight = asObject(candidate);
    const value = num(weight["value"], DECIMAL);
    const factor = own({ kg: 1, g: 1e-3 }, String(weight["unit"]).toLowerCase());
    if (value !== null && factor !== void 0 && value > 0) {
      return value * factor;
    }
  }
  return null;
}
function pickupPoint(raw, ordered) {
  for (const key of ["destinationDeliveryPoint", "deliveryPoint"]) {
    const name = text(asObject(raw[key])["name"], STRINGS);
    if (name !== null) {
      return name;
    }
  }
  const waiting = ordered.filter(({ event }) => event["status"] === "AVAILABLE_FOR_DELIVERY").at(-1);
  return waiting === void 0 ? null : text(asObject(waiting.event["location"])["locationName"], STRINGS);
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
  if (status === "in_transit" && newestCode !== "" && ruleStatus(CARRIER_ID, `event:${newestCode}`) === "out_for_delivery") {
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
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: shipmentId,
    status,
    rawStatus: text(asObject(raw["statusText"])["header"], STRINGS) ?? statusCode,
    delivered,
    deliveredAt: delivered ? deliveries.at(-1)?.at ?? null : null,
    expectedFrom: delivered ? null : isoTime(raw["estimatedTimeOfArrival"], INSTANT),
    pickup: status === "at_pickup_point",
    pickupPoint: pickupPoint(raw, ordered),
    url: rulesTrackingUrl(CARRIER_ID, shipmentId),
    sender: text(asObject(raw["consignor"])["name"], STRINGS),
    receiver: text(asObject(raw["consignee"])["name"], STRINGS),
    weightKg: weightKg(raw),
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
var clientId = () => carrierKey(CARRIER_ID, "receiver_app_client_id");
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
var flowState = z.object({ verifier: z.string(), state: z.string() });
function accountSignIn() {
  return pastedRedirect({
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
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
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
var storedSchema = z.object({
  refreshToken: z.string().min(1),
  accessToken: z.string().nullable(),
  expiresAt: z.number()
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
    apikey: carrierKey(CARRIER_ID, "receiver_app_key")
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
  const payload = parseJsonBody(response.body);
  if (!isObject(payload)) {
    throw new UnexpectedResponseError("PostNord's account answered without a JSON object.");
  }
  return payload;
}
async function fetchPostnordAccount(context, secret) {
  const payload = await readInbox(context, secret);
  const report = unknownReporter(context, "status_code");
  const snapshots = [];
  for (const bucket of ["activeShipments", "archivedShipments"]) {
    if (!Array.isArray(payload[bucket])) {
      throw new UnexpectedResponseError(`PostNord's account answered without ${bucket}.`);
    }
    for (const raw of asList(payload[bucket]).filter(isObject)) {
      const item = asObject2(asList(raw["items"])[0]);
      const code = text2(raw["shipmentId"]) ?? text2(item["itemId"]);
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
import { checkDigits } from "open-parcels/provider";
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
  return checkDigits(number, FORMATS);
}

// providers/postnord/index.ts
var HOST = "api2.postnord.com";
var API = `https://${HOST}/rest/shipment/v5/trackandtrace/recipientview`;
var BARCODE = carrierPattern("postnord");
var configSchema = z2.looseObject({});
var secretSchema = z2.object({ refreshToken: z2.string().min(1).meta({ title: "Refresh token" }) }).nullable();
function track(context, barcodes) {
  const report = (status) => {
    context.reportUnknown("status_code", status);
  };
  return trackEach(barcodes, BARCODE, async (barcode) => {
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
      throw new CaptchaError(`PostNord refused its web client tag (HTTP ${response.status}).`);
    }
    if (response.status !== 200) {
      throw new TransientError2(`PostNord tracking answered HTTP ${response.status}.`);
    }
    const envelope = readObject(response, "PostNord tracking")["TrackingInformationResponse"];
    if (!isObject2(envelope)) {
      throw new UnexpectedResponseError2("PostNord answered without its tracking envelope.");
    }
    const first = asArray(envelope["shipments"])[0];
    if (first === void 0) {
      return null;
    }
    if (!isObject2(first)) {
      throw new UnexpectedResponseError2("PostNord listed something that is not a shipment.");
    }
    return shipmentSnapshot(first, barcode, report);
  });
}
var postnord = defineCarrier({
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
      throw new SignInRejectedError2("Sign in to your PostNord account first.");
    }
    return fetchPostnordAccount(context, context.secret);
  }
});

// postnord.entry.ts
var values = Object.values(postnord_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/postnord/index.ts must export one provider");
}
var postnord_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  postnord_entry_default as default
};
