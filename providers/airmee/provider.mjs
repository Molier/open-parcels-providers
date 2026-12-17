// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/airmee/index.ts
var airmee_exports = {};
__export(airmee_exports, {
  airmee: () => airmee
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

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var epochIso2 = server.epochIso;
var isObject2 = server.isObject;
var newestFirst2 = server.newestFirst;
var objects2 = server.objects;
var readJson2 = server.readJson;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/airmee/account.ts
import { z as z2 } from "zod";
var CUSTOMER = "https://api.airmee.com/customer";
var TEMP_TOKEN = "TEMP_TOKEN";
async function post(http, path, body, token) {
  return http.request(new URL(`${CUSTOMER}/${path}`), {
    method: "POST",
    headers: { authorization: token, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}
function field(payload, key) {
  const value = isObject2(payload) ? text(payload[key], { numbers: false }) : null;
  if (value === null) {
    throw new UnexpectedResponseError(`Airmee answered without ${key}.`);
  }
  return value;
}
var REFUSED = /* @__PURE__ */ new Set([400, 401, 422]);
function checked(response, what) {
  if (REFUSED.has(response.status)) {
    throw new SignInRejectedError(`Airmee refused the ${what} (HTTP ${response.status}).`);
  }
  if (response.status >= 400 && response.status < 500) {
    throw new UnexpectedResponseError(`Airmee's ${what} answered HTTP ${response.status}.`);
  }
  if (response.status !== 200) {
    throw new TransientError(`Airmee's ${what} answered HTTP ${response.status}.`);
  }
  return readJson2(response, "Airmee");
}
function tokensOf(payload) {
  return {
    accessToken: field(payload, "access_token"),
    refreshToken: field(payload, "refresh_token")
  };
}
function smsSignIn() {
  return {
    type: "interactive",
    id: "sms_code",
    label: "Airmee account (code by text message)",
    kinds: ["account"],
    start: () => Promise.resolve({
      step: {
        kind: "form",
        fields: [
          { name: "country_code", label: "Country code (e.g. +46)", type: "tel" },
          { name: "phone_number", label: "Phone number", type: "tel" }
        ],
        message: "The phone number Airmee delivers to. Airmee texts a code to it."
      },
      state: null
    }),
    async continue(context, rawState, input) {
      if (rawState === null) {
        const phone = {
          country_code: (input["country_code"] ?? "").trim(),
          phone_number: (input["phone_number"] ?? "").trim()
        };
        const sent = checked(
          await post(context.http, "register/sendOtp", phone, TEMP_TOKEN),
          "phone number"
        );
        return {
          step: {
            kind: "otp_code",
            channel: "sms",
            destination: `…${phone.phone_number.slice(-2)}`
          },
          state: {
            ...phone,
            tempToken: field(sent, "temp_token"),
            hash: field(sent, "otp_hash_code")
          }
        };
      }
      const state = asObject2(rawState);
      const verified = checked(
        await post(
          context.http,
          "register/verifyOtp",
          {
            country_code: state["country_code"] ?? "",
            phone_number: state["phone_number"] ?? "",
            otp_code: (input["code"] ?? "").trim(),
            otp_hash_code: state["hash"] ?? ""
          },
          text(state["tempToken"]) ?? ""
        ),
        "code"
      );
      return { secret: tokensOf(verified) };
    }
  };
}
var tokensSchema = z2.object({
  accessToken: z2.string().trim().min(1),
  refreshToken: z2.string().trim().min(1)
});
var Session = class {
  constructor(deps, signedIn) {
    this.deps = deps;
    this.#stored = new BoundSession(deps.session, tokensSchema, signedIn.refreshToken);
    this.#tokens = this.#stored.load() ?? signedIn;
  }
  deps;
  #tokens;
  #stored;
  get access() {
    return this.#tokens.accessToken;
  }
  /** Rotates both tokens, once per refused access token. Only a 401 means "sign in again". */
  async refresh() {
    const response = await post(
      this.deps.http,
      "register/refreshToken",
      { refresh_token: this.#tokens.refreshToken },
      TEMP_TOKEN
    );
    if (response.status === 401) {
      throw new SignInRejectedError("Airmee no longer accepts the sign-in.");
    }
    if (response.status !== 200) {
      throw new TransientError(`Airmee's token refresh answered HTTP ${response.status}.`);
    }
    this.#tokens = tokensOf(readJson2(response, "Airmee"));
    await this.#stored.save(this.#tokens);
  }
};
async function list(deps, session, path) {
  for (const retry of [false, true]) {
    const response = await deps.http.request(new URL(`${CUSTOMER}/${path}`), {
      headers: { authorization: session.access, accept: "application/json" }
    });
    if (response.status === 401 && !retry) {
      await session.refresh();
      continue;
    }
    if (response.status === 401) {
      throw new SignInRejectedError("Airmee refused a freshly renewed token.");
    }
    if (response.status !== 200) {
      throw new TransientError(`Airmee's ${path} answered HTTP ${response.status}.`);
    }
    const payload = readJson2(response, "Airmee");
    if (!Array.isArray(payload)) {
      throw new UnexpectedResponseError(`Airmee's ${path} is not a list.`);
    }
    return objects2(payload);
  }
  return [];
}
async function fetchAirmeeAccount(deps, signedIn, toSnapshot) {
  const session = new Session(deps, signedIn);
  const seen = /* @__PURE__ */ new Set();
  const snapshots = [];
  for (const path of ["deliveries", "deliveries/completed"]) {
    for (const order of await list(deps, session, path)) {
      const reference = text(order["id"]) ?? text(order["receipt_id"]);
      if (reference === null || seen.has(reference)) {
        continue;
      }
      seen.add(reference);
      snapshots.push(toSnapshot(order, reference));
    }
  }
  return { snapshots, complete: true };
}

// providers/airmee/index.ts
var CARRIER_ID = "airmee";
var HOST = "api.airmee.com";
var ORIGIN = "https://tracking.airmee.com";
var PLAUSIBLE = carrierPattern2("airmee");
var NOT_A_STAGE = "EDIT";
function stageOf(value) {
  if (value.toUpperCase() === NOT_A_STAGE) {
    return void 0;
  }
  return ruleStatus2(CARRIER_ID, value) ?? void 0;
}
async function lookUp(http, hash, token) {
  const url = new URL(`https://${HOST}/track/track_by_url`);
  url.searchParams.set("tracking_url", token);
  url.searchParams.set("phone_number_hash", hash);
  const response = await http.request(url, {
    headers: { accept: "application/json", origin: ORIGIN, referer: `${ORIGIN}/` }
  });
  if (response.status === 401 || response.status === 403) {
    throw new SignInRejectedError("Airmee refused the phone number hash.");
  }
  if (response.status !== 200) {
    throw new TransientError(`Airmee tracking answered HTTP ${response.status}.`);
  }
  const orders = readObject(response, "Airmee tracking")["order_details"];
  if (!Array.isArray(orders)) {
    throw new UnexpectedResponseError("Airmee tracking answered without an order list.");
  }
  const order = asArray2(orders)[0];
  if (order === void 0) {
    return null;
  }
  if (!isObject2(order)) {
    throw new UnexpectedResponseError("Airmee tracking listed something that is not an order.");
  }
  return order;
}
function timeline(raw) {
  return asArray2(raw["new_timeline"]).filter(isObject2);
}
function history(events) {
  const result = [];
  for (const event of events) {
    const at = epochIso2(event["time_of_event"], "s", { plausible: true });
    const code = text(event["courier_status"]);
    if (at === null || code === null) {
      continue;
    }
    result.push({ at, rawStatus: code, status: stageOf(code) ?? null, location: null });
  }
  return newestFirst2(result);
}
function airmeeSnapshot(raw, token, report) {
  const events = timeline(raw);
  const latest = events.at(-1) ?? {};
  const rawStatus = text(latest["courier_status"]) ?? text(raw["courier_status_formatted"]);
  const codes = events.map((event) => text(event["courier_status"]));
  for (const code of events.length === 0 ? [rawStatus] : codes) {
    if (code !== null && stageOf(code) === void 0 && code.toUpperCase() !== NOT_A_STAGE) {
      report(code);
    }
  }
  const status = [rawStatus, ...codes.slice(0, -1).reverse()].map((code) => code === null ? void 0 : stageOf(code)).find((mapped) => mapped !== void 0) ?? null;
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: token,
    status,
    rawStatus,
    delivered,
    deliveredAt: delivered ? epochIso2(
      [...events].reverse().find((event) => stageOf(text(event["courier_status"]) ?? "") === "delivered")?.["time_of_event"],
      "s"
    ) : null,
    // The drop-off window's unit and zone have never been confirmed on the wire; not read yet.
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl2(CARRIER_ID, token),
    sender: text(raw["sender_name"]),
    history: history(events),
    raw
  });
}
var configSchema = z3.looseObject({});
var secretSchema = z3.object({
  phoneNumberHash: z3.string().min(1).optional().meta({ title: "Phone number (hashed)" }),
  accessToken: z3.string().min(1).optional().meta({ title: "Access token" }),
  refreshToken: z3.string().min(1).optional().meta({ title: "Refresh token" })
});
var airmee = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: [smsSignIn(), { type: "api_key", kinds: ["tracking"] }],
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  async fetchAccount(context) {
    const { accessToken, refreshToken } = context.secret;
    if (accessToken === void 0 || refreshToken === void 0) {
      throw new SignInRejectedError("Sign in to your Airmee account first.");
    }
    return fetchAirmeeAccount(context, { accessToken, refreshToken }, (raw, reference) => ({
      // The inbox has no tracking-link token; the order id stands in, and there is no page.
      ...airmeeSnapshot(raw, reference, (code) => {
        context.reportUnknown("status_code", code);
      }),
      url: null
    }));
  },
  track: (context, barcodes) => trackEach2(barcodes, PLAUSIBLE, async (token) => {
    const hash = context.secret.phoneNumberHash;
    if (hash === void 0) {
      throw new SignInRejectedError("Enter the phone number hash from the tracking page.");
    }
    const raw = await lookUp(context.http, hash, token);
    return raw === null ? null : airmeeSnapshot(raw, token, (code) => {
      context.reportUnknown("status_code", code);
    });
  })
});

// airmee.entry.ts
var values = Object.values(airmee_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/airmee/index.ts must export one provider");
}
var airmee_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  airmee_entry_default as default
};
