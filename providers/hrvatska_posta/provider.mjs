// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/hrvatska_posta/index.ts
var hrvatska_posta_exports = {};
__export(hrvatska_posta_exports, {
  hrvatskaPosta: () => hrvatskaPosta
});
import { z } from "zod";
import { defineCarrier, trackEach } from "open-parcels/provider";

// providers/hrvatska_posta/tracking.ts
import {
  carrierPattern,
  expectStatus,
  rulesStatus,
  rulesTrackingUrl,
  snapshot,
  text,
  UnexpectedResponseError as UnexpectedResponseError2,
  weightKg,
  localDateTime
} from "open-parcels/provider";

// providers/hrvatska_posta/page.ts
import { cleanText, unescapeHtml, UnexpectedResponseError } from "open-parcels/provider";
var TITLE_FOUND = "Hrvatska Pošta - Tracking";
var TITLE_NO_DATA = "Hrvatska Pošta - Nema podataka";
var NO_DATA_NOTICE = "Nema podataka za uneseni prijamni broj pošiljke";
var BAD_FORMAT_NOTICE = "Neispravan format prijamnog broja pošiljke";
var BOT_WALL_MARKERS = [
  "Request Rejected",
  "Access Denied",
  "Just a moment",
  "cf-turnstile"
];
var TRACE_CLASS = "track__n__trace";
var VOID_TAGS = /* @__PURE__ */ new Set([
  "br",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "area",
  "base",
  "col",
  "wbr",
  "source"
]);
var LABEL_NUMBER = "Broj pošiljke";
var LABEL_WEIGHT = "Masa";
var TOKEN = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</g;
function classesOf(attributes) {
  const found = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/i.exec(attributes);
  return new Set((found?.[1] ?? found?.[2] ?? found?.[3] ?? "").split(/\s+/).filter(Boolean));
}
var Walker = class {
  title = "";
  visible = [];
  number = null;
  weight = null;
  rows = [];
  hasTrace = false;
  #stack = [];
  #skip = 0;
  #inTitle = false;
  #traceDepth = null;
  #rowDepth = null;
  #row = { date: null, time: null, wording: null, location: null };
  #column = null;
  #columnDepth = null;
  #spans = [];
  #label = null;
  open(tag, classes) {
    if (tag === "script" || tag === "style") {
      this.#skip += 1;
    }
    this.#inTitle ||= tag === "title";
    if (VOID_TAGS.has(tag)) {
      return;
    }
    this.#stack.push({ tag, classes, parts: [] });
    const depth = this.#stack.length;
    if (this.#traceDepth === null) {
      if (tag === "div" && classes.has(TRACE_CLASS)) {
        this.#traceDepth = depth;
        this.hasTrace = true;
      }
    } else if (this.#rowDepth === null) {
      if (tag === "div" && ["d-none", "d-md-flex", "row"].every((name) => classes.has(name))) {
        this.#rowDepth = depth;
        this.#row = { date: null, time: null, wording: null, location: null };
      }
    } else if (tag === "div" && this.#column === null) {
      this.#column = classes.has("col-lg-4") ? "date" : classes.has("col-lg-8") ? "what" : null;
      this.#columnDepth = this.#column === null ? null : depth;
      this.#spans = [];
    }
  }
  close(tag) {
    if ((tag === "script" || tag === "style") && this.#skip > 0) {
      this.#skip -= 1;
    }
    if (tag === "title") {
      this.#inTitle = false;
    }
    const index = this.#stack.map((node2) => node2.tag).lastIndexOf(tag);
    if (VOID_TAGS.has(tag) || index < 0) {
      return;
    }
    const depth = index + 1;
    const node = this.#stack[index];
    this.#stack.length = index;
    if (node === void 0) {
      return;
    }
    if (this.#columnDepth === depth) {
      this.#finishColumn();
    } else if (this.#columnDepth !== null && node.tag === "span" && depth === this.#columnDepth + 1) {
      this.#spans.push(cleanText(node.parts.join("")));
    }
    if (this.#rowDepth === depth) {
      this.rows.push(this.#row);
      this.#rowDepth = null;
    }
    if (this.#traceDepth === depth) {
      this.#traceDepth = null;
    }
    this.#stack.at(-1)?.parts.push(...node.parts);
  }
  data(raw) {
    const value = unescapeHtml(raw);
    if (this.#inTitle) {
      this.title += value;
    }
    if (this.#skip > 0) {
      return;
    }
    this.#stack.at(-1)?.parts.push(value);
    this.visible.push(value);
    if (this.#traceDepth !== null && this.#rowDepth === null) {
      this.#header(cleanText(value));
    }
  }
  #finishColumn() {
    const first = this.#spans[0];
    if (this.#column === "date" && first !== void 0) {
      this.#row.date = /\b(\d{2}\.\d{2}\.\d{4})\b/.exec(first)?.[1] ?? null;
      this.#row.time = /\b(\d{2}:\d{2}:\d{2})\b/.exec(first)?.[1] ?? null;
    } else if (this.#column === "what") {
      this.#row.wording = first === void 0 || first === "" ? null : first;
      const location = this.#spans[1];
      this.#row.location = location === void 0 || location === "" ? null : location;
    }
    this.#column = null;
    this.#columnDepth = null;
    this.#spans = [];
  }
  #header(value) {
    if (value === "") {
      return;
    }
    if (this.#label === LABEL_NUMBER) {
      this.number = value;
      this.#label = null;
    } else if (this.#label === LABEL_WEIGHT) {
      this.weight = value;
      this.#label = null;
    } else if (value === LABEL_NUMBER || value === LABEL_WEIGHT) {
      this.#label = value;
    }
  }
};
function walk(html) {
  const walker = new Walker();
  const markup = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  for (const token of markup.matchAll(TOKEN)) {
    const [whole, closing, tag, attributes, textPart] = token;
    if (textPart !== void 0) {
      walker.data(textPart);
    } else if (tag !== void 0 && closing === "/") {
      walker.close(tag.toLowerCase());
    } else if (tag !== void 0) {
      walker.open(tag.toLowerCase(), classesOf(attributes ?? ""));
      if (whole.endsWith("/>")) {
        walker.close(tag.toLowerCase());
      }
    } else if (whole === "<") {
      walker.data("<");
    }
  }
  return walker;
}
function parsePage(html, requested) {
  const page = walk(html);
  const title = cleanText(page.title);
  const visible = cleanText(page.visible.join(" "));
  const fail = (why) => {
    throw new UnexpectedResponseError(
      `Hrvatska pošta's tracking page was not recognised (${why}).`
    );
  };
  if (title === TITLE_NO_DATA) {
    if (visible.includes(NO_DATA_NOTICE) || visible.includes(BAD_FORMAT_NOTICE)) {
      return null;
    }
    return fail("no-data page without a known notice");
  }
  if (title !== TITLE_FOUND) {
    return fail("unexpected title");
  }
  if (!page.hasTrace) {
    return fail("no trace block");
  }
  if (page.number?.toUpperCase() !== requested) {
    return fail("shipment number missing or different");
  }
  if (page.rows.length === 0) {
    return fail("no scan rows");
  }
  return { number: requested, weight: page.weight, rows: page.rows };
}

