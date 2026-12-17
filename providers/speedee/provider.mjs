// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/speedee/index.ts
var speedee_exports = {};
__export(speedee_exports, {
  speeDee: () => speeDee
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:kit/html.ts
var ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  auml: "ä",
  ouml: "ö",
  uuml: "ü",
  Auml: "Ä",
  Ouml: "Ö",
  Uuml: "Ü",
  szlig: "ß",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  Aacute: "Á",
  Eacute: "É",
  Iacute: "Í",
  Oacute: "Ó",
  Uacute: "Ú",
  ntilde: "ñ",
  Ntilde: "Ñ",
  ccedil: "ç",
  Ccedil: "Ç",
  ordf: "ª",
  ordm: "º"
};
function codePoint(value) {
  return Number.isInteger(value) && value > 0 && value <= 1114111 ? String.fromCodePoint(value) : void 0;
}
function unescapeHtml(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name.startsWith("#x") || name.startsWith("#X")) {
      return codePoint(Number.parseInt(name.slice(2), 16)) ?? whole;
    }
    if (name.startsWith("#")) {
      return codePoint(Number.parseInt(name.slice(1), 10)) ?? whole;
    }
    const known = [name, name.toLowerCase()].find((key) => Object.hasOwn(ENTITIES, key));
    return known === void 0 ? whole : ENTITIES[known] ?? whole;
  });
}
function cleanText(value) {
  return value.replace(/\s+/g, " ").trim();
}
function attributes(source) {
  const result = /* @__PURE__ */ new Map();
  for (const match of source.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    const name = match[1]?.toLowerCase();
    if (name !== void 0 && !result.has(name)) {
      result.set(name, unescapeHtml(match[2] ?? match[3] ?? match[4] ?? ""));
    }
  }
  return result;
}
var VOID_TAGS = /* @__PURE__ */ new Set(["input", "img", "br", "hr", "meta", "link", "source", "wbr"]);
var RAW_TEXT_TAGS = /* @__PURE__ */ new Set(["script", "style"]);
function walkHtml(html, handler) {
  const token = /<!--[\s\S]*?-->|<!\w[^>]*>|<(\/?)([a-zA-Z][\w:-]*)([^>]*)>|([^<]+)|</g;
  for (let match = token.exec(html); match !== null; match = token.exec(html)) {
    const [whole, closing, rawTag, rest, data] = match;
    if (data !== void 0) {
      handler.data(unescapeHtml(data));
      continue;
    }
    if (rawTag === void 0) {
      continue;
    }
    const tag = rawTag.toLowerCase();
    if (closing === "/") {
      handler.end(tag);
      continue;
    }
    if (RAW_TEXT_TAGS.has(tag)) {
      const close = html.toLowerCase().indexOf(`</${tag}`, token.lastIndex);
      token.lastIndex = close === -1 ? html.length : close;
      continue;
    }
    handler.start(tag, attributes(rest ?? ""));
    if (VOID_TAGS.has(tag) || whole.endsWith("/>")) {
      handler.end(tag);
    }
  }
}
function closeCell(open) {
  if (open.cell !== null && open.row !== null) {
    const { header, attrs, parts } = open.cell;
    open.row.cells.push({ text: cleanText(parts.join("")), header, attrs });
  }
  open.cell = null;
}
function closeRow(open) {
  if (open === void 0) {
    return;
  }
  closeCell(open);
  if (open.row !== null) {
    open.table.rows.push(open.row.cells.map((cell) => cell.text));
    open.table.details.push(open.row);
  }
  open.row = null;
}
function addText(scan, value) {
  scan.text.push(value);
  scan.open.at(-1)?.cell?.parts.push(value);
  scan.headingParts?.push(value);
  scan.paragraph?.push(value);
}
function openTable(scan, attrs) {
  if (scan.open.length > 0 && scan.options.nested !== "allow") {
    throw new UnexpectedResponseError(`${scan.carrier} page has a nested table.`);
  }
  const classes = new Set((attrs.get("class") ?? "").split(/\s+/));
  const table = {
    classes,
    id: attrs.get("id") ?? null,
    heading: scan.heading,
    rows: [],
    details: []
  };
  scan.tables.push(table);
  scan.open.push({ table, row: null, cell: null });
}
function openTag(scan, tag, attrs) {
  const current = scan.open.at(-1);
  if (tag === "table") {
    openTable(scan, attrs);
  } else if (tag === "tr" && current !== void 0) {
    closeRow(current);
    current.row = { attrs, cells: [] };
  } else if ((tag === "td" || tag === "th") && current !== void 0 && current.row !== null) {
    closeCell(current);
    current.cell = { header: tag === "th", attrs, parts: [] };
  } else if ((scan.options.headings ?? ["h3"]).includes(tag)) {
    scan.headingParts = [];
  } else if (tag === "p" && scan.options.paragraphs === true) {
    scan.paragraph = [];
  } else if (tag === "br") {
    addText(scan, " ");
  }
}
function closeTag(scan, tag) {
  const current = scan.open.at(-1);
  if ((tag === "td" || tag === "th") && current !== void 0) {
    closeCell(current);
  } else if (tag === "tr") {
    closeRow(current);
  } else if (tag === "table" && current !== void 0) {
    closeRow(current);
    scan.open.pop();
  } else if (scan.headingParts !== null && (scan.options.headings ?? ["h3"]).includes(tag)) {
    scan.heading = cleanText(scan.headingParts.join("")).toLowerCase();
    scan.headingParts = null;
  } else if (tag === "p" && scan.paragraph !== null) {
    scan.paragraphs.push(cleanText(scan.paragraph.join("")));
    scan.paragraph = null;
  }
}
function readTables(html, carrier, options = {}) {
  const scan = {
    carrier,
    options,
    heading: "",
    headingParts: null,
    open: [],
    paragraph: null,
    tables: [],
    text: [],
    paragraphs: []
  };
  walkHtml(html, {
    start: (tag, attrs) => {
      openTag(scan, tag, attrs);
    },
    end: (tag) => {
      closeTag(scan, tag);
    },
    data: (data) => {
      addText(scan, data);
    }
  });
  for (const open of scan.open) {
    closeRow(open);
  }
  return { tables: scan.tables, text: cleanText(scan.text.join(" ")), paragraphs: scan.paragraphs };
}

