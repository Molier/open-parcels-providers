// Built by tools/build-bundles.mjs from this folder's sources; do not edit.
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// providers/seur/index.ts
var seur_exports = {};
__export(seur_exports, {
  seur: () => seur
});
import { z } from "zod";
import { defineCarrier, SignInRejectedError as SignInRejectedError2 } from "open-parcels/provider";

// providers/seur/account.ts
import {
  asObject as asObject2,
  carrierKey,
  mayHaveMorePages,
  oauthToken,
  readObject,
  SignInRejectedError,
  text as text2,
  TransientError,
  UnexpectedResponseError
} from "open-parcels/provider";

// providers/seur/parse.ts
import {
  ruleStatus,
  asObject,
  isoTime,
  snapshot,
  text
} from "open-parcels/provider";
var CARRIER_ID = "seur";
var STRINGS = { numbers: false };
var TIME = { naive: { zone: "Europe/Madrid" } };
function mapCode(code) {
  return ruleStatus("seur", code);
}
function partyName(party) {
  const object = asObject(party);
  return text(object["razon_social"], STRINGS) ?? text(object["nombre_contacto"], STRINGS);
}
function shipmentSnapshot(raw, direction, report) {
  const barcode = text(raw["clave_envio"], STRINGS);
  if (barcode === null) {
    return null;
  }
  const situations = Array.isArray(raw["situaciones"]) ? raw["situaciones"] : [];
  const history = [];
  for (const item of situations) {
    const event = asObject(item);
    const at = isoTime(event["fecha"], TIME);
    const code2 = text(event["cod_situacion"], STRINGS);
    if (at !== null && code2 !== null) {
      history.push({ at, status: mapCode(code2), rawStatus: code2, location: null });
    }
  }
  history.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const latest = history[0];
  const code = latest?.rawStatus ?? null;
  const status = mapCode(code);
  if (code !== null && status === null) {
    report(code);
  }
  const pickup = raw["tipo_entrega"] === "SHOP";
  const weight = raw["peso"];
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    direction,
    status,
    rawStatus: code,
    deliveredAt: status === "delivered" ? latest?.at ?? null : null,
    pickup,
    pickupPoint: pickup ? text(asObject(raw["destinatario"])["centro_seur"], STRINGS) : null,
    sender: partyName(raw["remitente"]),
    receiver: partyName(raw["destinatario"]),
    weightKg: typeof weight === "number" && Number.isFinite(weight) ? weight : null,
    history,
    raw
  });
}

