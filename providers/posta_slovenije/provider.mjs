// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/posta_slovenije/index.ts
var posta_slovenije_exports = {};
__export(posta_slovenije_exports, {
  postaSlovenije: () => postaSlovenije
});
import { z as z2 } from "zod";
import {
  carrierPattern,
  carrierKey as carrierKey2,
  defineCarrier,
  SignInRejectedError as SignInRejectedError3,
  TransientError as TransientError3,
  UnexpectedResponseError as UnexpectedResponseError4,
  trackEach
} from "open-parcels/provider";

// providers/posta_slovenije/account.ts
import {
  SignInRejectedError,
  UnexpectedResponseError as UnexpectedResponseError2,
  asArray,
  isObject as isObject2
} from "open-parcels/provider";

// providers/posta_slovenije/scans.ts
import {
  isoTime,
  objects,
  ruleStatus,
  rulesStatus,
  snapshot,
  rulesTrackingUrl
} from "open-parcels/provider";

// providers/posta_slovenije/shared.ts
import {
  asObject,
  CaptchaError,
  isObject,
  text as kitText,
  TransientError,
  UnexpectedResponseError
} from "open-parcels/provider";
var API_HOST = "moja.posta.si";
var AUTH_HOST = "auth.posta.si";
var API_BASE = `https://${API_HOST}/api/v1/parcels`;
var text = (value) => kitText(value, { numbers: false });
var BLOCK_PAGE = /Just a moment|Access Denied|Attention Required|cf-turnstile|_cf_chl_opt|Azure Front Door|Request blocked/i;
async function getJson(http, url, headers = {}) {
  const response = await http.request(url, {
    redirect: "manual",
    headers: { accept: "application/json", ...headers }
  });
  return classify(response);
}
function classify(response) {
  if (response.status >= 300 && response.status < 400) {
    throw new UnexpectedResponseError(`Pošta Slovenije redirected (HTTP ${response.status}).`);
  }
  let payload = null;
  try {
    payload = response.json();
  } catch {
    if (BLOCK_PAGE.test(response.body.slice(0, 4096))) {
      throw new CaptchaError(
        `Pošta Slovenije answered with a block page (HTTP ${response.status}).`
      );
    }
  }
  const json = isObject(payload) ? payload : null;
  if (response.status === 403 && text(json?.["errorCode"]) === "error.not.allowed") {
    throw new CaptchaError("Pošta Slovenije refused this client (error.not.allowed).");
  }
  return { status: response.status, payload: json };
}
function resultOf(answer) {
  if (answer.status !== 200) {
    throw new TransientError(`Pošta Slovenije answered HTTP ${answer.status}.`);
  }
  const result = answer.payload?.["result"];
  if (answer.payload === null || text(answer.payload["errorCode"]) !== null || !isObject(result)) {
    throw new UnexpectedResponseError("Pošta Slovenije answered with an unexpected envelope.");
  }
  return result;
}
var parcelOf = (result) => asObject(result["parcel"]);

