// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/colis_prive/index.ts
var colis_prive_exports = {};
__export(colis_prive_exports, {
  colisPrive: () => colisPrive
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
  for (const match2 of source.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    const name = match2[1]?.toLowerCase();
    if (name !== void 0 && !result.has(name)) {
      result.set(name, unescapeHtml(match2[2] ?? match2[3] ?? match2[4] ?? ""));
    }
  }
  return result;
}
var VOID_TAGS = /* @__PURE__ */ new Set(["input", "img", "br", "hr", "meta", "link", "source", "wbr"]);
var RAW_TEXT_TAGS = /* @__PURE__ */ new Set(["script", "style"]);
function walkHtml(html, handler) {
  const token = /<!--[\s\S]*?-->|<!\w[^>]*>|<(\/?)([a-zA-Z][\w:-]*)([^>]*)>|([^<]+)|</g;
  for (let match2 = token.exec(html); match2 !== null; match2 = token.exec(html)) {
    const [whole, closing, rawTag, rest, data] = match2;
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
var GENERIC_POSTCODE = /^[A-Z0-9 -]{3,10}$/i;
var CLEANERS = {
  upper: (value) => value.trim().toUpperCase(),
  compact: (value) => value.replace(/\s+/g, "").toUpperCase(),
  spaced: (value) => value.trim().toUpperCase().replace(/\s+/g, " ")
};
function postcodeSchema(options = {}) {
  const pattern = options.pattern ?? GENERIC_POSTCODE;
  const clean = options.clean ?? "trim";
  if (clean === "none") return z.string().regex(pattern);
  if (clean === "trim") return z.string().trim().regex(pattern);
  return z.string().transform(CLEANERS[clean]).pipe(z.string().regex(pattern));
}

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierPattern2 = server.carrierPattern;
var cleanText3 = server.cleanText;
var defineCarrier2 = server.defineCarrier;
var localDay2 = server.localDay;
var recipientPostcode2 = server.recipientPostcode;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var trackEach2 = server.trackEach;
var unescapeHtml3 = server.unescapeHtml;
var unknownReporter2 = server.unknownReporter;
var zonedIso2 = server.zonedIso;

// providers/colis_prive/page.ts
var PANEL_ID = "ctl00_CDC_pnResultatColis";
var DATE = /^\d{2}\/\d{2}\/\d{4}$/;
function textOf2(fragment) {
  return cleanText3(unescapeHtml3(fragment.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "")));
}
function elementEnd(html, start, tag) {
  const pattern = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
  pattern.lastIndex = start;
  let depth = 0;
  for (let match2 = pattern.exec(html); match2 !== null; match2 = pattern.exec(html)) {
    depth += match2[1] === "/" ? -1 : 1;
    if (depth === 0) {
      return match2.index + match2[0].length;
    }
  }
  return html.length;
}
function cutByClass(html, className) {
  const opening = new RegExp(`<(\\w+)\\b[^>]*class="[^"]*\\b${className}\\b[^"]*"[^>]*>`, "i");
  let rest = html;
  for (let match2 = opening.exec(rest); match2 !== null; match2 = opening.exec(rest)) {
    const end = elementEnd(rest, match2.index, match2[1] ?? "div");
    rest = rest.slice(0, match2.index) + rest.slice(end);
  }
  return rest;
}
function firstElementText(html, opening) {
  const match2 = opening.exec(html);
  if (match2 === null) {
    return null;
  }
  const tag = match2[1] ?? "div";
  const end = elementEnd(html, match2.index, tag);
  const inner = html.slice(match2.index + match2[0].length, end).replace(new RegExp(`</${tag}>$`, "i"), "");
  const text3 = textOf2(inner);
  return text3 === "" ? null : text3;
}
function columnText(row, header) {
  return row.cells.find((cell) => !cell.header && cell.attrs.get("headers") === header)?.text ?? "";
}
function historyRows(panel) {
  const rows = [];
  for (const table of readTables(panel, "Colis Privé", { nested: "allow" }).tables) {
    for (const row of table.details) {
      if (!(row.attrs.get("class") ?? "").split(/\s+/).includes("bandeauText")) {
        continue;
      }
      const date = columnText(row, "th-date");
      const text3 = columnText(row, "th-statut");
      if (!DATE.test(date) || text3 === "") {
        throw new UnexpectedResponseError("Colis Privé page has a malformed history row.");
      }
      rows.push({ date, text: text3 });
    }
  }
  return rows;
}
function parseResultPage(page) {
  const panelStart = page.search(new RegExp(`id="${PANEL_ID}"`));
  if (panelStart < 0) {
    throw new UnexpectedResponseError("Colis Privé page has no result panel.");
  }
  const panel = cutByClass(page.slice(panelStart), "divDesti");
  const sender = firstElementText(panel, /<h1\b[^>]*>\s*<(span)\b[^>]*>/i);
  const statusFrom = panel.search(/class="[^"]*\bdivStatut\b/);
  const statusText = statusFrom < 0 ? null : firstElementText(
    panel.slice(statusFrom),
    /<(\w+)\b[^>]*class="[^"]*\btdText\b[^"]*"[^>]*>/i
  );
  if (statusText === null) {
    throw new UnexpectedResponseError("Colis Privé page has no status cell.");
  }
  if (!panel.includes('id="th-date"') || !panel.includes('id="th-statut"')) {
    throw new UnexpectedResponseError("Colis Privé page has no history header.");
  }
  return { sender, statusText, rows: historyRows(panel) };
}

// providers/colis_prive/index.ts
var CARRIER_ID = "colis_prive";
var HOST = "colisprive.com";
var PAGE_URL = `https://${HOST}/moncolis/pages/detailColis.aspx`;
var ZONE = "Europe/Paris";
var PLAUSIBLE = carrierPattern2("colis_prive");
function fold(text3) {
  return text3.replace(/[‘’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
}
function match(text3, lang) {
  const hit = rulesStatus2(CARRIER_ID, { text: fold(text3), fields: { lang } });
  return hit === null ? null : { status: hit.status, rank: hit.stage ?? 0 };
}
function rowTime(row) {
  const [day, month, year] = row.date.split("/").map(Number);
  return zonedIso2({ year: year ?? 0, month: month ?? 0, day: day ?? 0 }, ZONE);
}
function history(rows, lang) {
  let previousRank = 0;
  const ranked = [...rows].reverse().flatMap((row) => {
    const at = rowTime(row);
    const hit = match(row.text, lang);
    previousRank = hit?.rank ?? previousRank;
    return at === null ? [] : [{ at, rank: previousRank, status: hit?.status ?? null, text: row.text }];
  });
  ranked.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.rank - a.rank);
  return ranked.map((e) => ({ at: e.at, status: e.status, rawStatus: e.text, location: null }));
}
function stageDay(rows, lang, status) {
  const days = rows.filter((row) => match(row.text, lang)?.status === status).map(rowTime).filter((at) => at !== null);
  return days.sort().at(-1) ?? null;
}
function toSnapshot(page, code, postal, lang, report) {
  let status = match(page.statusText, lang)?.status ?? null;
  if (status === null) {
    report(`${lang}:${fold(page.statusText).slice(0, 80)}`);
    const hits = page.rows.map((row) => match(row.text, lang)).filter((hit) => hit !== null);
    status = hits.sort((a, b) => b.rank - a.rank)[0]?.status ?? null;
  }
  const delivered = status === "delivered";
  const outDay = status === "out_for_delivery" ? stageDay(page.rows, lang, status) : null;
  const window = outDay === null ? null : localDay2(outDay, ZONE);
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: page.statusText,
    delivered,
    deliveredAt: delivered ? stageDay(page.rows, lang, "delivered") : null,
    expectedFrom: window?.from ?? null,
    expectedTo: window?.to ?? null,
    url: rulesTrackingUrl2(CARRIER_ID, code + postal, void 0, { lang }),
    sender: page.sender,
    history: history(page.rows, lang),
    // Only what was read; never the page or the recipient block.
    raw: { ...page, lang }
  });
}
async function lookUp(http, code, postal, lang) {
  const url = new URL(PAGE_URL);
  url.searchParams.set("numColis", `${code}${postal}`);
  url.searchParams.set("lang", lang);
  const response = await http.request(url, {
    headers: { accept: "text/html" },
    redirect: "manual"
  });
  if (response.status >= 300 && response.status < 400) {
    if ((response.headers.get("location") ?? "").toLowerCase().includes("default.aspx")) {
      return null;
    }
    throw new TransientError(`Colis Privé redirected unexpectedly (HTTP ${response.status}).`);
  }
  if (response.status !== 200) {
    throw new TransientError(`Colis Privé answered HTTP ${response.status}.`);
  }
  return parseResultPage(response.body);
}
var POSTCODE = postcodeSchema({ clean: "none" });
var configSchema = z2.looseObject({
  /** The recipient's postal code; the page only answers for code plus postal code. */
  postalCode: POSTCODE.optional().meta({ title: "Postcode" }),
  language: z2.enum(["fr", "nl", "en"]).optional().meta({ title: "Language" })
});
var secretSchema = z2.null();
async function track(context, barcodes) {
  const postal = recipientPostcode2(
    context,
    context.config.postalCode,
    "Colis Privé",
    POSTCODE
  ).replace(/[\s-]/g, "");
  const lang = context.config.language ?? "fr";
  const report = unknownReporter2(context, "status_code", { once: false });
  return trackEach2(barcodes, PLAUSIBLE, async (code) => {
    const page = await lookUp(context.http, code, postal, lang);
    return page === null ? null : toSnapshot(page, code, postal, lang, report);
  });
}
var colisPrive = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: { [HOST]: { intervalMs: 6e3, burst: 2 }, "*": { intervalMs: 1e4, burst: 1 } }
  },
  track
});

// colis_prive.entry.ts
var values = Object.values(colis_prive_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/colis_prive/index.ts must export one provider");
}
var colis_prive_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  colis_prive_entry_default as default
};