// providers/seur/account.ts
var SSO_HOST = "sso.seur.com";
var WEB_HOST = "www.seur.com";
var TOKEN_URL = `https://${SSO_HOST}/auth/realms/WEB_PUBLICA_PRO/protocol/openid-connect/token`;
var BACKEND = `https://${WEB_HOST}/miseur-contratacion/backend`;
var WEB_HEADERS = {
  accept: "application/json",
  "content-type": "application/json",
  origin: "https://www.seur.com",
  referer: "https://www.seur.com/miseur/home"
};
function readSession(value, username) {
  const object = asObject2(value);
  const accessToken = text2(object["accessToken"], STRINGS);
  const uuid = text2(object["uuid"], STRINGS);
  return accessToken !== null && uuid !== null && object["username"] === username ? { accessToken, uuid, username } : null;
}
function json(response, what) {
  return readObject(response, `SEUR ${what}`);
}
function backendFailed(body) {
  return text2(body["codigo_error"], STRINGS) !== null || text2(body["msg_error"], STRINGS) !== null;
}
async function signIn(http, credentials) {
  const username = credentials.username.trim();
  const { accessToken } = await oauthToken(http, new URL(TOKEN_URL), {
    carrier: "SEUR sign-in",
    grant: {
      grant_type: "password",
      client_id: carrierKey("seur", "client_id"),
      username,
      password: credentials.password
    },
    headers: { "content-type": "application/x-www-form-urlencoded" },
    refused: [401],
    refusedMessage: "SEUR refused the email or password."
  });
  const profileResponse = await http.request(new URL(`${BACKEND}/consultarDatosUsuario`), {
    method: "POST",
    headers: { ...WEB_HEADERS, authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ username, idioma: "es" })
  });
  const profile = json(profileResponse, "profile");
  if (profileResponse.status !== 200 || backendFailed(profile)) {
    throw new UnexpectedResponseError(`SEUR profile answered HTTP ${profileResponse.status}.`);
  }
  const user = asObject2(profile["usuario"]);
  const uuid = text2(user["uuid"], STRINGS);
  const known = text2(user["username"], STRINGS);
  if (uuid === null) {
    throw new UnexpectedResponseError("SEUR profile carried no account id.");
  }
  if (known !== null && known.toLowerCase() !== username.toLowerCase()) {
    throw new SignInRejectedError("SEUR returned a different account than the one signed in.");
  }
  return { accessToken, uuid, username };
}
async function inbox(http, session) {
  return http.request(new URL(`${BACKEND}/consultarMisEnvios`), {
    method: "POST",
    headers: { ...WEB_HEADERS, authorization: `Bearer ${session.accessToken}` },
    body: JSON.stringify({
      idioma: "ES",
      uuid: session.uuid,
      email: session.username,
      type: "[Shippings] Get Shipping List From Api"
    })
  });
}
async function readInbox(http, store, credentials, logger) {
  let session = readSession(store.load(), credentials.username.trim());
  if (session === null) {
    session = await signIn(http, credentials);
    await store.save(session);
  }
  let response = await inbox(http, session);
  if (response.status === 401) {
    logger.info({}, "SEUR refused the stored token; signing in once.");
    session = await signIn(http, credentials);
    await store.save(session);
    response = await inbox(http, session);
  }
  if (response.status === 401) {
    throw new SignInRejectedError("SEUR refused a fresh token.");
  }
  if (response.status !== 200) {
    throw new TransientError(`SEUR shipment list answered HTTP ${response.status}.`);
  }
  const body = json(response, "shipment list");
  const received = body["recibidos"];
  const sent = body["enviados"];
  if (backendFailed(body) || !Array.isArray(received) || !Array.isArray(sent)) {
    throw new UnexpectedResponseError("SEUR shipment list had an unexpected shape.");
  }
  const objects2 = (list) => list.filter((item) => typeof item === "object" && item !== null);
  return {
    incoming: objects2(received),
    outgoing: objects2(sent),
    // Paging is not documented: a list that says it holds more is not everything.
    complete: !mayHaveMorePages(body, received.length + sent.length)
  };
}

// providers/seur/index.ts
var configSchema = z.looseObject({});
var secretSchema = z.object({
  username: z.string().min(1).meta({ title: "Username" }),
  password: z.string().min(1).meta({ title: "Password" })
}).nullable();
async function fetchAccount(context) {
  if (context.secret === null) {
    throw new SignInRejectedError2("The SEUR account needs an email and password.");
  }
  const lists = await readInbox(context.http, context.session, context.secret, context.logger);
  const report = (code) => {
    context.reportUnknown("status_code", code);
  };
  const read = [
    ...lists.incoming.map((raw) => shipmentSnapshot(raw, "receiving", report)),
    ...lists.outgoing.map((raw) => shipmentSnapshot(raw, "sending", report))
  ];
  const snapshots = read.filter((parcel) => parcel !== null);
  return { snapshots, complete: lists.complete && snapshots.length === read.length };
}
var seur = defineCarrier({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "credentials" },
  http: {
    limits: {
      [SSO_HOST]: { intervalMs: 3e4, burst: 1 },
      [WEB_HOST]: { intervalMs: 1e4, burst: 2 },
      "*": { intervalMs: 1e4, burst: 1 }
    }
  },
  fetchAccount
});

// seur.entry.ts
var values = Object.values(seur_exports);
var objects = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects.length > 1 || objects.length === 0 && functions.length !== 1) {
  throw new Error("providers/seur/index.ts must export one provider");
}
var seur_entry_default = objects.length === 1 ? objects[0] : functions[0]();
export {
  seur_entry_default as default
};