// providers/posta_slovenije/scans.ts
var CARRIER_ID = "posta_slovenije";
var codeStatus = (code) => ruleStatus(CARRIER_ID, code);
var isDelivery = (code) => codeStatus(code) === "delivered";
var isPickup = (code) => codeStatus(code) === "at_pickup_point";
var sendsBack = (row) => rulesStatus(CARRIER_ID, { text: text(row["nondeliveryActionEN"]) ?? "", fields: { scan: "V" } })?.status === "returning";
function timedRows(statuses) {
  return objects(statuses).map((row) => ({
    row,
    at: isoTime(row["statusDateTime"], { naive: { zone: "UTC" } }),
    code: text(row["code"]) ?? ""
  })).filter((entry) => entry.at !== null).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
function rowStatuses(rows) {
  let returning = false;
  return rows.map(({ row, code }) => {
    if (code === "V") {
      returning = sendsBack(row);
      return returning ? "returning" : codeStatus(code);
    }
    const status = codeStatus(code);
    return returning && status === "delivered" ? "returning" : status;
  });
}
var rawStatus = (row) => text(row["codeDescriptionEN"]) ?? text(row["codeDescriptionSI"]) ?? text(row["code"]);
function pickupPoint(row) {
  if (row === void 0) {
    return null;
  }
  const parts = [text(row["postalName"]), text(row["pickupAddress"])].filter(
    (part) => part !== null
  );
  return parts.length === 0 ? null : parts.join(", ");
}
function scanSnapshot(input, report) {
  const rows = timedRows(input.statuses);
  const statuses = rowStatuses(rows);
  const history = rows.map(({ row, at }, index) => ({
    at,
    status: statuses[index] ?? null,
    rawStatus: rawStatus(row) ?? "",
    location: text(row["postalName"])
  })).filter((event) => event.rawStatus !== "").reverse();
  const newest = rows.at(-1);
  if (newest !== void 0 && statuses.at(-1) === null) {
    report(newest.code === "" ? "(none)" : newest.code);
  }
  const status = [...statuses].reverse().find((value) => value !== null) ?? null;
  const delivered = status === "delivered";
  const reversed = [...rows].reverse();
  const lastDelivery = reversed.find((entry) => isDelivery(entry.code));
  const lastOther = reversed.find((entry) => !isDelivery(entry.code));
  let point = null;
  if (status === "at_pickup_point") {
    point = pickupPoint(reversed.find((entry) => isPickup(entry.code))?.row);
  } else if (delivered && lastOther !== void 0 && isPickup(lastOther.code)) {
    point = pickupPoint(lastOther.row);
  }
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: input.barcode,
    direction: input.direction,
    status,
    rawStatus: newest === void 0 ? null : rawStatus(newest.row),
    delivered,
    deliveredAt: delivered ? lastDelivery?.at ?? null : null,
    pickup: status === "at_pickup_point",
    pickupPoint: point,
    url: rulesTrackingUrl(CARRIER_ID, input.barcode),
    sender: input.sender,
    receiver: input.receiver,
    history,
    raw: input.raw
  });
}

// providers/posta_slovenije/account.ts
var PAGE_SIZE = 10;
var MAX_PAGES = 20;
var DETAIL_LIMIT = 25;
async function signedGet(http, keeper, url) {
  let token = await keeper.current();
  for (let stage = 0; stage < 3; stage += 1) {
    const answer = await getJson(http, url, { authorization: `Bearer ${token}` });
    if (answer.status !== 401) {
      return answer;
    }
    if (stage === 2 || stage === 0 && keeper.renewedAfterRefusal) {
      break;
    }
    keeper.renewedAfterRefusal = true;
    token = await keeper.renew(stage === 0);
  }
  throw new SignInRejectedError("MojaPošta keeps refusing a fresh sign-in.");
}
async function inbox(http, keeper, list) {
  const rows = /* @__PURE__ */ new Map();
  let skipped = 0;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = new URL(API_BASE);
    url.search = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
      [list]: "true"
    }).toString();
    const result = resultOf(await signedGet(http, keeper, url));
    const total = result["totalCount"];
    if (!Array.isArray(result["items"]) || typeof total !== "number") {
      throw new UnexpectedResponseError2("MojaPošta's parcel list has an unexpected shape.");
    }
    const items = asArray(result["items"]);
    for (const item of items) {
      const id = isObject2(item) ? item["parcelId"] : void 0;
      if (!isObject2(item) || typeof id !== "string" && typeof id !== "number" || text(item["trackingNumber"]) === null) {
        skipped += 1;
        continue;
      }
      if (!rows.has(String(id))) {
        rows.set(String(id), item);
      }
    }
    if (rows.size + skipped >= total) {
      return [...rows.values()];
    }
    if (items.length === 0) {
      break;
    }
  }
  throw new UnexpectedResponseError2("MojaPošta's parcel list ended before its total.");
}
async function detail(http, keeper, id) {
  const answer = await signedGet(http, keeper, new URL(`${API_BASE}/${encodeURIComponent(id)}`));
  return answer.status === 404 ? null : resultOf(answer);
}
function directionOf(row, result, listed) {
  const flag = result?.["isOutgoingParcel"] ?? row["isOutgoingParcel"];
  if (typeof flag !== "boolean") {
    return listed;
  }
  return flag ? "sending" : "receiving";
}
async function readAccount(http, keeper, report) {
  const snapshots = [];
  const seen = /* @__PURE__ */ new Set();
  let details = 0;
  for (const [list, listed] of [
    ["incoming", "receiving"],
    ["outgoing", "sending"]
  ]) {
    for (const row of await inbox(http, keeper, list)) {
      const id = String(row["parcelId"]);
      if (seen.has(id)) {
        continue;
      }
      seen.add(id);
      const wantDetail = row["isArchived"] !== true && !Array.isArray(row["statuses"]) && details < DETAIL_LIMIT;
      details += wantDetail ? 1 : 0;
      const result = wantDetail ? await detail(http, keeper, id) : null;
      const parcel = result === null ? {} : parcelOf(result);
      snapshots.push(
        scanSnapshot(
          {
            barcode: text(row["trackingNumber"]) ?? id,
            statuses: result?.["statuses"] ?? row["statuses"],
            direction: directionOf(row, result, listed),
            sender: text(row["senderName"]) ?? text(parcel["senderName"]),
            receiver: text(row["receiverName"]) ?? text(parcel["receiverName"]),
            raw: { inbox: row, detail: result }
          },
          report
        )
      );
    }
  }
  return snapshots;
}

