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
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  localDay,
  recipientPostcode,
  rulesStatus,
  rulesTrackingUrl,
  snapshot,
  trackEach,
  TransientError,
  unknownReporter,
  zonedIso,
  postcodeSchema
} from "open-parcels/provider";

// providers/colis_prive/page.ts
import {
  cleanText,
  readTables,
  unescapeHtml,
  UnexpectedResponseError
} from "open-parcels/provider";
var PANEL_ID = "ctl00_CDC_pnResultatColis";
var DATE = /^\d{2}\/\d{2}\/\d{4}$/;
function textOf(fragment) {
  return cleanText(unescapeHtml(fragment.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "")));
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
  const text = textOf(inner);
  return text === "" ? null : text;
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
      const text = columnText(row, "th-statut");
      if (!DATE.test(date) || text === "") {
        throw new UnexpectedResponseError("Colis Privé page has a malformed history row.");
      }
      rows.push({ date, text });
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
var PLAUSIBLE = carrierPattern("colis_prive");
function fold(text) {
  return text.replace(/[‘’ʼ]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
}
function match(text, lang) {
  const hit = rulesStatus(CARRIER_ID, { text: fold(text), fields: { lang } });
  return hit === null ? null : { status: hit.status, rank: hit.stage ?? 0 };
}
function rowTime(row) {
  const [day, month, year] = row.date.split("/").map(Number);
  return zonedIso({ year: year ?? 0, month: month ?? 0, day: day ?? 0 }, ZONE);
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
  const window = outDay === null ? null : localDay(outDay, ZONE);
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: code,
    status,
    rawStatus: page.statusText,
    delivered,
    deliveredAt: delivered ? stageDay(page.rows, lang, "delivered") : null,
    expectedFrom: window?.from ?? null,
    expectedTo: window?.to ?? null,
    url: rulesTrackingUrl(CARRIER_ID, code + postal, void 0, { lang }),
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
var configSchema = z.looseObject({
  /** The recipient's postal code; the page only answers for code plus postal code. */
  postalCode: POSTCODE.optional().meta({ title: "Postcode" }),
  language: z.enum(["fr", "nl", "en"]).optional().meta({ title: "Language" })
});
var secretSchema = z.null();
async function track(context, barcodes) {
  const postal = recipientPostcode(
    context,
    context.config.postalCode,
    "Colis Privé",
    POSTCODE
  ).replace(/[\s-]/g, "");
  const lang = context.config.language ?? "fr";
  const report = unknownReporter(context, "status_code", { once: false });
  return trackEach(barcodes, PLAUSIBLE, async (code) => {
    const page = await lookUp(context.http, code, postal, lang);
    return page === null ? null : toSnapshot(page, code, postal, lang, report);
  });
}
var colisPrive = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/colis_prive/index.ts must export one provider");
}
var colis_prive_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  colis_prive_entry_default as default
};
