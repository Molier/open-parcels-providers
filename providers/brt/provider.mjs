// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/brt/index.ts
var brt_exports = {};
__export(brt_exports, {
  brt: () => brt
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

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
var isOAuthRefusal = server.isOAuthRefusal;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var num = server.num;
var parseJsonBody2 = server.parseJsonBody;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var unknownReporter2 = server.unknownReporter;

// providers/brt/index.ts
var CARRIER_ID = "brt";
var BUSINESS_UNIT = "BRT";
var LOGIN_HOST = "login.dpdgroup.com";
var API_HOST = "www.dpdgroup.com";
var API = `https://${API_HOST}/concept/webservice`;
var HISTORY_LIMIT = 20;
var DETAIL_LIMIT = 30;
var configSchema = z2.looseObject({});
var secretSchema = z2.object({
  username: z2.string().min(1).meta({ title: "Username" }),
  password: z2.string().min(1).meta({ title: "Password" })
});
var sessionSchema = z2.object({ token: z2.string().min(1) });
var appAgent = () => carrierKey2("dpd", "group_app_user_agent");
function tokenFrom(response, what) {
  const payload = parseJsonBody2(response.body);
  const token = isObject2(payload) ? text(payload["access_token"]) : null;
  if (response.status >= 500 || response.status === 429) {
    throw new TransientError(`dpdgroup ${what} answered HTTP ${response.status}.`);
  }
  if (token === null) {
    throw new UnexpectedResponseError(`dpdgroup ${what} gave no token.`);
  }
  return token;
}
async function signIn(http, secret) {
  const login = await http.request(
    new URL(`https://${LOGIN_HOST}/auth/realms/login/protocol/openid-connect/token`),
    {
      method: "POST",
      headers: { "user-agent": appAgent(), accept: "application/json" },
      body: new URLSearchParams({
        client_id: carrierKey2("dpd", "group_login_client_id"),
        grant_type: "password",
        scope: "openid",
        username: secret.username,
        password: secret.password
      })
    }
  );
  if (isOAuthRefusal(login)) {
    throw new SignInRejectedError("BRT rejected the e-mail address or password.");
  }
  const userToken = tokenFrom(login, "login");
  const guest = await http.request(new URL(`${API}/oauth/token?grant_type=client_credentials`), {
    method: "POST",
    headers: {
      authorization: `Basic ${carrierKey2("dpd", "group_app_credentials")}`,
      "content-type": "application/json",
      "user-agent": appAgent()
    }
  });
  const appToken = tokenFrom(guest, "app token");
  const sso = await http.request(new URL(`${API}/users/login/consignee-sso?bu=${BUSINESS_UNIT}`), {
    method: "POST",
    headers: {
      authorization: `Bearer ${appToken}`,
      "content-type": "text/plain",
      "user-agent": appAgent()
    },
    body: userToken
  });
  return tokenFrom(sso, "consumer sign-in");
}
function zoned(value, zone) {
  return isoTime2(value, { naive: zone === null ? "utc" : { zone } });
}
function history(detail) {
  return newestFirst2(
    asArray2(detail["parcelEvents"]).filter(isObject2).flatMap((event) => {
      const date = text(event["date"]);
      const time = text(event["time"]);
      const at = date === null || time === null ? null : zoned(`${date}T${time}`, null);
      const rawStatus = text(event["eventTypeText"]) ?? text(event["eventType"]);
      return at === null || rawStatus === null ? [] : [
        {
          at,
          rawStatus,
          status: ruleStatus2(CARRIER_ID, text(event["eventType"])),
          location: null
        }
      ];
    })
  ).slice(0, HISTORY_LIMIT);
}
function plannedWindow(shipment, zone) {
  const fmp = asObject2(shipment["fmpDeliveryDateAndTime"]);
  const range = asObject2(fmp["timeRange"]);
  const day = text(fmp["deliveryDate"]) ?? text(shipment["deliveryDate"]);
  const from = text(range["from"]) ?? text(shipment["deliveryTimeFrom"]);
  const to = text(range["to"]) ?? text(shipment["deliveryTimeTo"]);
  if (day === null) {
    return { expectedFrom: null, expectedTo: null };
  }
  if (from === null || to === null) {
    return { expectedFrom: zoned(day, zone), expectedTo: zoned(`${day}T23:59:59`, zone) };
  }
  return { expectedFrom: zoned(`${day}T${from}`, zone), expectedTo: zoned(`${day}T${to}`, zone) };
}
function shipmentSnapshot(shipment, detail, direction, report) {
  const state = asObject2(shipment["status"]);
  const description = text(state["description"]);
  const zone = text(state["eventDateAndTimeZoneId"]);
  const delivered = description === "DELIVERED";
  const pickup = text(state["deliveryType"]) === "PARCELSHOP";
  const receiver = text(asObject2(detail?.["receiver"])["name"]);
  const number = text(shipment["parcelNumber"]) ?? "";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: number,
    direction,
    status: ruleStatus2(CARRIER_ID, description, report),
    rawStatus: description,
    delivered,
    deliveredAt: delivered ? zoned(state["eventDateAndTime"], zone) ?? zoned(shipment["deliveryDate"], null) : null,
    ...delivered ? {} : plannedWindow(shipment, zone),
    pickup,
    // For a ParcelShop delivery the detail names the shop where the receiver would be.
    pickupPoint: pickup ? receiver : null,
    receiver: pickup ? null : receiver,
    sender: text(shipment["senderName"]),
    url: rulesTrackingUrl2(CARRIER_ID, number),
    weightKg: num(detail?.["weight"]),
    history: detail === null ? [] : history(detail),
    raw: shipment
  });
}
var BrtAccount = class {
  constructor(http, secret, token) {
    this.http = http;
    this.secret = secret;
    this.token = token;
  }
  http;
  secret;
  token;
  /** One new sign-in per run (a BrtAccount lives for one run). */
  #renewed = false;
  get currentToken() {
    return this.token;
  }
  /** A refused token (401/403) leads to one new sign-in per run; a network error never does. */
  async call(url, body) {
    const send = async (token) => this.http.request(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "user-agent": appAgent()
      },
      ...body === void 0 ? {} : { body }
    });
    if (this.token !== null) {
      const first = await send(this.token);
      if (first.status !== 401 && first.status !== 403 || this.#renewed) {
        return first;
      }
    }
    this.#renewed = true;
    this.token = await signIn(this.http, this.secret);
    return send(this.token);
  }
};
async function fetchAccount(context) {
  const stored = sessionSchema.safeParse(context.session.load());
  const account = new BrtAccount(
    context.http,
    context.secret,
    stored.success ? stored.data.token : null
  );
  const report = unknownReporter2(context, "status_code");
  try {
    const list = await account.call(
      new URL(`${API}/v7/parcels?bu=${BUSINESS_UNIT}&lang=en`),
      JSON.stringify({
        incomingParcels: [],
        sendingParcels: [],
        confirmedParcels: null,
        shipmentCollections: [],
        confirmedShipmentCollections: null
      })
    );
    if (list.status !== 200) {
      throw new TransientError(`BRT parcels answered HTTP ${list.status}.`);
    }
    const payload = parseJsonBody2(list.body);
    if (!isObject2(payload)) {
      throw new UnexpectedResponseError("BRT parcels answered without a JSON object.");
    }
    if (!Array.isArray(payload["incomingShipments"]) && !Array.isArray(payload["sendingShipments"])) {
      throw new UnexpectedResponseError("BRT parcels answered without its shipment lists.");
    }
    const groups = [
      ["receiving", asArray2(payload["incomingShipments"]).filter(isObject2)],
      ["sending", asArray2(payload["sendingShipments"]).filter(isObject2)]
    ];
    const snapshots = [];
    let details = 0;
    const listed = groups.flatMap(
      ([direction, shipments]) => shipments.map((shipment) => ({
        direction,
        shipment,
        number: text(shipment["parcelNumber"])
      }))
    );
    for (const { direction, shipment, number } of listed) {
      if (number === null) {
        continue;
      }
      const wantDetail = text(asObject2(shipment["status"])["description"]) !== "DELIVERED" && details < DETAIL_LIMIT;
      details += wantDetail ? 1 : 0;
      const detail = wantDetail ? await readDetail(account, number, shipment, direction) : null;
      snapshots.push(shipmentSnapshot(shipment, detail, direction, report));
    }
    return { snapshots, complete: true };
  } finally {
    const token = account.currentToken;
    if (token !== null && token !== (stored.success ? stored.data.token : null)) {
      await context.session.save({ token });
    }
  }
}
async function readDetail(account, number, shipment, direction) {
  const url = new URL(`${API}/v10/parcels/details/${encodeURIComponent(number)}`);
  url.search = new URLSearchParams({
    parcelType: direction === "sending" ? "SENDING" : "INCOMING",
    businessUnit: BUSINESS_UNIT,
    lang: "en",
    continueWithoutVerification: "false",
    ...text(shipment["shipmentBUCode"]) === null ? {} : { shipmentBUCode: text(shipment["shipmentBUCode"]) ?? "" }
  }).toString();
  const response = await account.call(url);
  const payload = response.status === 200 ? parseJsonBody2(response.body) : null;
  return isObject2(payload) ? payload : null;
}
var brt = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "credentials" },
  http: {
    limits: {
      [LOGIN_HOST]: { intervalMs: 3e4, burst: 1 },
      [API_HOST]: { intervalMs: 4e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount
});

// brt.entry.ts
var values = Object.values(brt_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/brt/index.ts must export one provider");
}
var brt_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  brt_entry_default as default
};