// providers/posta_slovenije/auth.ts
import { z } from "zod";
import {
  SignInRejectedError as SignInRejectedError2,
  TransientError as TransientError2,
  UnexpectedResponseError as UnexpectedResponseError3,
  carrierKey,
  isObject as isObject3,
  num
} from "open-parcels/provider";
var TOKEN_URL = new URL(`https://${AUTH_HOST}/realms/mojaposta/protocol/openid-connect/token`);
var clientId = () => carrierKey("posta_slovenije", "client_id");
var SCOPE = "openid profile email offline_access";
var DEFAULT_LIFETIME_S = 300;
var MARGIN_MS = 6e4;
var tokensSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1).nullable(),
  expiresAt: z.number()
});
async function postToken(http, form) {
  const response = await http.request(TOKEN_URL, {
    method: "POST",
    redirect: "manual",
    headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form)
  });
  let payload;
  try {
    payload = response.json();
  } catch {
    throw new UnexpectedResponseError3(
      `MojaPošta sign-in answered HTTP ${response.status} without JSON.`
    );
  }
  return { status: response.status, payload: isObject3(payload) ? payload : {} };
}
function readTokens(answer, clock, previousRefresh) {
  const accessToken = text(answer.payload["access_token"]);
  if (accessToken === null) {
    throw new UnexpectedResponseError3("MojaPošta sign-in returned no access token.");
  }
  const lifetime = num(answer.payload["expires_in"], { decimalComma: true }) ?? DEFAULT_LIFETIME_S;
  return {
    accessToken,
    refreshToken: text(answer.payload["refresh_token"]) ?? previousRefresh,
    expiresAt: clock.now().getTime() + lifetime * 1e3
  };
}
var errorOf = (answer) => text(answer.payload["error"]);
async function passwordGrant(http, clock, credentials) {
  let scope = SCOPE;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const answer = await postToken(http, {
      grant_type: "password",
      client_id: clientId(),
      username: credentials.username,
      password: credentials.password,
      scope
    });
    if (answer.status === 200) {
      return readTokens(answer, clock, null);
    }
    const error = errorOf(answer);
    const description = (text(answer.payload["error_description"]) ?? "").toLowerCase();
    if ((answer.status === 400 || answer.status === 401) && error === "invalid_grant" && description.includes("credentials")) {
      throw new SignInRejectedError2("MojaPošta rejected the username or password.");
    }
    if (error !== "invalid_scope" || !scope.includes("offline_access")) {
      throw new TransientError2(
        `MojaPošta sign-in answered HTTP ${answer.status} (${error ?? "no error"}).`
      );
    }
    scope = scope.replace(" offline_access", "");
  }
  throw new TransientError2("MojaPošta sign-in refused every scope.");
}
async function refreshGrant(http, clock, refreshToken) {
  const answer = await postToken(http, {
    grant_type: "refresh_token",
    client_id: clientId(),
    refresh_token: refreshToken
  });
  if (answer.status === 200) {
    return readTokens(answer, clock, refreshToken);
  }
  if ((answer.status === 400 || answer.status === 401) && errorOf(answer) === "invalid_grant") {
    return null;
  }
  throw new TransientError2(`MojaPošta token refresh answered HTTP ${answer.status}.`);
}
var TokenKeeper = class {
  constructor(http, clock, session, credentials) {
    this.http = http;
    this.clock = clock;
    this.session = session;
    this.credentials = credentials;
    const stored = tokensSchema.safeParse(session.load());
    this.#tokens = stored.success ? stored.data : null;
  }
  http;
  clock;
  session;
  credentials;
  #tokens;
  /** A token that is not about to expire, renewing it first if needed. */
  async current() {
    const tokens = this.#tokens;
    if (tokens !== null && tokens.expiresAt - MARGIN_MS > this.clock.now().getTime()) {
      return tokens.accessToken;
    }
    return this.renew(true);
  }
  /** Set by the caller once a refused token was renewed in this run. */
  renewedAfterRefusal = false;
  /** Renews after MojaPošta refused a token: refresh first when asked, else the password. */
  async renew(tryRefresh) {
    const refreshToken = this.#tokens?.refreshToken ?? null;
    let tokens = tryRefresh && refreshToken !== null ? await refreshGrant(this.http, this.clock, refreshToken) : null;
    tokens ??= await passwordGrant(this.http, this.clock, this.credentials);
    this.#tokens = tokens;
    await this.session.save(tokens);
    return tokens.accessToken;
  }
};

