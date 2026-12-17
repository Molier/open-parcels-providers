// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/oesterreichische_post/index.ts
var oesterreichische_post_exports = {};
__export(oesterreichische_post_exports, {
  oesterreichischePost: () => oesterreichischePost
});
import { z } from "zod";
import { defineCarrier, trackEach } from "open-parcels/provider";

// providers/oesterreichische_post/shared.ts
import {
  isoTime as kitIsoTime,
  num as kitNum,
  ruleStatus,
  text as kitText,
  rulesTrackingUrl
} from "open-parcels/provider";
import { asObject, isObject } from "open-parcels/provider";
var CARRIER_ID = "oesterreichische_post";
var TRACKING_HOST = "api.post.at";
var text = (value) => kitText(value, { numbers: false });
var num = (value) => kitNum(value, { strings: false });
var LOCAL_TIME = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?$/;
function isoTime(value) {
  const raw = text(value);
  if (raw !== null && LOCAL_TIME.test(raw)) {
    return kitIsoTime(raw, { naive: { zone: "Europe/Vienna" }, keepFraction: true });
  }
  return kitIsoTime(raw ?? value, { naive: { zone: "Europe/Vienna" }, epoch: "ms" });
}
function normalizeKey(key) {
  const raw = text(key);
  return raw === null ? null : raw.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
}
function mapStatus(key) {
  return ruleStatus(CARRIER_ID, key);
}
function publicUrl(barcode) {
  return rulesTrackingUrl(CARRIER_ID, barcode);
}

// providers/oesterreichische_post/tracking.ts
import {
  echoRef,
  carrierPattern,
  snapshot,
  TransientError,
  UnexpectedResponseError,
  readObject
} from "open-parcels/provider";
var BARCODE_PATTERN = carrierPattern("oesterreichische_post");
var QUERY = `query ShipmentPublic($id: String!) {
  einzelsendung(sendungsnummer: $id) {
    activeIdentityCode originalIdentityCode status weight branchkey
    estimatedDeliveryDate
    estimatedDelivery { startDate endDate startTime endTime }
    shipper { name }
    sendungsEvents { trackingStateKey trackingState text textEn timestamp eventPlaceName }
  }
}`;
var INVALID_CODE = "INVALID_ARGUMENT_IDENTITY_CODE";
function isInvalidCode(errors) {
  return errors.some((error) => asObject(asObject(error)["extensions"])["code"] === INVALID_CODE);
}
async function lookUp(http, barcode, language) {
  const response = await http.request(
    new URL(`https://${TRACKING_HOST}/sendungen/sv/graphqlPublic`),
    {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "accept-language": language
      },
      body: JSON.stringify({ query: QUERY, variables: { id: barcode } })
    }
  );
  if (response.status !== 200 && response.status !== 400) {
    throw new TransientError(`Austrian Post tracking answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "Austrian Post tracking");
  const errors = payload["errors"];
  if (Array.isArray(errors) && errors.length > 0) {
    if (isInvalidCode(errors)) {
      return null;
    }
    throw new UnexpectedResponseError("Austrian Post tracking answered with GraphQL errors.");
  }
  if (response.status !== 200 || !isObject(payload["data"])) {
    throw new UnexpectedResponseError("Austrian Post tracking carried no data object.");
  }
  const shipment = payload["data"]["einzelsendung"];
  if (shipment === null || shipment === void 0) {
    return null;
  }
  if (!isObject(shipment)) {
    throw new UnexpectedResponseError("Austrian Post tracking returned an unexpected shipment.");
  }
  return shipment;
}
function combine(date, time) {
  const day = text(date);
  if (day === null) {
    return null;
  }
  const clock = text(time);
  if (clock !== null && !/[T ]/.test(day)) {
    const joined = isoTime(`${day}T${clock.length === 5 ? `${clock}:00` : clock}`);
    if (joined !== null) {
      return joined;
    }
  }
  return isoTime(day);
}
function readWindow(raw) {
  const eta = asObject(raw["estimatedDelivery"]);
  const from = combine(eta["startDate"], eta["startTime"]);
  if (from === null) {
    return { expectedFrom: isoTime(raw["estimatedDeliveryDate"]), expectedTo: null };
  }
  const to = combine(eta["endDate"], eta["endTime"]);
  return { expectedFrom: from, expectedTo: to === from ? null : to };
}
function readSteps(raw, map) {
  const list = Array.isArray(raw["sendungsEvents"]) ? raw["sendungsEvents"] : [];
  const steps = [];
  for (const entry of list) {
    const event = asObject(entry);
    const at = isoTime(event["timestamp"]);
    const key = normalizeKey(event["trackingStateKey"]);
    if (at === null || key === null) {
      continue;
    }
    const rawStatus = text(event["textEn"]) ?? text(event["text"]) ?? text(event["trackingState"]) ?? key;
    steps.push({ at, key, rawStatus, status: map(key), location: text(event["eventPlaceName"]) });
  }
  return steps.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function trackingSnapshot(raw, barcode, report) {
  const reported = /* @__PURE__ */ new Set();
  const map = (key2) => {
    const status2 = mapStatus(key2);
    if (status2 === null && !reported.has(key2)) {
      reported.add(key2);
      report(key2);
    }
    return status2;
  };
  const steps = readSteps(raw, map);
  const code = text(raw["activeIdentityCode"]) ?? text(raw["originalIdentityCode"]) ?? barcode;
  const key = steps[0]?.key ?? "PENDING_INFORMATION";
  const status = steps[0]?.status ?? mapStatus(key);
  const delivered = status === "delivered";
  const window = readWindow(raw);
  return snapshot({
    carrier: CARRIER_ID,
    // Filed under the code tracked; the carrier's own number (a re-label) is only a reference.
    trackingNumber: barcode,
    externalRef: echoRef(code, barcode),
    status,
    rawStatus: text(raw["status"]) ?? key,
    delivered,
    deliveredAt: delivered ? steps.find((s) => s.status === "delivered")?.at ?? null : null,
    expectedFrom: delivered ? null : window.expectedFrom,
    expectedTo: delivered ? null : window.expectedTo,
    pickup: status === "at_pickup_point",
    pickupPoint: text(raw["branchkey"]),
    url: publicUrl(code),
    sender: text(asObject(raw["shipper"])["name"]),
    weightKg: num(raw["weight"]),
    history: steps.map(({ at, rawStatus, status: mapped, location }) => ({
      at,
      rawStatus,
      status: mapped,
      location
    })),
    raw
  });
}

// providers/oesterreichische_post/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // S10 (AT)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>AT)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/oesterreichische_post/index.ts
var configSchema = z.looseObject({
  /** Language of event texts and place names; the carrier knows only German and English. */
  language: z.enum(["de", "en"]).optional().meta({ title: "Language" })
});
var secretSchema = z.null();
function track(context, barcodes) {
  const report = (key) => {
    context.reportUnknown("status_code", key);
  };
  const language = context.config.language ?? "de";
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode, language);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}
var oesterreichischePost = defineCarrier({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// oesterreichische_post.entry.ts
var values = Object.values(oesterreichische_post_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/oesterreichische_post/index.ts must export one provider");
}
var oesterreichische_post_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  oesterreichische_post_entry_default as default
};