// providers/hrvatska_posta/tracking.ts
var CARRIER_ID = "hrvatska_posta";
var TRACKING_HOST = "posiljka.posta.hr";
var HOME_ZONE = "Europe/Zagreb";
var REDIRECTED_TO_LOCKER = "Pošiljka preusmjerena u paketomat";
var COUNTRY_ZONES = {
  AT: "Europe/Vienna",
  BA: "Europe/Sarajevo",
  BE: "Europe/Brussels",
  BG: "Europe/Sofia",
  CH: "Europe/Zurich",
  CN: "Asia/Shanghai",
  CZ: "Europe/Prague",
  DE: "Europe/Berlin",
  DK: "Europe/Copenhagen",
  FI: "Europe/Helsinki",
  FR: "Europe/Paris",
  GB: "Europe/London",
  GR: "Europe/Athens",
  HK: "Asia/Hong_Kong",
  HU: "Europe/Budapest",
  IE: "Europe/Dublin",
  IL: "Asia/Jerusalem",
  IN: "Asia/Kolkata",
  IT: "Europe/Rome",
  JP: "Asia/Tokyo",
  KR: "Asia/Seoul",
  LU: "Europe/Luxembourg",
  ME: "Europe/Podgorica",
  MK: "Europe/Skopje",
  NL: "Europe/Amsterdam",
  NO: "Europe/Oslo",
  PL: "Europe/Warsaw",
  RO: "Europe/Bucharest",
  RS: "Europe/Belgrade",
  SE: "Europe/Stockholm",
  SG: "Asia/Singapore",
  SI: "Europe/Ljubljana",
  SK: "Europe/Bratislava",
  TH: "Asia/Bangkok",
  TR: "Europe/Istanbul",
  TW: "Asia/Taipei"
};
var BARCODE_PATTERN = carrierPattern("hrvatska_posta");
async function lookUp(http, barcode) {
  const code = barcode.toUpperCase();
  const url = new URL(`https://${TRACKING_HOST}/hr/tracking/trackingdata`);
  url.searchParams.set("barcode", code);
  const response = await http.request(url, {
    headers: { accept: "text/html" },
    redirect: "manual",
    maxBytes: 512 * 1024
  });
  expectStatus(response, "Hrvatska pošta tracking", 200);
  if (response.body.trim() === "") {
    throw new UnexpectedResponseError2("Hrvatska pošta answered with an empty page.");
  }
  if (BOT_WALL_MARKERS.some((marker) => response.body.includes(marker))) {
    throw new UnexpectedResponseError2("Hrvatska pošta answered with a bot-protection page.");
  }
  return parsePage(response.body, code);
}
function rowTime(row) {
  const country = /^([A-Z]{2})[A-Z]{3}[A-Z0-9]\s/.exec(row.location ?? "")?.[1];
  const zone = (country === void 0 ? void 0 : COUNTRY_ZONES[country]) ?? HOME_ZONE;
  return localDateTime(row.date, row.time, zone, "DMY");
}
var MOVING = /* @__PURE__ */ new Set([
  "in_transit",
  "out_for_delivery",
  "at_pickup_point",
  "delivered"
]);
var FORWARD_ONLY = /* @__PURE__ */ new Set(["delivered", "out_for_delivery", "at_pickup_point"]);
function walkRows(rows, report) {
  const dated = rows.map((row, index) => ({ row, index, at: rowTime(row) })).filter(
    (entry) => entry.at !== null && entry.row.wording !== null
  ).sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || b.index - a.index);
  const walked = [];
  let returning = false;
  let moving = false;
  let previous = null;
  for (const { row, at } of dated) {
    const mapped = rulesStatus("hrvatska_posta", { code: row.wording })?.status ?? null;
    if (mapped === null) {
      report("wording", row.wording);
    }
    let status = mapped;
    if (status !== null && returning && FORWARD_ONLY.has(status)) {
      status = "returning";
    } else if (status === "registered" && moving) {
      status = "in_transit";
    }
    returning ||= status === "returning";
    moving ||= status !== null && MOVING.has(status);
    walked.push({ at, wording: row.wording, location: row.location, status, previous });
    previous = mapped ?? previous;
  }
  return walked;
}
function readWeight(weight) {
  const grams = /^(\d+) g$/.exec(weight ?? "");
  return grams === null ? null : weightKg(Number(grams[1]), "g", { positive: false });
}
function trackingSnapshot(page, report) {
  const walked = walkRows(page.rows, report);
  if (walked.length === 0) {
    throw new UnexpectedResponseError2("Hrvatska pošta listed no readable scan rows.");
  }
  const mapped = walked.filter((entry) => entry.status !== null);
  const newest = mapped.at(-1);
  const status = newest?.status ?? null;
  const delivered = status === "delivered";
  const atPoint = mapped.filter((entry) => entry.status === "at_pickup_point").at(-1);
  const showPoint = status === "at_pickup_point" || delivered && newest?.previous === "at_pickup_point";
  const headedForPoint = status !== "delivered" && status !== "returning" && walked.some(
    (entry) => entry.wording === REDIRECTED_TO_LOCKER || entry.status === "at_pickup_point"
  );
  const history = walked.map((entry) => ({
    at: entry.at,
    rawStatus: entry.wording,
    status: entry.status,
    location: entry.location
  })).reverse();
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: page.number,
    status,
    rawStatus: walked.at(-1)?.wording ?? null,
    delivered,
    deliveredAt: delivered ? newest?.at ?? null : null,
    pickup: headedForPoint,
    // Office or locker name without its leading postcode.
    pickupPoint: showPoint ? text(atPoint?.location?.replace(/^\d{5}\s+/, "")) : null,
    url: rulesTrackingUrl(CARRIER_ID, page.number),
    weightKg: readWeight(page.weight),
    history,
    raw: page
  });
}

// providers/hrvatska_posta/check-digits.ts
import { checkDigits } from "open-parcels/provider";
var FORMATS = [
  // S10 (HR)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>HR)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits(number, FORMATS);
}

// providers/hrvatska_posta/index.ts
var configSchema = z.looseObject({});
var secretSchema = z.null();
async function track(context, barcodes) {
  const report = (kind, key) => {
    context.reportUnknown(kind, key);
  };
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const page = await lookUp(context.http, barcode);
    return page === null ? null : trackingSnapshot(page, report);
  });
}
var hrvatskaPosta = defineCarrier({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 6e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// hrvatska_posta.entry.ts
var values = Object.values(hrvatska_posta_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/hrvatska_posta/index.ts must export one provider");
}
var hrvatska_posta_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  hrvatska_posta_entry_default as default
};
