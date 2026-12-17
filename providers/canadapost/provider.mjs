// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/canadapost/index.ts
var canadapost_exports = {};
__export(canadapost_exports, {
  canadapost: () => canadapost
});
import { z as z3 } from "zod";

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
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var defineCarrier2 = server.defineCarrier;
var isOAuthRefusalBody2 = server.isOAuthRefusalBody;
var isObject2 = server.isObject;
var isTimeZone2 = server.isTimeZone;
var joinParts2 = server.joinParts;
var num = server.num;
var parseJsonBody2 = server.parseJsonBody;
var parseLocal2 = server.parseLocal;
var readJson2 = server.readJson;
var requiredList2 = server.requiredList;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;
var unknownReporter2 = server.unknownReporter;

// providers/canadapost/account.ts
import { z as z2 } from "zod";
var TOKEN_HOST = "sso-osu.canadapost-postescanada.ca";
var LIST_HOST = "b3n4knmt6famlj575e5pfn74lm.appsync-api.ca-central-1.amazonaws.com";
var TOKEN_URL = `https://${TOKEN_HOST}/mga/sps/oauth/oauth20/token`;
var LIST_URL = `https://${LIST_HOST}/graphql`;
var REFRESH_MARGIN_MS = 6e4;
var MAX_PAGES = 20;
var LIST_QUERY = "query($n:String){listTrackSyncItems(limit:300,nextToken:$n){items{id trackId userDescription type source deleted isFlaggedAsNotMine createdAt updatedAt}nextToken}}";
var SECOND_FACTOR = /(?<![a-z0-9])(verification|two[-_ ]?step|2sv|mfa|otp|security[-_ ]?question)(?![a-z0-9])/;
var tokensSchema = z2.object({
  accessToken: z2.string(),
  idToken: z2.string(),
  refreshToken: z2.string().nullable(),
  expiresAt: z2.number().nullable()
});
function body(response) {
  return parseJsonBody2(response.body);
}
var CanadaPostAccount = class _CanadaPostAccount {
  constructor(http, clock, session, logger) {
    this.http = http;
    this.clock = clock;
    this.session = session;
    this.logger = logger;
    const stored = tokensSchema.safeParse(session.load());
    this.#tokens = stored.success ? stored.data : null;
  }
  http;
  clock;
  session;
  logger;
  #tokens;
  #renewed = false;
  async #tokenRequest(form) {
    const response = await this.http.request(new URL(TOKEN_URL), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      // The public client the carrier's own app signs in with; there is no client secret.
      body: new URLSearchParams({
        ...form,
        client_id: carrierKey2("canadapost", "client_id"),
        scope: "openid profile"
      })
    });
    return { status: response.status, body: body(response) };
  }
  async #adopt(payload) {
    const accessToken = text(payload["access_token"]);
    const idToken = text(payload["id_token"]);
    if (accessToken === null || idToken === null) {
      throw new UnexpectedResponseError("Canada Post sign-in returned no tokens.");
    }
    const expiresIn = num(payload["expires_in"], { decimalComma: true });
    this.#tokens = {
      accessToken,
      idToken,
      refreshToken: text(payload["refresh_token"]) ?? this.#tokens?.refreshToken ?? null,
      expiresAt: expiresIn === null ? null : this.clock.now().getTime() + expiresIn * 1e3
    };
    await this.session.save(this.#tokens);
  }
  /** Signs in with the password. A refusal asks the user; anything else is transient. */
  async signIn(credentials) {
    const { status, body: payload } = await this.#tokenRequest({
      grant_type: "password",
      username: credentials.username,
      password: credentials.password
    });
    if (status === 200 && isObject2(payload) && text(payload["access_token"]) !== null) {
      await this.#adopt(payload);
      return;
    }
    if (SECOND_FACTOR.test(JSON.stringify(payload ?? "").toLowerCase())) {
      throw new SignInRejectedError(
        "Canada Post asked for a second factor, which is not supported."
      );
    }
    if ([400, 401, 403].includes(status) && isOAuthRefusalBody2(payload)) {
      throw new SignInRejectedError("Canada Post refused the username or password.");
    }
    throw new TransientError(`Canada Post sign-in answered HTTP ${status}.`);
  }
  /** Renews the tokens once. Returns false when the carrier refused the refresh token. */
  async #refresh() {
    const refreshToken = this.#tokens?.refreshToken ?? null;
    if (refreshToken === null) {
      return false;
    }
    const { status, body: payload } = await this.#tokenRequest({
      grant_type: "refresh_token",
      refresh_token: refreshToken
    });
    if (status >= 500 || status !== 200 && !isObject2(payload)) {
      throw new TransientError(`Canada Post token refresh answered HTTP ${status}.`);
    }
    if (status !== 200 || !isObject2(payload) || text(payload["id_token"]) === null) {
      this.logger.info({ status }, "Canada Post refused the refresh token.");
      return false;
    }
    await this.#adopt(payload);
    return true;
  }
  /**
   * Makes sure there are fresh tokens: refresh first, then the password once. At most once per
   * run, however many pages follow: a session renewed this run that is refused again is gone.
   */
  async #renew(credentials) {
    if (this.#renewed) {
      throw new SignInRejectedError("Canada Post refused the renewed session.");
    }
    this.#renewed = true;
    if (!await this.#refresh()) {
      await this.signIn(credentials);
    }
  }
  async #page(next) {
    const response = await this.http.request(new URL(LIST_URL), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: this.#tokens?.idToken ?? ""
      },
      body: JSON.stringify({ query: LIST_QUERY, variables: { n: next } })
    });
    return { status: response.status, body: body(response) };
  }
  static #unauthorized(status, payload) {
    return status === 401 || asArray2(asObject2(payload)["errors"]).some(
      (error) => ["UnauthorizedException", "Unauthorized"].includes(
        text(asObject2(error)["errorType"]) ?? ""
      )
    );
  }
  async #readPage(next, credentials) {
    let answer = await this.#page(next);
    if (_CanadaPostAccount.#unauthorized(answer.status, answer.body)) {
      await this.#renew(credentials);
      answer = await this.#page(next);
      if (_CanadaPostAccount.#unauthorized(answer.status, answer.body)) {
        throw new SignInRejectedError("Canada Post refused the renewed session.");
      }
    }
    const page = asObject2(asObject2(answer.body)["data"])["listTrackSyncItems"];
    if (answer.status !== 200 || !isObject2(page)) {
      throw new UnexpectedResponseError(`Canada Post list answered HTTP ${answer.status}.`);
    }
    return page;
  }
  /** Every live, own tracked item on the account. */
  async listItems(credentials) {
    if (this.#tokens === null) {
      this.#renewed = true;
      await this.signIn(credentials);
    } else if (this.#tokens.expiresAt !== null && this.clock.now().getTime() >= this.#tokens.expiresAt - REFRESH_MARGIN_MS) {
      await this.#renew(credentials);
    }
    const items = [];
    let next = null;
    for (let pageNumber = 0; pageNumber < MAX_PAGES; pageNumber += 1) {
      const page = await this.#readPage(next, credentials);
      for (const item of requiredList2(page, "items", "Canada Post's parcel list")) {
        if (isObject2(item) && text(item["trackId"]) !== null && item["deleted"] !== true && item["isFlaggedAsNotMine"] !== true) {
          items.push(item);
        }
      }
      next = text(page["nextToken"]);
      if (next === null) {
        return items;
      }
    }
    throw new UnexpectedResponseError("Canada Post list pagination did not end.");
  }
};

