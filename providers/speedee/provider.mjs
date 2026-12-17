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
import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  TransientError,
  trackEach
} from "open-parcels/provider";

// providers/speedee/parse.ts
import {
  ruleStatus,
  cleanText,
  readTables,
  rulesTrackingUrl,
  snapshot,
  UnexpectedResponseError,
  localDateTime
} from "open-parcels/provider";
var CARRIER_ID = "speedee";
function classify(value) {
  const key = cleanText(value ?? "").toLowerCase();
  if (key === "") {
    return null;
  }
  return ruleStatus(CARRIER_ID, key);
}
function stem(value) {
  return cleanText(value).replace(/\s*[(:][\s\S]*$/, "").trim();
}
function centralTime(value) {
  const [date, ...clock] = cleanText(value).split(" ");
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
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: stem(summaryStatus),
    deliveredAt: delivered ? centralTime(facts.get("delivered on") ?? "") : null,
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    history,
    raw: { summaryStatus, scans }
  });
}

// providers/speedee/index.ts
var HOST = "packages.speedeedelivery.com";
var CODE_PATTERN = carrierPattern("speedee");
var MAX_PAGE_BYTES = 2e6;
var configSchema = z.looseObject({});
var secretSchema = z.null();
function track(context, barcodes) {
  const report = (text) => {
    context.reportUnknown("status_text", text);
  };
  return trackEach(barcodes, CODE_PATTERN, async (barcode) => {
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
var speeDee = defineCarrier({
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
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/speedee/index.ts must export one provider");
}
var speedee_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  speedee_entry_default as default
};
