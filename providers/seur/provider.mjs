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
import { z as z2 } from "zod";

// open-parcels-api:api
import * as server from "open-parcels/provider";

// open-parcels-kit:kit/oauth.ts
async function oauthToken(http, url, request) {
  const response = await http.request(url, {
    method: "POST",
    headers: {
      accept: "application/json",
      ...request.json === true ? { "content-type": "application/json" } : {},
      ...request.headers
    },
    body: request.json === true ? JSON.stringify(request.grant) : new URLSearchParams(request.grant)
  });
  if (request.refused?.includes(response.status) === true || isOAuthRefusal(response)) {
    throw new SignInRejectedError(
      request.refusedMessage ?? `${request.carrier} refused the sign-in.`
    );
  }
  if (response.status !== 200) {
    throw new TransientError(`${request.carrier} answered HTTP ${response.status}.`);
  }
  const body = readObject(response, request.carrier);
  const accessToken = text(body["access_token"]);
  if (accessToken === null) {
    throw new UnexpectedResponseError(`${request.carrier} answered without an access token.`);
  }
  const expiresIn = num(body["expires_in"]);
  return {
    accessToken,
    refreshToken: text(body["refresh_token"]),
    expiresInMs: expiresIn === null ? null : expiresIn * 1e3,
    body
  };
}

// open-parcels-kit:postcode.ts
import { z } from "zod";

// open-parcels-api:api
var SignInRejectedError = server.SignInRejectedError;
var TransientError = server.TransientError;
var UnexpectedResponseError = server.UnexpectedResponseError;
var asObject2 = server.asObject;
var carrierKey2 = server.carrierKey;
var defineCarrier2 = server.defineCarrier;
var isOAuthRefusal = server.isOAuthRefusal;
var isoTime2 = server.isoTime;
var mayHaveMorePages2 = server.mayHaveMorePages;
var num = server.num;
var readObject = server.readObject;
var ruleStatus2 = server.ruleStatus;
var snapshot2 = server.snapshot;
var text = server.text;

// providers/seur/parse.ts
var CARRIER_ID = "seur";
var STRINGS = { numbers: false };
var TIME = { naive: { zone: "Europe/Madrid" } };
function mapCode(code) {
  return ruleStatus2("seur", code);
}
function partyName(party) {
  const object = asObject2(party);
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
    const event = asObject2(item);
    const at = isoTime2(event["fecha"], TIME);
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
  return snapshot2({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    direction,
    status,
    rawStatus: code,
    deliveredAt: status === "delivered" ? latest?.at ?? null : null,
    pickup,
    pickupPoint: pickup ? text(asObject2(raw["destinatario"])["centro_seur"], STRINGS) : null,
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
  const accessToken = text(object["accessToken"], STRINGS);
  const uuid = text(object["uuid"], STRINGS);
  return accessToken !== null && uuid !== null && object["username"] === username ? { accessToken, uuid, username } : null;
}
function json(response, what) {
  return readObject(response, `SEUR ${what}`);
}
function backendFailed(body) {
  return text(body["codigo_error"], STRINGS) !== null || text(body["msg_error"], STRINGS) !== null;
}
async function signIn(http, credentials) {
  const username = credentials.username.trim();
  const { accessToken } = await oauthToken(http, new URL(TOKEN_URL), {
    carrier: "SEUR sign-in",
    grant: {
      grant_type: "password",
      client_id: carrierKey2("seur", "client_id"),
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
  const uuid = text(user["uuid"], STRINGS);
  const known = text(user["username"], STRINGS);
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
  const objects3 = (list) => list.filter((item) => typeof item === "object" && item !== null);
  return {
    incoming: objects3(received),
    outgoing: objects3(sent),
    // Paging is not documented: a list that says it holds more is not everything.
    complete: !mayHaveMorePages2(body, received.length + sent.length)
  };
}

// providers/seur/index.ts
var configSchema = z2.looseObject({});
var secretSchema = z2.object({
  username: z2.string().min(1).meta({ title: "Username" }),
  password: z2.string().min(1).meta({ title: "Password" })
}).nullable();
async function fetchAccount(context) {
  if (context.secret === null) {
    throw new SignInRejectedError("The SEUR account needs an email and password.");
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
var seur = defineCarrier2({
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
var objects2 = values.filter((value) => typeof value === "object" && value !== null);
var functions = values.filter((value) => typeof value === "function");
if (objects2.length > 1 || objects2.length === 0 && functions.length !== 1) {
  throw new Error("providers/seur/index.ts must export one provider");
}
var seur_entry_default = objects2.length === 1 ? objects2[0] : functions[0]();
export {
  seur_entry_default as default
};
