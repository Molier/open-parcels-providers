// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/tipsa/index.ts
var tipsa_exports = {};
__export(tipsa_exports, {
  tipsa: () => tipsa
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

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
var CaptchaError2 = server.CaptchaError;
var InvalidConfigError = server.InvalidConfigError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierPattern2 = server.carrierPattern;
var cleanText2 = server.cleanText;
var defineCarrier2 = server.defineCarrier;
var expectStatus2 = server.expectStatus;
var own2 = server.own;
var recipientPostcode2 = server.recipientPostcode;
var ruleStatus2 = server.ruleStatus;
var snapshot2 = server.snapshot;
var trackEach2 = server.trackEach;
var walkHtml2 = server.walkHtml;
var zonedIso2 = server.zonedIso;

// providers/tipsa/page.ts
function foldWording(value) {
  return value.normalize("NFD").replace(new RegExp("\\p{M}", "gu"), "").replace(/\s+/g, " ").trim().toUpperCase();
}
var ZONE = "Europe/Madrid";
var SECTION_GENERAL = "DATOS GENERALES";
var SECTION_DELIVERY = "DATOS DE LA ENTREGA";
var READ_GENERAL = {
  remitente: "sender",
  "estado actual": "currentStatus",
  bultos: "pieces",
  kilos: "weightKg"
};
var READ_DELIVERY = {
  fecha: "deliveredDate",
  hora: "deliveredTime"
};
var IDENTITY_INPUTS = [
  "envio-localizado",
  "estado-localizado",
  "CodAgeCargo",
  "CodAgeOri",
  "Albaran"
];
var VALUE_CELL = /^mdl-cell--[3468]-col$/;
var HISTORY_HEADER = ["FECHA/HORA", "ESTADO", "POBLACION"];
var PageReader = class {
  inputs = /* @__PURE__ */ new Map();
  fields = {};
  historyRows = null;
  #section = "";
  #pending = null;
  #divs = [];
  #tableDepth = 0;
  #header = [];
  #rows = [];
  #row = null;
  #cell = null;
  #cellIsHeader = false;
  #tooltips = [];
  start(tag, attrs) {
    const classes = (attrs.get("class") ?? "").split(/\s+/);
    if (tag === "input") {
      const id = attrs.get("id");
      if (id !== void 0 && IDENTITY_INPUTS.includes(id) && !this.inputs.has(id)) {
        this.inputs.set(id, attrs.get("value") ?? "");
      }
    } else if (tag === "div") {
      const parent = this.#divs.at(-1);
      if (parent !== void 0) {
        parent.hasChildDiv = true;
      }
      this.#divs.push({ classes: new Set(classes), parts: [], hasChildDiv: false });
    } else if (tag === "table") {
      this.#tableDepth += 1;
      if (this.#tableDepth === 1) {
        this.#header = [];
        this.#rows = [];
      }
    } else if (tag === "tr" && this.#tableDepth > 0) {
      this.#row = [];
    } else if ((tag === "td" || tag === "th") && this.#row !== null) {
      this.#cell = [];
      this.#cellIsHeader = tag === "th";
      this.#tooltips.length = 0;
    } else if (tag === "span" && this.#cell !== null) {
      this.#tooltips.push(classes.includes("mdl-tooltip"));
    }
  }
  end(tag) {
    if (tag === "span" && this.#tooltips.length > 0) {
      this.#tooltips.pop();
    } else if ((tag === "td" || tag === "th") && this.#cell !== null) {
      const value = cleanText2(this.#cell.join(""));
      (this.#cellIsHeader ? this.#header : this.#row ?? []).push(value);
      this.#cell = null;
    } else if (tag === "tr" && this.#row !== null) {
      if (this.#row.length > 0) {
        this.#rows.push(this.#row);
      }
      this.#row = null;
    } else if (tag === "table" && this.#tableDepth > 0) {
      this.#tableDepth -= 1;
      const header = this.#header.map(foldWording);
      if (this.#tableDepth === 0 && this.historyRows === null && header.join("|") === HISTORY_HEADER.join("|")) {
        this.historyRows = this.#rows;
      }
    } else if (tag === "div") {
      const div = this.#divs.pop();
      if (div !== void 0 && !div.hasChildDiv) {
        this.#leaf(div.classes, cleanText2(div.parts.join("")));
      }
    }
  }
  data(text3) {
    if (this.#cell !== null) {
      if (!this.#tooltips.includes(true)) {
        this.#cell.push(text3);
      }
    } else if (this.#tableDepth === 0) {
      this.#divs.at(-1)?.parts.push(text3);
    }
  }
  #leaf(classes, value) {
    if (classes.has("panel-datos")) {
      this.#section = foldWording(value);
      this.#pending = null;
      return;
    }
    if (classes.has("color-accent")) {
      this.#pending = value.toLowerCase();
      return;
    }
    const label = this.#pending;
    this.#pending = null;
    if (label === null || ![...classes].some((name) => VALUE_CELL.test(name))) {
      return;
    }
    const table = this.#section === SECTION_GENERAL ? READ_GENERAL : this.#section === SECTION_DELIVERY ? READ_DELIVERY : {};
    const key = own2(table, label);
    if (key !== void 0 && !(key in this.fields)) {
      this.fields[key] = value;
    }
  }
};
function madridTime(day, time = "00:00") {
  const dayMatch = /^(\d{2})\/(\d{2})\/(\d{2})$/.exec(day);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time);
  if (dayMatch === null || timeMatch === null) {
    return null;
  }
  return zonedIso2(
    {
      year: 2e3 + Number(dayMatch[3]),
      month: Number(dayMatch[2]),
      day: Number(dayMatch[1]),
      hour: Number(timeMatch[1]),
      minute: Number(timeMatch[2])
    },
    ZONE
  );
}
function events(rows) {
  const parsed = rows.map((row) => {
    const [when, status, location] = row;
    const [day, time] = (when ?? "").split(" ");
    const at = row.length === 3 ? madridTime(day ?? "", time ?? "") : null;
    if (at === null) {
      throw new UnexpectedResponseError("TIPSA history has a row of an unexpected shape.");
    }
    return {
      at,
      status: status === "" ? null : status ?? null,
      location: location === "" ? null : location ?? null
    };
  });
  return parsed.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
function readPage(html, barcode) {
  const reader = new PageReader();
  walkHtml2(html, reader);
  const input = (id) => reader.inputs.get(id) ?? "";
  if (IDENTITY_INPUTS.some((id) => !reader.inputs.has(id)) || reader.historyRows === null) {
    throw new UnexpectedResponseError("TIPSA shipment page is missing expected elements.");
  }
  const rebuilt = `${input("CodAgeCargo")}${input("CodAgeOri")}${input("Albaran")}`;
  if (input("envio-localizado") !== barcode || rebuilt !== barcode) {
    throw new UnexpectedResponseError("TIPSA shipment page describes another shipment.");
  }
  const status = cleanText2(input("estado-localizado"));
  return {
    status: status === "" ? null : status,
    fields: reader.fields,
    events: events(reader.historyRows)
  };
}

// providers/tipsa/html.ts
function refreshTarget(html) {
  let target = null;
  walkHtml2(html, {
    start(tag, attrs) {
      if (target !== null || tag !== "meta" || attrs.get("http-equiv")?.toLowerCase() !== "refresh") {
        return;
      }
      const match = /url\s*=\s*(.+)$/i.exec(attrs.get("content") ?? "");
      target = match?.[1]?.trim().replace(/^['"]|['"]$/g, "") ?? null;
    },
    end: () => void 0,
    data: () => void 0
  });
  return target;
}

// providers/tipsa/index.ts
var CARRIER_ID = "tipsa";
var LOOKUP_HOST = "aplicaciones.tip-sa.com";
var DETAIL_HOST = "dinapaqweb.tipsa-dinapaq.com";
var DETAIL_PATH = "/dinapaqweb/detalle_envio.php";
function mapWording(value) {
  if (value === null) {
    return null;
  }
  const folded = foldWording(value);
  return ruleStatus2(CARRIER_ID, folded);
}
var BARCODE_PATTERN = carrierPattern2("tipsa");
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var SHORT_DATE = /^\d{2}\/\d{2}\/\d{2}$/;
var CHALLENGE_MARKERS = ["<title>Just a moment", "cf-browser-verification", "cf_chl_opt"];
var configSchema = z2.looseObject({
  /** The delivery postcode. TIPSA only shows a shipment together with it. */
  postalCode: postcodeSchema({ clean: "none", pattern: /^[\s\S]+$/ }).optional().meta({ title: "Postcode" })
});
var secretSchema = z2.null();
function detailUrl(target) {
  let url;
  try {
    url = new URL(target ?? "");
  } catch {
    throw new UnexpectedResponseError("TIPSA lookup answered without a usable detail address.");
  }
  const names = [...url.searchParams.keys()].sort();
  if (url.origin !== `https://${DETAIL_HOST}` || url.pathname !== DETAIL_PATH || url.hash !== "" || names.join(",") !== "fecha,servicio") {
    throw new UnexpectedResponseError("TIPSA lookup pointed to an unexpected address.");
  }
  const service = url.searchParams.get("servicio") ?? "";
  const date = url.searchParams.get("fecha") ?? "";
  if (service === "" && date === "") {
    return null;
  }
  if (!UUID.test(service) || !SHORT_DATE.test(date)) {
    throw new UnexpectedResponseError("TIPSA lookup parameters have an unexpected shape.");
  }
  return url;
}
async function lookUp(http, barcode, postcode) {
  const lookup = new URL(`https://${LOOKUP_HOST}/cliente/datos_prestashop.php`);
  lookup.searchParams.set("id", barcode);
  lookup.searchParams.set("cp", postcode);
  const headers = { "accept-language": "es-ES,es;q=0.9" };
  const door = await http.request(lookup, { headers, redirect: "manual" });
  expectStatus2(door, "TIPSA", 200);
  if (door.body.includes("No ha proporcionado el CP") || door.body.includes("Error en el CP")) {
    throw new InvalidConfigError("TIPSA did not accept the configured postcode.");
  }
  const url = detailUrl(refreshTarget(door.body));
  if (url === null) {
    return null;
  }
  const detail = await http.request(url, { headers, redirect: "manual", encoding: "latin1" });
  expectStatus2(detail, "TIPSA", 200);
  if (CHALLENGE_MARKERS.some((marker) => detail.body.includes(marker))) {
    throw new CaptchaError2("TIPSA served a bot check instead of the shipment page.");
  }
  return readPage(detail.body, barcode);
}
function number(value) {
  const parsed = Number((value ?? "").replace(",", "."));
  return value === void 0 || value === "" || Number.isNaN(parsed) ? null : parsed;
}
function tipsaSnapshot(page, barcode, report) {
  const history = page.events.map((event) => ({
    at: event.at,
    status: mapWording(event.status),
    rawStatus: event.status ?? "",
    location: event.location
  }));
  const current = mapWording(page.status);
  if (page.status !== null && current === null) {
    report(foldWording(page.status).slice(0, 80));
  }
  const status = current ?? history.find((event) => event.status !== null)?.status ?? null;
  const delivered = status === "delivered";
  const deliveredRow = history.find((event) => event.status === "delivered");
  const fields = page.fields;
  const sender = fields["sender"];
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: page.status,
    delivered,
    // The history row is on Madrid time like every row; the delivery block is the depot's local time.
    deliveredAt: delivered ? deliveredRow?.at ?? madridTime(fields["deliveredDate"] ?? "", fields["deliveredTime"] ?? "") : null,
    pickup: status === "at_pickup_point",
    // A masked name is noise.
    sender: sender === void 0 || sender === "" || sender.includes("*") ? null : sender,
    weightKg: number(fields["weightKg"]),
    history: history.filter((event) => event.rawStatus !== ""),
    raw: { status: page.status, fields, events: page.events }
  });
}
async function track(context, barcodes) {
  const postcode = recipientPostcode2(context, context.config.postalCode, "TIPSA").replace(/\s+/g, "").toUpperCase();
  const report = (wording) => {
    context.reportUnknown("status_text", wording);
  };
  return await trackEach2(barcodes, BARCODE_PATTERN, async (barcode) => {
    const page = await lookUp(context.http, barcode, postcode);
    return page === null ? null : tipsaSnapshot(page, barcode, report);
  });
}
var tipsa = defineCarrier2({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [LOOKUP_HOST]: { intervalMs: 8e3, burst: 1 },
      [DETAIL_HOST]: { intervalMs: 8e3, burst: 1 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// tipsa.entry.ts
var values = Object.values(tipsa_exports);
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/tipsa/index.ts must export one provider");
}
var tipsa_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  tipsa_entry_default as default
};