// providers/canadapost/email-rules.ts
var CANADAPOST_EMAIL_RULES = [
  {
    id: "parcel-capost",
    name: "Canada Post delivery notifications",
    kind: "parcel",
    senders: {
      addresses: ["donotreply@canadapost.postescanada.ca"]
    },
    carrier: "canadapost",
    extract: {
      tracking_number: [
        {
          pattern: "\\b(?<tracking_number>\\d{16}|[A-Z]{2}\\d{9}CA)\\b"
        }
      ]
    },
    status_keywords: [
      {
        status: "delivered",
        patterns: ["delivery notification|has been delivered|livré"],
        in: ["subject"]
      },
      {
        status: "at_pickup_point",
        patterns: ["ready for pick ?up|pick up at"]
      }
    ],
    default_status: "in_transit",
    tests: [
      {
        fixture: "capost-delivered.eml",
        expect: [
          {
            ruleId: "parcel-capost",
            carrier: "canadapost",
            trackingNumbers: ["7012345678901230"],
            status: "delivered"
          }
        ]
      }
    ]
  }
];

// providers/canadapost/status.ts
var CARRIER_ID = "canadapost";
var lookUp = (vocabulary, value) => value === null ? null : ruleStatus2(CARRIER_ID, `${vocabulary}:${value}`);
function mapParcelStatus(value) {
  return lookUp("status", value);
}
function mapEvent(event) {
  return lookUp("cd", text(event["cd"])) ?? lookUp("type", text(event["type"])?.toUpperCase() ?? null);
}
function resolveStatus2(detail, newestFirst2, report) {
  if (detail["delivered"] === true) {
    return "delivered";
  }
  const raw = text(detail["status"]);
  let status = mapParcelStatus(raw);
  if (status === null) {
    status = newestFirst2.map(mapEvent).find((mapped) => mapped !== null) ?? null;
    if (status === null && raw !== null) {
      report(raw);
    }
  }
  const returned = detail["returnedToSender"] === true || detail["returnPinIndicator"] === true;
  return returned && status !== "delivered" ? "returning" : status;
}

