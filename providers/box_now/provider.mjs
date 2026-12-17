// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/box_now/index.ts
var box_now_exports = {};
__export(box_now_exports, {
  boxNow: () => boxNow
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asArray2 = server.asArray;
var carrierPattern2 = server.carrierPattern;
var defineCarrier2 = server.defineCarrier;
var isObject2 = server.isObject;
var isoTime2 = server.isoTime;
var newestFirst2 = server.newestFirst;
var readObject = server.readObject;
var requiredList2 = server.requiredList;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/box_now/index.ts
var CARRIER_ID = "box_now";
var PLAUSIBLE = carrierPattern2("box_now");
var COUNTRIES = {
  // `locale` picks the country's tracking page in the shared rules.
  gr: { tld: "gr", locale: "el", zone: "Europe/Athens" },
  bg: { tld: "bg", locale: "bg", zone: "Europe/Sofia" },
  hr: { tld: "hr", locale: "hr", zone: "Europe/Zagreb" },
  cy: { tld: "cy", locale: "el-CY", zone: "Asia/Nicosia" }
};
var apiHost = (country) => `api-production.boxnow.${COUNTRIES[country].tld}`;
var stateStatus = (state) => ruleStatus2(CARRIER_ID, `state:${state}`);
var eventStatus = (type) => ruleStatus2(CARRIER_ID, `event:${type}`);
async function lookUp(http, country, barcode) {
  const response = await http.request(new URL(`https://${apiHost(country)}/api/v1/parcels:track`), {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ parcelId: barcode })
  });
  if (response.status < 200 || response.status >= 300) {
    throw new TransientError(`BOX NOW tracking answered HTTP ${response.status}.`);
  }
  const first = requiredList2(
    readObject(response, "BOX NOW tracking"),
    "data",
    "BOX NOW tracking"
  )[0];
  if (first === void 0) {
    return null;
  }
  if (!isObject2(first)) {
    throw new UnexpectedResponseError("BOX NOW tracking listed something that is not a parcel.");
  }
  return first;
}
function boxNowSnapshot(raw, barcode, country, report) {
  const { zone, locale } = COUNTRIES[country];
  const dated = asArray2(raw["events"]).filter(isObject2).flatMap((event) => {
    const at = isoTime2(event["createTime"], { naive: { zone } });
    return at === null ? [] : [{ at, event }];
  }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const newest = dated[0];
  const state = text(raw["state"]);
  const newestType = newest === void 0 ? null : text(newest.event["type"]);
  const status = (state === null ? null : stateStatus(state)) ?? (newestType === null ? null : eventStatus(newestType));
  if (state !== null && status === null) {
    report(`state:${state}`);
  }
  const history = dated.flatMap(({ at, event }) => {
    const type = text(event["type"]);
    if (type === null) {
      return [];
    }
    const mapped = eventStatus(type);
    if (mapped === null) {
      report(`event:${type}`);
    }
    return [
      {
        at,
        rawStatus: type,
        status: mapped,
        location: text(event["locationDisplayName"])
      }
    ];
  });
  const delivered = status === "delivered";
  const pickup = status === "at_pickup_point";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: state ?? newestType,
    delivered,
    deliveredAt: delivered ? newest?.at ?? null : null,
    pickup,
    pickupPoint: pickup && newest !== void 0 ? text(newest.event["locationDisplayName"]) : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode, locale),
    history: newestFirst2(history),
    // Only what the mapping needs: the answer also carries payment and service details.
    raw: {
      id: raw["id"] ?? null,
      state,
      events: dated.map(({ event }) => ({
        createTime: event["createTime"] ?? null,
        type: event["type"] ?? null,
        postalCode: event["postalCode"] ?? null,
        locationDisplayName: event["locationDisplayName"] ?? null
      }))
    }
  });
}
var configSchema = z2.looseObject({
  country: z2.enum(["gr", "bg", "hr", "cy"]).default("gr").describe("The BOX NOW country the parcels are sent in.").meta({ title: "Country" })
});
var secretSchema = z2.null();
var LIMIT = { intervalMs: 5e3, burst: 2 };
var boxNow = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [apiHost("gr")]: LIMIT,
      [apiHost("bg")]: LIMIT,
      [apiHost("hr")]: LIMIT,
      [apiHost("cy")]: LIMIT,
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track: (context, barcodes) => trackEach2(barcodes, PLAUSIBLE, async (barcode) => {
    const raw = await lookUp(context.http, context.config.country, barcode);
    return raw === null ? null : boxNowSnapshot(raw, barcode, context.config.country, (key) => {
      context.reportUnknown("status_code", key);
    });
  })
});

// box_now.entry.ts
var values = Object.values(box_now_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/box_now/index.ts must export one provider");
}
var box_now_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  box_now_entry_default as default
};