// open-parcels-kit:kit/time.ts
var formatters = /* @__PURE__ */ new Map();
function formatter(timeZone) {
  let format = formatters.get(timeZone);
  if (format === void 0) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    formatters.set(timeZone, format);
  }
  return format;
}
function wallTimeAt(epochMs, timeZone) {
  const fields = {};
  for (const part of formatter(timeZone).formatToParts(new Date(epochMs))) {
    if (part.type !== "literal") {
      fields[part.type] = Number(part.value);
    }
  }
  const get = (key) => fields[key] ?? 0;
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second")
  };
}
function offsetMs(epochMs, timeZone) {
  const wall = wallTimeAt(epochMs, timeZone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  return asUtc - Math.floor(epochMs / 1e3) * 1e3;
}
function isTimeZone(value) {
  try {
    formatter(value);
    return true;
  } catch {
    return false;
  }
}
function isRealWallTime(time) {
  const probe = new Date(Date.UTC(time.year, time.month - 1, time.day));
  return !Number.isNaN(probe.getTime()) && probe.getUTCFullYear() === time.year && probe.getUTCMonth() === time.month - 1 && probe.getUTCDate() === time.day && time.hour <= 23 && time.minute <= 59 && time.second <= 59;
}
function zonedIso(time, timeZone) {
  const full = { hour: 0, minute: 0, second: 0, ...time };
  if (!isRealWallTime(full) || !isTimeZone(timeZone)) {
    return null;
  }
  const guess = Date.UTC(full.year, full.month - 1, full.day, full.hour, full.minute, full.second);
  const instant = guess - offsetMs(guess - offsetMs(guess, timeZone), timeZone);
  return new Date(instant).toISOString();
}
var DATE_FORMS = {
  DMY: /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/,
  MDY: /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/,
  YMD: /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/
};
var CLOCK = /^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AP])\.?M\.?)?$/i;
function readDate(value, order) {
  const match = DATE_FORMS[order].exec(value?.trim() ?? "");
  if (match === null) {
    return null;
  }
  const [a, b, c] = [match[1], match[2], match[3]].map(Number);
  if (order === "YMD") return { year: a, month: b, day: c };
  return order === "DMY" ? { year: c, month: b, day: a } : { year: c, month: a, day: b };
}
function readClock(value) {
  const match = CLOCK.exec(value?.trim() ?? "");
  if (match === null) {
    return null;
  }
  const hour = Number(match[1]);
  const half = match[4]?.toUpperCase();
  if (half !== void 0 && (hour < 1 || hour > 12)) {
    return null;
  }
  return {
    hour: half === void 0 ? hour : hour % 12 + (half === "P" ? 12 : 0),
    minute: Number(match[2]),
    second: Number(match[3] ?? 0)
  };
}
function localDateTime(date, time, zone, order) {
  const day = readDate(date, order);
  const clock = readClock(time);
  return day === null || clock === null ? null : zonedIso({ ...day, ...clock }, zone);
}

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierPattern2 = server.carrierPattern;
var cleanText3 = server.cleanText;
var defineCarrier2 = server.defineCarrier;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var trackEach2 = server.trackEach;

