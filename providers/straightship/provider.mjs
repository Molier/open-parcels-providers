// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/straightship/index.ts
var straightship_exports = {};
__export(straightship_exports, {
  straightship: () => straightship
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

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierPattern2 = server.carrierPattern;
var cleanText3 = server.cleanText;
var defineCarrier2 = server.defineCarrier;
var own2 = server.own;
var ruleStatus2 = server.ruleStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var trackEach2 = server.trackEach;

// providers/straightship/parse.ts
var CARRIER_ID = "straightship";
function normalise(sentence) {
  return cleanText3(sentence).replace(/\s*\([^()]*,\s*[A-Za-z]{2}\)\s*$/, "").replace(/(please e-mail ).+?( to make arrangement)/, "$1<address>$2");
}
function mapSentence(sentence) {
  return sentence === null || sentence === "" ? null : ruleStatus2(CARRIER_ID, normalise(sentence));
}
function utcTime(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(cleanText3(value));
  return match === null ? null : `${match.slice(1, 4).join("-")}T${match.slice(4, 7).join(":")}.000Z`;
}
var LABELS = {
  "tracking id": "trackingId",
  "package status": "packageStatus"
};
function summary(tables) {
  const found = /* @__PURE__ */ new Map();
  for (const rows of tables) {
    rows.forEach((row, index) => {
      row.forEach((cell, position) => {
        const key = cell.header ? own2(LABELS, cell.text.toLowerCase()) : void 0;
        if (key === void 0 || found.has(key)) {
          return;
        }
        const next = row[position + 1];
        const below = rows[index + 1]?.[position];
        const value = next !== void 0 && !next.header ? next : below;
        if (value !== void 0 && !value.header) {
          found.set(key, value.text);
        }
      });
    });
  }
  return found;
}
function history(tables) {
  for (const rows of tables) {
    const header = (rows[0] ?? []).filter((cell) => cell.header).map((cell) => cell.text.toLowerCase());
    if (header.join("|") !== "timestamp|status|city") {
      continue;
    }
    return rows.slice(1).flatMap((row) => {
      const cells = row.filter((cell) => !cell.header).map((cell) => cell.text);
      return cells.length >= 2 ? [{ when: cells[0] ?? "", sentence: cells[1] ?? "" }] : [];
    });
  }
  return null;
}
function pageSnapshot(html, barcode, report) {
  const tables = readTables(html, "Straightship", { nested: "allow" }).tables.map(
    (table) => table.details.map((row) => row.cells)
  );
  const facts = summary(tables);
  const rows = history(tables);
  const trackingId = facts.get("trackingId");
  const packageStatus = facts.get("packageStatus");
  if (trackingId === void 0 || packageStatus === void 0) {
    if (html.includes("No results found!")) {
      return null;
    }
    throw new UnexpectedResponseError("Straightship reply has no summary table.");
  }
  if (rows === null) {
    throw new UnexpectedResponseError("Straightship reply has no history table.");
  }
  if (trackingId.toUpperCase() !== barcode.toUpperCase()) {
    throw new UnexpectedResponseError("Straightship answered for a different tracking id.");
  }
  const events = [];
  for (const row of rows) {
    const at = utcTime(row.when);
    if (at !== null && row.sentence !== "") {
      events.push({
        at,
        status: mapSentence(row.sentence),
        rawStatus: normalise(row.sentence),
        location: null
      });
    }
  }
  events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  let status = mapSentence(packageStatus);
  if (status === null && packageStatus !== "") {
    report(normalise(packageStatus).slice(0, 60));
    status = events.find((event) => event.status !== null)?.status ?? null;
  }
  const delivered = status === "delivered";
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: packageStatus === "" ? null : normalise(packageStatus),
    deliveredAt: delivered ? events.find((event) => event.status === "delivered")?.at ?? null : null,
    url: rulesTrackingUrl2(CARRIER_ID, barcode.toUpperCase()),
    history: events,
    raw: { packageStatus, history: rows }
  });
}

// providers/straightship/index.ts
var HOST = "straightship.com";
var CODE_PATTERN = carrierPattern2("straightship");
var configSchema = z2.looseObject({});
var secretSchema = z2.null();
function track(context, barcodes) {
  const report = (text3) => {
    context.reportUnknown("status_text", text3);
  };
  return trackEach2(barcodes, CODE_PATTERN, async (barcode) => {
    const code = encodeURIComponent(barcode.toUpperCase());
    const response = await context.http.request(
      new URL(`https://${HOST}/track-your-shipment/tracking-id/${code}/`),
      { headers: { accept: "text/html" }, maxBytes: 2e6 }
    );
    if (response.status !== 200) {
      throw new TransientError(`Straightship answered HTTP ${response.status}.`);
    }
    return pageSnapshot(response.body, barcode, report);
  });
}
var straightship = defineCarrier2({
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

// straightship.entry.ts
var values = Object.values(straightship_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/straightship/index.ts must export one provider");
}
var straightship_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  straightship_entry_default as default
};
