// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/poste_italiane/index.ts
var poste_italiane_exports = {};
__export(poste_italiane_exports, {
  posteItaliane: () => posteItaliane
});
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var carrierPattern2 = server.carrierPattern;
var checkDigits2 = server.checkDigits;
var cleanText2 = server.cleanText;
var defineCarrier2 = server.defineCarrier;
var echoRef2 = server.echoRef;
var isoTime2 = server.isoTime;
var objects2 = server.objects;
var readObject = server.readObject;
var rulesStatus2 = server.rulesStatus;
var rulesTrackingUrl2 = server.rulesTrackingUrl;
var snapshot2 = server.snapshot;
var text = server.text;
var trackEach2 = server.trackEach;

// providers/poste_italiane/status.ts
var fold = (value) => cleanText2(value).toLowerCase();
var CARRIER_ID = "poste_italiane";
function normalise(sentence) {
  return fold(sentence).replace(/\be'(?=\s)/g, "è");
}
function sentenceStatus(sentence) {
  if (sentence === null) {
    return null;
  }
  const folded = normalise(sentence);
  const mapped = rulesStatus2(CARRIER_ID, { code: folded, text: folded, fields: { use: "status" } });
  return mapped?.status ?? null;
}
function isPickupSentence(sentence) {
  if (sentence === null) {
    return false;
  }
  const folded = normalise(sentence);
  return rulesStatus2(CARRIER_ID, { text: folded, fields: { use: "pickup" } }) !== null;
}
var MONTHS = [
  "gennaio",
  "febbraio",
  "marzo",
  "aprile",
  "maggio",
  "giugno",
  "luglio",
  "agosto",
  "settembre",
  "ottobre",
  "novembre",
  "dicembre"
];
function estimateDay(value) {
  const match = /consegna prevista(?: entro)?\s+(?:\S+\s+)?(\d{1,2})\s+([a-zà]+)\s+(\d{4})/i.exec(
    value ?? ""
  );
  if (match === null) {
    return null;
  }
  const month = MONTHS.indexOf((match[2] ?? "").toLowerCase()) + 1;
  const day = Number(match[1]);
  const year = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (month === 0 || probe.getUTCDate() !== day) {
    return null;
  }
  return probe.toISOString().slice(0, 10);
}

// providers/poste_italiane/check-digits.ts
var FORMATS = [
  // S10 (IT)
  {
    pattern: /^(?<ServiceType>([A-Z]){2})(?<SerialNumber>([0-9]){8})(?<CheckDigit>([0-9]))(?<CountryCode>IT)$/u,
    checksum: { name: "s10", weightings: [8, 6, 4, 2, 3, 5, 9, 7], modulo: 11 }
  }
];
function checkTrackingNumber(number) {
  return checkDigits2(number, FORMATS);
}

// providers/poste_italiane/index.ts
var text3 = (value) => text(value, { numbers: false });
var CARRIER_ID2 = "poste_italiane";
var ZONE = "Europe/Rome";
var HOST = "www.poste.it";
var API = new URL(`https://${HOST}/online/dovequando/DQ-REST/ricercasemplice`);
var BARCODE = carrierPattern2("poste_italiane");
var configSchema = z2.object({});
var secretSchema = z2.null();
async function lookUp(http, barcode) {
  const response = await http.request(API, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      origin: `https://${HOST}`,
      referer: `https://${HOST}/`
    },
    body: JSON.stringify({ codiceSpedizione: barcode, tipoRichiedente: "WEB", periodoRicerca: 1 })
  });
  if (response.status !== 200) {
    throw new TransientError(`Poste Italiane answered HTTP ${response.status}.`);
  }
  const payload = readObject(response, "Poste Italiane");
  const outcome = payload["esitoRicerca"];
  if (outcome === "3" && text3(payload["idTracciatura"]) !== null) {
    return payload;
  }
  if (outcome === "1" || outcome === "2") {
    return null;
  }
  throw new UnexpectedResponseError("Poste Italiane answered with an unknown envelope.");
}
function pickupPoint(events) {
  for (const event of events) {
    if (!isPickupSentence(text3(event["statoLavorazione"]))) {
      continue;
    }
    const name = text3(event["denominazioneUfficio"]);
    if (name !== null) {
      const address = text3(event["indirizzoUfficio"]);
      return address === null ? name : `${name}, ${address}`;
    }
    const place = text3(event["luogo"]);
    if (place?.toUpperCase().startsWith("UFFICIO POSTALE") === true) {
      return place;
    }
  }
  return null;
}
function toSnapshot(raw, barcode, report) {
  const events = objects2(raw["listaMovimenti"]).map((event) => ({ event, at: isoTime2(event["dataOra"], { naive: "utc", epoch: "ms" }) })).filter((entry) => entry.at !== null).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const history = [];
  for (const { event, at } of events) {
    const sentence = text3(event["statoLavorazione"]);
    if (sentence !== null) {
      history.push({ at, status: sentenceStatus(sentence), rawStatus: sentence, location: null });
    }
  }
  const latest = history[0];
  if (latest?.status === null) {
    report(latest.rawStatus);
  }
  let status = history.find((entry) => entry.status !== null)?.status ?? null;
  if (String(raw["stato"]) === "5") {
    status = "delivered";
  }
  const delivered = status === "delivered";
  const day = delivered ? null : estimateDay(text3(raw["dataPrevistaConsegna"]));
  const code = text3(raw["idTracciatura"]) ?? barcode;
  return snapshot2({
    carrier: CARRIER_ID2,
    // Filed under the code tracked; the carrier's own number (a re-label) is only a reference.
    trackingNumber: barcode,
    externalRef: echoRef2(code, barcode),
    status,
    rawStatus: latest?.rawStatus ?? text3(raw["stato"]),
    delivered,
    deliveredAt: delivered ? history.find((entry) => entry.status === "delivered")?.at ?? null : null,
    expectedFrom: day === null ? null : isoTime2(`${day}T00:00:00`, { naive: { zone: ZONE } }),
    expectedTo: day === null ? null : isoTime2(`${day}T23:59:59`, { naive: { zone: ZONE } }),
    pickup: status === "at_pickup_point",
    pickupPoint: pickupPoint(events.map((entry) => entry.event)),
    url: rulesTrackingUrl2(CARRIER_ID2, code),
    history,
    raw
  });
}
function track(context, barcodes) {
  const report = (sentence) => {
    context.reportUnknown("status_text", sentence);
  };
  return trackEach2(barcodes, BARCODE, async (barcode) => {
    const raw = await lookUp(context.http, barcode);
    return raw === null ? null : toSnapshot(raw, barcode, report);
  });
}
var posteItaliane = defineCarrier2({
  id: CARRIER_ID2,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [HOST]: { intervalMs: 5e3, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  track
});

// poste_italiane.entry.ts
var values = Object.values(poste_italiane_exports);
var objects3 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects3.length > 1 || objects3.length === 0 && functions.length !== 1) {
  throw new Error("providers/poste_italiane/index.ts must export one provider");
}
var poste_italiane_entry_default = objects3.length === 1 ? objects3[0] : functions[0]();
export {
  poste_italiane_entry_default as default
};
