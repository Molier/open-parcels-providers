// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/evri/index.ts
var evri_exports = {};
__export(evri_exports, {
  evri: () => evri
});
import { z as z2 } from "zod";
import {
  asObject as asObject2,
  carrierPattern,
  defineCarrier,
  isoTime,
  newestFirst,
  objects as objects2,
  recipientPostcode,
  rulesStatus,
  rulesTrackingUrl,
  snapshot,
  text as text2,
  trackEach,
  unknownReporter,
  postcodeSchema
} from "open-parcels/provider";

// providers/evri/api.ts
import { z } from "zod";
import {
  TransientError,
  UnexpectedResponseError,
  asObject,
  carrierKey,
  isObject,
  objects,
  readJson,
  text
} from "open-parcels/provider";
var HOST = "tracking.platform-apis.evri.com";
var websiteKey = () => carrierKey("evri", "website_key");
var MAX_REMEMBERED = 200;
var rememberedSchema = z.record(z.string(), z.string());
async function get(http, logger, url) {
  const response = await http.request(url, {
    headers: { accept: "application/json", apikey: websiteKey() }
  });
  if (response.status === 401 || response.status === 403) {
    const edge = (response.headers.get("server") ?? "").toLowerCase() === "cloudfront" || (response.headers.get("content-type") ?? "").toLowerCase().includes("html");
    logger.warn(
      { status: response.status, edge },
      edge ? "Evri's edge blocked the request." : "Evri refused its own website key."
    );
    throw new TransientError(`Evri refused the request (HTTP ${response.status}).`);
  }
  return response;
}
async function resolve(http, logger, code) {
  const response = await get(
    http,
    logger,
    new URL(`https://${HOST}/v1/parcels/reference/${encodeURIComponent(code)}`)
  );
  const payload = asObject(readJson(response, "Evri reference lookup"));
  if (response.status === 400 && objects(payload["errors"]).some(
    (error) => (text(error["message"]) ?? "").startsWith("Invalid reference:")
  )) {
    return null;
  }
  if (response.status !== 200) {
    throw new TransientError(`Evri reference lookup answered HTTP ${response.status}.`);
  }
  const identifiers = payload["parcelIdentifiers"];
  if (!Array.isArray(identifiers)) {
    throw new UnexpectedResponseError("Evri's reference lookup has no parcel identifiers.");
  }
  return objects(identifiers).map((entry) => text(entry["urn"])).find((urn) => urn !== null) ?? null;
}
async function detail(http, logger, ids) {
  const url = new URL(`https://${HOST}/v1/parcels`);
  url.searchParams.set("uniqueIds", ids.urn);
  url.searchParams.set("postcode", ids.postcode);
  const response = await get(http, logger, url);
  if (response.status !== 200) {
    throw new TransientError(`Evri parcel lookup answered HTTP ${response.status}.`);
  }
  const results = asObject(readJson(response, "Evri parcel lookup"))["results"];
  if (!Array.isArray(results)) {
    throw new UnexpectedResponseError("Evri's parcel lookup has no results.");
  }
  const parcels = results.filter(isObject);
  if (parcels.length === 0) {
    return null;
  }
  const matching = parcels.find(
    (parcel) => objects(parcel["parcelIdentifiers"]).some((entry) => {
      const value = (text(entry["value"]) ?? text(entry["barcode"]))?.toUpperCase();
      return value === ids.code || text(entry["urn"]) === ids.urn;
    })
  );
  if (matching !== void 0) {
    return matching;
  }
  throw new UnexpectedResponseError("Evri's parcel lookup did not include the barcode.");
}
var EvriTracking = class {
  constructor(http, logger, session) {
    this.http = http;
    this.logger = logger;
    this.session = session;
    const stored = rememberedSchema.safeParse(session.load());
    this.#remembered = new Map(stored.success ? Object.entries(stored.data) : []);
  }
  http;
  logger;
  session;
  /** Insertion-ordered, so the oldest entries come first. */
  #remembered;
  #changed = false;
  async parcel(code, postcode) {
    const known = this.#remembered.get(code);
    if (known !== void 0) {
      const found = await detail(this.http, this.logger, { code, urn: known, postcode });
      if (found !== null) {
        return found;
      }
    }
    const urn = await resolve(this.http, this.logger, code);
    if (urn === null || urn === known) {
      return null;
    }
    this.#remember(code, urn);
    return detail(this.http, this.logger, { code, urn, postcode });
  }
  #remember(code, urn) {
    this.#remembered.delete(code);
    this.#remembered.set(code, urn);
    const codes = [...this.#remembered.keys()];
    for (const old of codes.slice(0, Math.max(0, codes.length - MAX_REMEMBERED))) {
      this.#remembered.delete(old);
    }
    this.#changed = true;
  }
  async save() {
    if (this.#changed) {
      await this.session.save(Object.fromEntries(this.#remembered));
    }
  }
};

// providers/evri/email-rules.ts
var EVRI_EMAIL_RULES = [
  {
    id: "parcel-evri",
    name: "Evri parcel notifications",
    kind: "parcel",
    senders: {
      addresses: ["donotreply@myhermes.co.uk"],
      domains: ["evri.com", "myhermes.co.uk"]
    },
    carrier: "evri",
    extractors: ["detect_tracking_numbers"],
    extract: {
      tracking_number: [
        {
          pattern: "\\b(?<tracking_number>H[0-9A-Z]{15}|H\\d{19})\\b"
        }
      ],
      tracking_url: [
        {
          pattern: '(?<tracking_url>https://(?:www\\.)?evri\\.com/[^\\s"<>]+)',
          in: ["text", "html"]
        }
      ],
      arrival: [
        {
          pattern: "(?<arrival>(?:expected|arriving|delivery)[^\\n]{0,80})"
        }
      ]
    },
    status_keywords: [
      {
        status: "returning",
        patterns: ["returned to sender|on its way back"]
      },
      {
        status: "at_pickup_point",
        patterns: ["ready to collect|parcelshop.{0,40}collect|locker.{0,40}collect"]
      },
      {
        status: "problem",
        patterns: ["could not deliver|unable to deliver|missed you"]
      },
      {
        status: "delivered",
        patterns: ["successfully delivered|has been delivered"]
      },
      {
        status: "out_for_delivery",
        patterns: ["with your local (?:evri |hermes )?courier|out for delivery"]
      },
      {
        status: "in_transit",
        patterns: ["on (?:its|the) way"]
      }
    ],
    require: ["tracking_number"],
    tests: [
      {
        fixture: "hermes-uk-delivered.eml",
        expect: [
          {
            ruleId: "parcel-evri",
            carrier: "evri",
            trackingNumbers: ["H1000012000000101001"],
            status: "delivered"
          }
        ]
      },
      {
        fixture: "evri-out-for-delivery.eml",
        expect: [
          {
            ruleId: "parcel-evri",
            carrier: "evri",
            trackingNumbers: ["H01ABC2345678901"],
            status: "out_for_delivery"
          }
        ]
      }
    ]
  }
];

// providers/evri/index.ts
var CARRIER_ID = "evri";
var POSTCODE = postcodeSchema({
  clean: "spaced",
  pattern: /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/
});
var configSchema = z2.object({
  /** Evri shows a parcel only together with the recipient's postcode. */
  postalCode: POSTCODE.optional().meta({ title: "Postcode" })
});
var PLAUSIBLE = carrierPattern("evri");
function stageStatus(code, returning) {
  if (code === null) {
    return null;
  }
  const leg = returning ? "return" : "forward";
  return rulesStatus(CARRIER_ID, { code, fields: { stage: code, leg } })?.status ?? null;
}
var stageOf = (event) => text2(asObject2(event["trackingStage"])["trackingStageCode"]);
function history(events, returning) {
  const result = [];
  for (const event of events) {
    const at = isoTime(event["dateTime"], { naive: "reject", epoch: "auto", epochStrings: true });
    const stage = stageOf(event);
    const rawStatus = text2(asObject2(event["trackingStage"])["description"]) ?? stage;
    if (at !== null && rawStatus !== null) {
      result.push({ at, rawStatus, status: stageStatus(stage, returning), location: null });
    }
  }
  return newestFirst(result);
}
function safeRaw(raw, events) {
  const keep = [
    "discriminator",
    "creationDate",
    "serviceType",
    "returnParcel",
    "parcelShopDelivery"
  ];
  return {
    ...Object.fromEntries(keep.filter((key) => key in raw).map((key) => [key, raw[key]])),
    trackingEvents: events.map((event) => ({
      dateTime: event["dateTime"],
      trackingStageCode: stageOf(event),
      trackingPointCode: text2(asObject2(event["trackingPoint"])["trackingPointCode"])
    }))
  };
}
function toSnapshot(raw, barcode, report) {
  const events = objects2(raw["trackingEvents"]);
  const returning = raw["returnParcel"] === true;
  const entries = history(events, returning);
  const byTime = newestFirst(
    events.flatMap((event) => {
      const at = isoTime(event["dateTime"], { naive: "reject", epoch: "auto", epochStrings: true });
      return at === null ? [] : [{ at, stage: stageOf(event) }];
    })
  );
  const stage = byTime[0]?.stage ?? null;
  const status = stageStatus(stage, returning);
  if (stage !== null && status === null) {
    report(stage);
  }
  const delivered = status === "delivered";
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: entries[0]?.rawStatus ?? stage,
    deliveredAt: delivered ? byTime.find((entry) => stageStatus(entry.stage, returning) === "delivered")?.at ?? null : null,
    // Shop and locker stages carry `pickup` in the shared table.
    pickup: raw["parcelShopDelivery"] === true || stage !== null && rulesStatus(CARRIER_ID, { code: stage })?.pickup === true,
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    sender: text2(asObject2(raw["sender"])["displayName"]),
    history: entries,
    raw: safeRaw(raw, events)
  });
}
async function track(context, barcodes) {
  const report = unknownReporter(context, "status");
  const postcode = recipientPostcode(context, context.config.postalCode, "Evri", POSTCODE);
  const client = new EvriTracking(context.http, context.logger, context.session);
  try {
    return await trackEach(barcodes, { plausible: PLAUSIBLE }, async (code, tracked) => {
      const raw = await client.parcel(code, postcode);
      return raw === null ? null : toSnapshot(raw, tracked, report);
    });
  } finally {
    await client.save();
  }
}
var evri = defineCarrier({
  id: CARRIER_ID,
  emailRules: EVRI_EMAIL_RULES,
  configSchema,
  secretSchema: z2.null(),
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 5e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// evri.entry.ts
var values = Object.values(evri_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/evri/index.ts must export one provider");
}
var evri_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  evri_entry_default as default
};
