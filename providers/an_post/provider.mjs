// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/an_post/index.ts
var an_post_exports = {};
__export(an_post_exports, {
  anPost: () => anPost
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
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;

// providers/an_post/auth.ts
var IDENTITY_HOST = "identity.anpost.com";
var siteKey = () => carrierKey2("an_post", "site_key");
var OK = 0;
var WRONG_CREDENTIALS = 403042;
var SESSION_EXPIRED = 403007;
var SESSION_REFUSED = /* @__PURE__ */ new Set([403005, 403007, 403042, 403044]);
async function call(http, method, form) {
  const response = await http.request(new URL(`https://${IDENTITY_HOST}/${method}`), {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({ apiKey: siteKey(), format: "json", ...form })
  });
  if (response.status >= 500) {
    throw new TransientError(`An Post's sign-in service answered HTTP ${response.status}.`);
  }
  return readObject(response, "An Post's sign-in service");
}
async function browserId(http) {
  const url = new URL(`https://${IDENTITY_HOST}/accounts.webSdkBootstrap`);
  url.searchParams.set("apiKey", siteKey());
  url.searchParams.set("format", "json");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  for (const cookie of response.headers.getSetCookie()) {
    const match = /^gmid=([^;]+)/.exec(cookie);
    if (match?.[1] !== void 0) {
      return match[1];
    }
  }
  return "";
}
async function signIn(http, credentials) {
  const gmid = await browserId(http);
  const answer = await call(http, "accounts.login", {
    loginID: credentials.username,
    password: credentials.password,
    gmid,
    include: "profile,data"
  });
  if (answer["errorCode"] === WRONG_CREDENTIALS) {
    throw new SignInRejectedError("An Post refused the e-mail address or password.");
  }
  if (answer["errorCode"] !== OK) {
    throw new TransientError(`An Post's sign-in failed (error ${String(answer["errorCode"])}).`);
  }
  const uid = text(answer["UID"]);
  const loginToken = text(asObject2(answer["sessionInfo"])["cookieValue"]);
  if (uid === null || loginToken === null) {
    throw new TransientError("An Post's sign-in answer had no session.");
  }
  return { uid, loginToken, gmid };
}
function stored(session) {
  const value = asObject2(session.load());
  const uid = text(value["uid"]);
  const loginToken = text(value["loginToken"]);
  return uid === null || loginToken === null ? null : { uid, loginToken, gmid: text(value["gmid"]) ?? "" };
}
async function shortToken(http, session) {
  return call(http, "accounts.getJWT", {
    login_token: session.loginToken,
    UID: session.uid,
    lang: "en",
    gmid: session.gmid
  });
}
async function idToken(http, store, credentials) {
  let session = stored(store);
  if (session === null) {
    session = await signIn(http, credentials);
    await store.save(session);
  }
  let answer = await shortToken(http, session);
  if (answer["errorCode"] === SESSION_EXPIRED) {
    session = await signIn(http, credentials);
    await store.save(session);
    answer = await shortToken(http, session);
  }
  const code = answer["errorCode"];
  if (code !== OK && typeof code === "number" && SESSION_REFUSED.has(code)) {
    await store.save(null);
    throw new SignInRejectedError("An Post no longer accepts the stored session.");
  }
  if (code !== OK) {
    throw new TransientError(`An Post's token request failed (error ${String(code)}).`);
  }
  const token = text(answer["id_token"]);
  if (token === null) {
    throw new TransientError("An Post's token answer had no token.");
  }
  return { token, uid: session.uid };
}

// providers/an_post/index.ts
var CARRIER_ID = "an_post";
var API_HOST = "apim-anpost-mydeliveries.anpost.com";
var ZONE = "Europe/Dublin";
var WITHHELD = /* @__PURE__ */ new Set(["deliveryPin", "parcelLockerPin"]);
function anPostSnapshot(item, report) {
  const barcode = text(item["trackingNumber"]);
  if (barcode === null) {
    return null;
  }
  const category = item["lastTrackingEventCategoryId"];
  const status = typeof category === "number" ? ruleStatus2(CARRIER_ID, `category:${category}`) : null;
  if (typeof category === "number" && status === null) {
    report(String(category));
  }
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: typeof category === "number" ? String(category) : null,
    delivered,
    deliveredAt: delivered ? isoTime2(item["dateDelivered"], { naive: { zone: ZONE } }) : null,
    // A single expected moment, not a window.
    expectedFrom: delivered ? null : isoTime2(item["estimatedDeliveryDateTime"], { naive: { zone: ZONE } }),
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    sender: text(item["retailerName"]),
    receiver: text(item["recipientName"]) ?? text(item["receiverName"]),
    raw: Object.fromEntries(Object.entries(item).filter(([name]) => !WITHHELD.has(name)))
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.object({
  username: z2.string().min(1).meta({ title: "Username" }),
  password: z2.string().min(1).meta({ title: "Password" })
});
async function fetchAccount(context) {
  const { token, uid } = await idToken(context.http, context.session, context.secret);
  const url = new URL(
    `https://${API_HOST}/an-post-my-deliveries-api/v2/api/customer/${encodeURIComponent(uid)}/trackingitems`
  );
  const response = await context.http.request(url, {
    headers: { authorization: token, accept: "application/json" }
  });
  if (response.status === 401 || response.status === 403) {
    await context.session.save(null);
    throw new SignInRejectedError("An Post refused a token it had just issued.");
  }
  if (response.status !== 200) {
    throw new TransientError(`An Post's deliveries answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "An Post's deliveries");
  const items = payload["trackingItems"];
  if (payload["success"] !== true || !Array.isArray(items)) {
    throw new UnexpectedResponseError("An Post's deliveries did not report success.");
  }
  const report = (key) => {
    context.reportUnknown("category_id", key);
  };
  const snapshots = asArray2(items).filter(isObject2).map((item) => anPostSnapshot(item, report)).filter((parcel) => parcel !== null);
  return { snapshots, complete: true };
}
var anPost = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "credentials" },
  http: {
    limits: {
      [IDENTITY_HOST]: { intervalMs: 1e4, burst: 2 },
      [API_HOST]: { intervalMs: 1e4, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount
});

// an_post.entry.ts
var values = Object.values(an_post_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/an_post/index.ts must export one provider");
}
var an_post_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  an_post_entry_default as default
};