// providers/posta_slovenije/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // S10 (SI)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>SI)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/posta_slovenije/index.ts
var BARCODE = carrierPattern("posta_slovenije");
var configSchema = z2.object({});
var secretSchema = z2.object({
  username: z2.string().min(1).meta({ title: "Username" }),
  password: z2.string().min(1).meta({ title: "Password" })
}).nullable();
var reporter = (context) => (code) => {
  context.reportUnknown("status_code", code);
};
function track(context, barcodes) {
  return trackEach(barcodes, BARCODE, async (barcode) => {
    const url = new URL(`${API_BASE}/track/`);
    url.searchParams.set("TrackingNumber", barcode);
    const answer = await getJson(context.http, url);
    const notFound = answer.status === 404 && text(answer.payload?.["errorCode"]) === "error.not.found" && (text(answer.payload?.["errorMessage"]) ?? "").includes(barcode);
    if (notFound) {
      return null;
    }
    if (answer.status !== 200) {
      throw new TransientError3(`Pošta Slovenije tracking answered HTTP ${answer.status}.`);
    }
    const result = resultOf(answer);
    const answered = (text(parcelOf(result)["trackingNumber"]) ?? "").toUpperCase();
    if (answered !== barcode.toUpperCase()) {
      throw new UnexpectedResponseError4("Pošta Slovenije answered for a different parcel.");
    }
    return scanSnapshot(
      {
        barcode,
        statuses: result["statuses"],
        direction: "receiving",
        sender: null,
        receiver: null,
        raw: answer.payload
      },
      reporter(context)
    );
  });
}
async function fetchAccount(context) {
  if (context.secret === null) {
    throw new SignInRejectedError3("The MojaPošta account needs a username and password.");
  }
  const keeper = new TokenKeeper(context.http, context.clock, context.session, context.secret);
  const snapshots = await readAccount(context.http, keeper, reporter(context));
  return { snapshots, complete: true };
}
var postaSlovenije = defineCarrier({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: [
    { type: "credentials", kinds: ["account"] },
    // Public tracking needs no sign-in.
    { type: "none", kinds: ["tracking"] }
  ],
  http: {
    limits: {
      [API_HOST]: { intervalMs: 4e3, burst: 2 },
      [AUTH_HOST]: { intervalMs: 3e4, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    },
    userAgent: {
      value: carrierKey2(CARRIER_ID, "user_agent"),
      reason: "The service guards its API by client and answers error.not.allowed to unknown ones; the app's User-Agent is the one it accepts."
    }
  },
  track,
  fetchAccount
});

// posta_slovenije.entry.ts
var values = Object.values(posta_slovenije_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/posta_slovenije/index.ts must export one provider");
}
var posta_slovenije_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  posta_slovenije_entry_default as default
};
