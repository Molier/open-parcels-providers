// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/acs_courier/index.ts
var acs_courier_exports = {};
__export(acs_courier_exports, {
  acsCourier: () => acsCourier
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var RateLimitedError2 = server.RateLimitedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var asObject2 = server.asObject;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var localDay2 = server.localDay;
var newestFirst2 = server.newestFirst;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/acs_courier/lookup.ts
var API_HOST = "api.acscourier.net";
var SITE_HOST = "www.acscourier.net";
var SITE_ORIGIN = `https://${SITE_HOST}`;
var TRACKING_PAGE = `${SITE_ORIGIN}/en/quick-access/non-registered-users/track-and-trace/`;
var TOKEN_PATTERN = /publictoken\s*=\s*["']([^"']+)["']/i;
var REFUSED_PAUSE_SECONDS = 30 * 60;
async function freshToken(http) {
  const response = await http.request(new URL(TRACKING_PAGE), {
    headers: { accept: "text/html" }
  });
  if (response.status !== 200) {
    throw new TransientError(`ACS Courier's tracking page answered HTTP ${response.status}.`);
  }
  const token = TOKEN_PATTERN.exec(response.body)?.[1];
  if (token === void 0) {
    throw new UnexpectedResponseError("ACS Courier's tracking page carried no lookup token.");
  }
  return token;
}
function storedToken(session) {
  const stored = session.load();
  return isObject2(stored) && typeof stored["token"] === "string" ? stored["token"] : null;
}
async function ask(http, barcode, token) {
  return http.request(
    new URL(`https://${API_HOST}/api/parcels/search/${encodeURIComponent(barcode)}`),
    {
      headers: {
        accept: "application/json",
        "x-encrypted-key": token,
        "x-country": "GR",
        origin: SITE_ORIGIN,
        referer: `${SITE_ORIGIN}/`
      }
    }
  );
}
async function lookUp(http, session, barcode, run = { fetched: false }) {
  const fetch = async () => {
    run.fetched = true;
    return freshToken(http);
  };
  const stored = storedToken(session);
  let token = stored ?? await fetch();
  let response = await ask(http, barcode, token);
  if ((response.status === 401 || response.status === 403) && !run.fetched) {
    token = await fetch();
    response = await ask(http, barcode, token);
  }
  if (response.status === 401 || response.status === 403) {
    await session.save(null);
    throw new RateLimitedError2("ACS Courier refused a fresh lookup token.", REFUSED_PAUSE_SECONDS);
  }
  if (token !== stored) await session.save({ token });
  const isJson = (response.headers.get("content-type") ?? "").toLowerCase().includes("json");
  if (response.status === 404 && isJson) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`ACS Courier tracking answered HTTP ${response.status}.`);
  }
  const items = readObject(response, "ACS Courier tracking")["items"];
  if (!Array.isArray(items)) {
    throw new UnexpectedResponseError("ACS Courier tracking answered without an item list.");
  }
  const item = asArray2(items)[0];
  if (item === void 0) {
    return null;
  }
  if (!isObject2(item)) {
    throw new UnexpectedResponseError(
      "ACS Courier tracking listed something that is not a parcel."
    );
  }
  const status = item["shipmentStatusId"];
  const unknown = (status === void 0 || status === 0) && asArray2(item["statusHistory"]).length === 0;
  return unknown ? null : item;
}

// providers/acs_courier/index.ts
var CARRIER_ID = "acs_courier";
var ZONE = "Europe/Athens";
var PLAUSIBLE = carrierPattern2("acs_courier");
var MIDNIGHT = /^\d{4}-\d{2}-\d{2}(?:[T ]00:00(?::00(?:\.0+)?)?)?$/;
var pidStatus = (pid) => ruleStatus2(CARRIER_ID, `controlPid:${pid}`);
function eventStatus(event, report) {
  const pid = event["controlPid"];
  if (typeof pid !== "number") {
    return null;
  }
  const own2 = pidStatus(pid);
  if (own2 === "unknown") {
    return null;
  }
  const parent = event["controlParentPid"];
  const inherited = typeof parent === "number" ? pidStatus(parent) : null;
  const mapped = own2 ?? (inherited === "unknown" ? null : inherited);
  if (mapped === null) {
    report(`controlPid:${pid}`);
  }
  return mapped;
}
function datedEvents(raw) {
  const dated = [];
  for (const entry of asArray2(raw["statusHistory"])) {
    const event = asObject2(entry);
    const at = isoTime2(event["controlPointDate"], { naive: { zone: ZONE } });
    if (at !== null) {
      dated.push({ at, event });
    }
  }
  return dated.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
var label = (event) => text(event["controlPoint"]) ?? text(event["description"]);
function acsSnapshot(raw, barcode, report) {
  const events = datedEvents(raw);
  const mapped = events.map(({ at, event }) => ({ at, event, status: eventStatus(event, report) }));
  const statusId = raw["shipmentStatusId"];
  const fromId = typeof statusId === "number" ? ruleStatus2(CARRIER_ID, `shipmentStatusId:${statusId}`) : null;
  const newestMapped = [...mapped].reverse().find((entry) => entry.status !== null);
  const status = fromId ?? newestMapped?.status ?? null;
  if (status === null && typeof statusId === "number") {
    report(`shipmentStatusId:${statusId}`);
  }
  const stamping = [...mapped].reverse().find((entry) => entry.status === status && status !== null) ?? mapped.at(-1);
  const delivered = status === "delivered";
  const eta = delivered ? null : isoTime2(raw["expectedDeliveryDate"], { naive: { zone: ZONE } });
  const history = mapped.flatMap(({ at, event, status: eventMapped }) => {
    const rawStatus = label(event);
    return rawStatus === null ? [] : [{ at, rawStatus, status: eventMapped, location: null }];
  });
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    externalRef: echoRef2(text(raw["trackingNumber"]), barcode),
    status,
    rawStatus: (stamping === void 0 ? null : label(stamping.event)) ?? (typeof statusId === "number" ? String(statusId) : null),
    delivered,
    deliveredAt: delivered ? isoTime2(raw["deliveryDate"], { naive: { zone: ZONE } }) ?? stamping?.at ?? null : null,
    // A bare date (midnight) means the whole local day; a real time stays a point estimate.
    expectedFrom: eta,
    expectedTo: eta !== null && MIDNIGHT.test(text(raw["expectedDeliveryDate"]) ?? "") ? localDay2(eta, ZONE)?.to ?? null : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    sender: text(raw["sender"]),
    receiver: text(raw["recipientName"]) ?? text(raw["recipient"]),
    history: newestFirst2(history),
    raw
  });
}
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
var acsCourier = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [API_HOST]: { intervalMs: 5e3, burst: 2 },
      [SITE_HOST]: { intervalMs: 6e4, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track: (context, barcodes) => {
    const run = { fetched: false };
    return trackEach2(barcodes, PLAUSIBLE, async (barcode) => {
      const raw = await lookUp(context.http, context.session, barcode, run);
      return raw === null ? null : acsSnapshot(raw, barcode, (key) => {
        context.reportUnknown("status_code", key);
      });
    });
  }
});

// acs_courier.entry.ts
var values = Object.values(acs_courier_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/acs_courier/index.ts must export one provider");
}
var acs_courier_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  acs_courier_entry_default as default
};