// providers/canadapost/tracking.ts
var CARRIER_ID2 = "canadapost";
var TRACKING_HOST = "www.canadapost-postescanada.ca";
var PLAUSIBLE = carrierPattern2("canadapost");
var detailHeaders = () => ({
  authorization: carrierKey2(CARRIER_ID2, "tracking_basic_auth"),
  referer: `https://${TRACKING_HOST}/track-reperage/en`,
  "x-requested-with": "XMLHttpRequest",
  accept: "application/vnd.cpc.trackweb-v1+json"
});
async function lookUp2(http, pin) {
  const url = new URL(
    `https://${TRACKING_HOST}/track-reperage/rs/track/json/package/${encodeURIComponent(pin)}/detail`
  );
  const response = await http.request(url, { headers: detailHeaders() });
  if (response.status !== 200 && response.status !== 206) {
    throw new TransientError(`Canada Post tracking answered HTTP ${response.status}.`);
  }
  const body2 = readJson2(response, "Canada Post tracking");
  if (!isObject2(body2)) {
    throw new UnexpectedResponseError("Canada Post tracking did not answer with an object.");
  }
  if (body2["error"] !== void 0 && body2["error"] !== null) {
    return null;
  }
  return "pin" in body2 ? body2 : null;
}
function eventTime(event, zone) {
  const stamp = asObject2(event["datetime"]);
  const date = text(stamp["date"]);
  if (date === null) {
    return null;
  }
  const time = /^(\d{2}):?(\d{2})(?::?(\d{2}))?/.exec(text(stamp["time"]) ?? "");
  const clock = time === null ? "00:00:00" : `${time[1]}:${time[2]}:${time[3] ?? "00"}`;
  const offset = text(stamp["zoneOffset"]);
  if (offset !== null && /^(Z|[+-]\d{2}:?\d{2})$/.test(offset)) {
    const parsed = /* @__PURE__ */ new Date(`${date.slice(0, 10)}T${clock}${offset}`);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  return parseLocal2(`${date.slice(0, 10)}T${clock}`, zone);
}
function datedNewestFirst(detail, zone) {
  const dated = asArray2(detail["events"]).filter(isObject2).map((event) => ({ at: eventTime(event, zone), event }));
  return [
    ...dated.filter((d) => d.at !== null).sort((a, b) => Date.parse(b.at ?? "") - Date.parse(a.at ?? "")),
    ...dated.filter((d) => d.at === null)
  ];
}
function history(dated, lang) {
  const events = [];
  for (const { at, event } of dated) {
    const rawStatus = text(event[lang === "fr" ? "descFr" : "descEn"]) ?? text(event["descEn"]) ?? text(event["cd"]);
    if (at !== null && rawStatus !== null) {
      const address = asObject2(event["locationAddr"]);
      events.push({
        at,
        rawStatus,
        status: mapEvent(event),
        location: joinParts2(text(address["city"]), text(address["regionCd"]))
      });
    }
  }
  return events;
}
function window(detail, zone) {
  const expected = asObject2(detail["expectedDlvryDateTime"]);
  const day = text(expected["revisedDate"]) ?? text(expected["dlvryDate"]);
  if (day === null) {
    return { from: null, to: null };
  }
  const bounds = asObject2(detail["expectedDlvryWindow"]);
  const at = (time) => parseLocal2(`${day.slice(0, 10)}T${time ?? "00:00"}`, zone);
  const start = text(bounds["dlvryWindowStartTime"]);
  const end = text(bounds["dlvryWindowEndTime"]) ?? (bounds["dlvryWindowEOD"] === true ? "23:59" : null);
  return {
    from: at(start === null ? null : start.slice(0, 5)),
    to: end === null ? null : at(end.slice(0, 5))
  };
}
function pickupPoint(dated) {
  for (const { event } of dated) {
    const name = text(event["retailNmEn"]);
    if (name !== null) {
      return joinParts2(name, text(asObject2(event["locationAddr"])["city"]));
    }
  }
  return null;
}
function toSnapshot(detail, pin, options2, report) {
  const dated = datedNewestFirst(detail, options2.zone);
  const status = resolveStatus2(
    detail,
    dated.map((d) => d.event),
    report
  );
  const delivered = detail["delivered"] === true || status === "delivered";
  const planned = delivered ? { from: null, to: null } : window(detail, options2.zone);
  const deliveredEvent = dated.find((d) => d.at !== null && mapEvent(d.event) === "delivered");
  return snapshot2({
    carrier: CARRIER_ID2,
    trackingNumber: pin,
    status,
    rawStatus: text(detail["status"]),
    delivered,
    deliveredAt: delivered ? deliveredEvent?.at ?? parseLocal2(text(detail["actualDlvryDate"]), options2.zone) : null,
    expectedFrom: planned.from,
    expectedTo: planned.to,
    pickup: status === "at_pickup_point",
    pickupPoint: status === "at_pickup_point" ? pickupPoint(dated) : null,
    url: rulesTrackingUrl2(CARRIER_ID2, pin, options2.lang),
    sender: text(detail["custNm"]),
    history: history(dated, options2.lang),
    raw: detail
  });
}

// providers/canadapost/check-digits.ts
var FORMATS = [
  // Canada Post (16)
  {
    pattern: /^(?<SerialNumber>(?<OriginId>([0-9]){7})([0-9]){8})(?<CheckDigit>[0-9])$/u,
    checksum: {
      name: "mod10",
      modulo: 10,
      evens_multiplier: 3,
      odds_multiplier: 1,
      reverse: false
    }
  },
  // S10 (CA)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>CA)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/canadapost/index.ts
var configSchema = z3.looseObject({
  /** Zone for dates Canada Post gives without an offset (the delivery day). */
  timeZone: z3.string().refine(isTimeZone2, "Not a known time zone.").optional().meta({ title: "Time zone" }),
  language: z3.enum(["en", "fr"]).optional().meta({ title: "Language" })
});
var secretSchema = z3.object({
  username: z3.string().min(1).meta({ title: "Username" }),
  password: z3.string().min(1).meta({ title: "Password" })
}).nullable();
function options(config) {
  return { zone: config.timeZone ?? "America/Toronto", lang: config.language ?? "en" };
}
async function track(context, barcodes) {
  const report = unknownReporter2(context, "status_code", { once: false });
  const opts = options(context.config);
  return trackEach2(barcodes, PLAUSIBLE, async (pin) => {
    const detail = await lookUp2(context.http, pin);
    return detail === null ? null : toSnapshot(detail, pin, opts, report);
  });
}
var DETAIL_LIMIT = 25;
async function fetchAccount(context) {
  if (context.secret === null) {
    throw new SignInRejectedError("The Canada Post account needs a username and password.");
  }
  const account = new CanadaPostAccount(
    context.http,
    context.clock,
    context.session,
    context.logger
  );
  const items = await account.listItems(context.secret);
  const report = unknownReporter2(context, "status_code", { once: false });
  const opts = options(context.config);
  const snapshots = [];
  let details = 0;
  for (const item of items) {
    const pin = text(item["trackId"]) ?? "";
    if (!PLAUSIBLE.test(pin)) {
      continue;
    }
    const detail = details < DETAIL_LIMIT ? await lookUp2(context.http, pin) : null;
    details += 1;
    snapshots.push(
      detail === null ? snapshot2({
        carrier: CARRIER_ID2,
        trackingNumber: pin,
        status: null,
        rawStatus: null,
        raw: { account: item }
      }) : toSnapshot({ ...detail, account: item }, pin, opts, report)
    );
  }
  return { snapshots, complete: true };
}
var canadapost = defineCarrier2({
  id: CARRIER_ID2,
  checkTrackingNumber,
  emailRules: CANADAPOST_EMAIL_RULES,
  configSchema,
  secretSchema,
  signIn: [
    { type: "credentials", kinds: ["account"] },
    // Public tracking needs no sign-in.
    { type: "none", kinds: ["tracking"] }
  ],
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 4e3, burst: 2 },
      [TOKEN_HOST]: { intervalMs: 3e4, burst: 1 },
      [LIST_HOST]: { intervalMs: 1e4, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track,
  fetchAccount
});

// canadapost.entry.ts
var values = Object.values(canadapost_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/canadapost/index.ts must export one provider");
}
var canadapost_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  canadapost_entry_default as default
};