// providers/speedee/parse.ts
var CARRIER_ID = "speedee";
function classify(value) {
  const key = cleanText3(value ?? "").toLowerCase();
  if (key === "") {
    return null;
  }
  return ruleStatus2(CARRIER_ID, key);
}
function stem(value) {
  return cleanText3(value).replace(/\s*[(:][\s\S]*$/, "").trim();
}
function centralTime(value) {
  const [date, ...clock] = cleanText3(value).split(" ");
  return localDateTime(date, clock.join(" "), "America/Chicago", "MDY");
}
function summary(tables) {
  const table = tables.find((candidate) => candidate.classes.has("u-full-width"));
  if (table === void 0) {
    throw new UnexpectedResponseError("Spee-Dee page has no summary table.");
  }
  const found = /* @__PURE__ */ new Map();
  for (const row of table.rows) {
    const label = (row[0] ?? "").replace(/:$/, "").trim().toLowerCase();
    if (row.length >= 2 && label !== "") {
      if (found.has(label)) {
        throw new UnexpectedResponseError("Spee-Dee summary repeats a label.");
      }
      found.set(label, row[1] ?? "");
    }
  }
  return found;
}
var COLUMNS = ["date / time", "location", "activity"];
function progress(tables) {
  const table = tables.find((candidate) => candidate.heading === "package progress");
  const header = table?.rows[0]?.map((cell) => cell.toLowerCase());
  if (table === void 0 || header === void 0) {
    throw new UnexpectedResponseError("Spee-Dee page has no progress table.");
  }
  const [at, place, what] = COLUMNS.map((name) => header.indexOf(name));
  if (at === void 0 || place === void 0 || what === void 0 || [at, place, what].includes(-1)) {
    throw new UnexpectedResponseError("Spee-Dee progress table lacks its columns.");
  }
  const scans = [];
  for (const row of table.rows.slice(1)) {
    if (row.every((cell) => cell === "")) {
      continue;
    }
    if (row.length !== header.length) {
      throw new UnexpectedResponseError("Spee-Dee progress row has the wrong width.");
    }
    scans.push({ when: row[at] ?? "", where: row[place] ?? "", activity: row[what] ?? "" });
  }
  return scans;
}
function pageSnapshot(html, barcode, report) {
  const page = readTables(html, "Spee-Dee");
  const facts = summary(page.tables);
  const summaryStatus = facts.get("status") ?? "";
  if (summaryStatus === "") {
    throw new UnexpectedResponseError("Spee-Dee summary has no status.");
  }
  if (!page.text.toLowerCase().includes("central time (usa)")) {
    throw new UnexpectedResponseError("Spee-Dee page no longer states its time zone.");
  }
  const scans = progress(page.tables);
  const history = [];
  for (const scan of scans) {
    const at = centralTime(scan.when);
    if (at !== null) {
      history.push({
        at,
        status: classify(scan.activity),
        rawStatus: stem(scan.activity),
        location: scan.where === "" ? null : scan.where
      });
    }
  }
  history.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  let status = classify(summaryStatus);
  if (status === null) {
    report(stem(summaryStatus).toLowerCase().slice(0, 40));
    status = history.find((event) => event.status !== null)?.status ?? null;
  }
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: stem(summaryStatus),
    deliveredAt: delivered ? centralTime(facts.get("delivered on") ?? "") : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode),
    history,
    raw: { summaryStatus, scans }
  });
}

// providers/speedee/index.ts
var HOST = "packages.speedeedelivery.com";
var CODE_PATTERN = carrierPattern2("speedee");
var MAX_PAGE_BYTES = 2e6;
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
function track(context, barcodes) {
  const report = (text3) => {
    context.reportUnknown("status_text", text3);
  };
  return trackEach2(barcodes, CODE_PATTERN, async (barcode) => {
    const url = new URL(`https://${HOST}/package_progress.php`);
    url.searchParams.set("barcode", barcode);
    const response = await context.http.request(url, {
      redirect: "manual",
      maxBytes: MAX_PAGE_BYTES,
      headers: { accept: "text/html" }
    });
    if (response.status === 404) {
      return null;
    }
    if (response.status !== 200) {
      throw new TransientError(`Spee-Dee answered HTTP ${response.status}.`);
    }
    return pageSnapshot(response.body, barcode, report);
  });
}
var speeDee = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [HOST]: { intervalMs: 1e4, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// speedee.entry.ts
var values = Object.values(speedee_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/speedee/index.ts must export one provider");
}
var speedee_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  speedee_entry_default as default
};
