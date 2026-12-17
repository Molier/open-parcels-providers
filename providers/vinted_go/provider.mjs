// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/vinted_go/index.ts
var vinted_go_exports = {};
__export(vinted_go_exports, {
  vintedGo: () => vintedGo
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
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var objects2 = server.objects;
var own2 = server.own;
var readJson2 = server.readJson;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/vinted_go/account.ts
import { createHash } from "node:crypto";
var MEMBERS = "https://carrier.vintedgo.com/members";
function verificationToken(pasted) {
  const value = pasted.trim();
  const match = /[?&]token=([^&\s#]+)/.exec(value);
  if (match?.[1] === void 0) {
    return value;
  }
  try {
    return decodeURIComponent(match[1]);
  } catch {
    throw new SignInRejectedError("The pasted link is not a Vinted Go verification link.");
  }
}
function maskEmail(email) {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, 1)}***@${domain}`;
}
async function post(http, path, body) {
  return http.request(new URL(`${MEMBERS}/${path}`), {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body)
  });
}
function tokenPair(payload) {
  const session = isObject2(payload) ? text(payload["session_token"]) : null;
  const refresh = isObject2(payload) ? text(payload["refresh_token"]) : null;
  if (session === null || refresh === null) {
    throw new UnexpectedResponseError("Vinted Go answered without a token pair.");
  }
  return { session, refresh };
}
function emailSignIn() {
  return {
    type: "interactive",
    id: "email_link",
    label: "Vinted Go account (emailed sign-in link)",
    kinds: ["account"],
    start: () => Promise.resolve({
      step: {
        kind: "form",
        fields: [{ name: "email", label: "Email", type: "email" }],
        message: "The email address of your Vinted Go account. Vinted Go sends a link to it."
      },
      state: null
    }),
    async continue(context, state, input) {
      if (state === null) {
        const email = (input["email"] ?? "").trim();
        const response2 = await post(context.http, "registrations", { email });
        if (response2.status !== 200) {
          throw new TransientError(`Vinted Go's sign-in answered HTTP ${response2.status}.`);
        }
        return {
          step: { kind: "email_link", destination: maskEmail(email) },
          state: { sent: true }
        };
      }
      const response = await post(context.http, "registrations/confirm", {
        token: verificationToken(input["code"] ?? "")
      });
      if ([400, 401, 404, 422].includes(response.status)) {
        throw new SignInRejectedError("Vinted Go refused the link; it may have expired.");
      }
      if (response.status !== 200) {
        throw new TransientError(`Vinted Go's confirmation answered HTTP ${response.status}.`);
      }
      return { secret: { refreshToken: tokenPair(readJson2(response, "Vinted Go")).refresh } };
    }
  };
}
var fingerprint = (value) => createHash("sha256").update(value).digest("hex").slice(0, 16);
var Session = class {
  constructor(deps, signedInWith) {
    this.deps = deps;
    const saved = asObject2(deps.session.load());
    const base = fingerprint(signedInWith);
    const refresh = text(saved["refresh"]);
    this.#stored = saved["base"] === base && refresh !== null ? { base, refresh, session: text(saved["session"]) } : { base, refresh: signedInWith, session: null };
  }
  deps;
  #stored;
  async token() {
    return this.#stored.session ?? this.refresh();
  }
  /** Whether this run has minted a session token already. */
  renewed = false;
  /** Mints a new session token. Only an outright refusal is a sign-in problem. */
  async refresh() {
    this.renewed = true;
    const response = await post(this.deps.http, "sessions/refresh", {
      refresh_token: this.#stored.refresh
    });
    if ([400, 401, 403].includes(response.status)) {
      throw new SignInRejectedError("Vinted Go no longer accepts the sign-in.");
    }
    if (response.status !== 200) {
      throw new TransientError(`Vinted Go's session refresh answered HTTP ${response.status}.`);
    }
    const pair = tokenPair(readJson2(response, "Vinted Go"));
    this.#stored = { ...this.#stored, refresh: pair.refresh, session: pair.session };
    await this.deps.session.save(this.#stored);
    return pair.session;
  }
};
async function shipments(deps, session) {
  for (const retry of [false, true]) {
    const token = retry ? await session.refresh() : await session.token();
    const response = await deps.http.request(new URL(`${MEMBERS}/shipments`), {
      headers: { accept: "application/json", authorization: `Bearer ${token}` }
    });
    if (response.status === 401 && !retry && !session.renewed) {
      continue;
    }
    if (response.status === 401) {
      throw new SignInRejectedError("Vinted Go refused a fresh session.");
    }
    if (response.status !== 200) {
      throw new TransientError(`Vinted Go's shipments answered HTTP ${response.status}.`);
    }
    const payload = readJson2(response, "Vinted Go");
    if (!Array.isArray(payload)) {
      throw new UnexpectedResponseError("Vinted Go's shipments are not a list.");
    }
    return objects2(payload);
  }
  return [];
}
var DIRECTION = {
  recipient: "receiving",
  sender: "sending"
};
var DETAIL_LIMIT = 25;
async function fetchVintedAccount(deps, refreshToken, timeline) {
  const session = new Session(deps, refreshToken);
  const snapshots = [];
  const report = (group) => {
    deps.reportUnknown("group", group);
  };
  let complete = true;
  let details = 0;
  for (const shipment of await shipments(deps, session)) {
    const code = text(shipment["tracking_code"]);
    const contact = text(shipment["contact_type"]) ?? "";
    const direction = own2(DIRECTION, contact);
    if (code === null || direction === void 0) {
      if (code !== null) {
        deps.reportUnknown("contact_type", contact);
      }
      complete = false;
      continue;
    }
    const finished = text(shipment["status_group"]) === "completed";
    const wantEvents = !finished && details < DETAIL_LIMIT;
    details += wantEvents ? 1 : 0;
    const events = wantEvents ? await timeline.lookUp(deps.http, code) : null;
    const base = events === null ? snapshot2({
      carrier: "vinted_go",
      trackingNumber: code,
      // The finished shipment's resolution, in the shared table as `resolution:<value>`.
      status: ruleStatus2("vinted_go", `resolution:${text(shipment["resolution"]) ?? ""}`),
      rawStatus: text(shipment["shipment_state"]),
      url: rulesTrackingUrl2("vinted_go", code)
    }) : timeline.toSnapshot(events, code, report);
    snapshots.push({
      ...base,
      direction,
      pickupPoint: text(asObject2(shipment["point"])["name"]),
      // The locker's pick-up code opens a locker: it never goes into the stored payload.
      raw: { ...shipment, resolved_pick_up_code: void 0, tracking_events: events ?? [] }
    });
  }
  return { snapshots, complete };
}

// providers/vinted_go/index.ts
var LOCAL_TIME = { naive: { zone: "Europe/Paris" }, epoch: "ms" };
var CARRIER_ID = "vinted_go";
var API_HOST = "carrier.vintedgo.com";
var BARCODE_PATTERN = carrierPattern2("vinted_go");
var configSchema = z2.looseObject({});
var secretSchema = z2.object({ refreshToken: z2.string().min(1).meta({ title: "Refresh token" }) }).nullable();
async function lookUp(http, barcode) {
  const url = new URL(
    `https://${API_HOST}/members/public/v1/tracking_events/${encodeURIComponent(barcode)}`
  );
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status === 404) {
    return null;
  }
  expectStatus2(response, "Vinted Go", 200);
  const payload = readJson2(response, "Vinted Go");
  if (!isObject2(payload) || !Array.isArray(payload["tracking_events"])) {
    throw new UnexpectedResponseError("Vinted Go answered without a timeline.");
  }
  const events = objects2(payload["tracking_events"]);
  return events.length === 0 ? null : events;
}
function mapGroup(group) {
  return ruleStatus2(CARRIER_ID, group);
}
function history(events) {
  const entries = [];
  for (const event of events) {
    const at = isoTime2(event["timestamp"], LOCAL_TIME);
    const group = text(event["group"]);
    const rawStatus = text(event["message"]) ?? group;
    if (at !== null && rawStatus !== null) {
      entries.push({ at, status: mapGroup(group), rawStatus, location: null });
    }
  }
  return entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function latest(events) {
  const time = (event) => Date.parse(isoTime2(event["timestamp"], LOCAL_TIME) ?? "") || 0;
  return events.reduce(
    (best, event) => best === void 0 || time(event) >= time(best) ? event : best,
    void 0
  );
}
function vintedSnapshot(events, barcode, report) {
  const current = latest(events);
  const group = current === void 0 ? null : text(current["group"]);
  const status = mapGroup(group);
  if (group !== null && status === null) {
    report(group);
  }
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: current === void 0 ? null : text(current["message"]) ?? group,
    delivered,
    deliveredAt: delivered && current !== void 0 ? isoTime2(current["timestamp"], LOCAL_TIME) : null,
    pickup: status === "at_pickup_point",
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history: history(events),
    raw: { tracking_events: events }
  });
}
function track(context, barcodes) {
  const report = (group) => {
    context.reportUnknown("group", group);
  };
  return trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const events = await lookUp(context.http, barcode);
    return events === null ? null : vintedSnapshot(events, barcode, report);
  });
}
var vintedGo = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: [emailSignIn(), { type: "none", kinds: ["tracking"] }],
  http: {
    limits: { [API_HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track,
  async fetchAccount(context) {
    if (context.secret === null) {
      throw new SignInRejectedError("Sign in to your Vinted Go account first.");
    }
    return fetchVintedAccount(context, context.secret.refreshToken, {
      lookUp,
      toSnapshot: vintedSnapshot
    });
  }
});

// vinted_go.entry.ts
var values = Object.values(vinted_go_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/vinted_go/index.ts must export one provider");
}
var vinted_go_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  vinted_go_entry_default as default
};
