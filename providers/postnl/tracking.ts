import {
  asObject,
  InvalidConfigError,
  isObject,
  readObject,
  recipientPostcode,
  text,
  trackEach,
  TransientError,
  UnexpectedResponseError,
  type FetchResult,
  type Json,
  type ProviderContext,
} from "../../provider/api.js";
import { API_HOST, COUNTRIES, postcode, type Config, type Country, type Secret } from "./config.js";
import { shipmentSnapshot } from "./parcel.js";

const STRINGS = { numbers: false } as const;
/** PostNL's 3S barcodes: 1 to 4 customer letters and a serial, 13 or 15 characters in total. */
const PLAUSIBLE = /^(?=(?:.{13}|.{15})$)3S[A-Z]{1,4}[0-9]+$/;

interface Destination {
  readonly country: Country;
  readonly postalCode: string;
}

/** The connection's delivery country, else Home's when PostNL delivers there. */
function deliveryCountry(context: ProviderContext<Config, Secret>): Country {
  const country =
    context.config.country ?? COUNTRIES.find((known) => known === context.home?.country);
  if (country === undefined) {
    throw new InvalidConfigError(
      "PostNL's tracking needs the delivery country: set it on the connection, or Home's in Settings.",
      "country_missing",
    );
  }
  return country;
}

/** The parcel's colli; null for a number PostNL does not know at this country and postcode. */
async function lookUp(
  http: ProviderContext<Config, Secret>["http"],
  barcode: string,
  { country, postalCode }: Destination,
): Promise<Json | null> {
  const key = encodeURIComponent(`${barcode}-${country}-${postalCode}`);
  const url = new URL(`https://${API_HOST}/track-and-trace/api/trackAndTrace/${key}`);
  url.searchParams.set("language", "nl");
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError(`PostNL track & trace answered HTTP ${response.status}.`);
  }
  const colli = readObject(response, "PostNL track & trace")["colli"];
  if (!isObject(colli)) {
    throw new UnexpectedResponseError("PostNL track & trace answered without its colli.");
  }
  const found = colli[barcode];
  if (isObject(found)) {
    return found;
  }
  if (Object.keys(colli).length > 0) {
    throw new UnexpectedResponseError("PostNL track & trace answered about another number.");
  }
  return null;
}

/** PostNL's public page opens a parcel only with its delivery country and postcode. */
function trackingPage(barcode: string, { country, postalCode }: Destination): string {
  const url = new URL("https://postnl.nl/tracktrace/");
  url.search = new URLSearchParams({ B: barcode, P: postalCode, D: country, T: "C" }).toString();
  return url.toString();
}

/** The public answer has no account shipment around the colli, so its fields are read from it. */
function publicShipment(colli: Json, barcode: string, destination: Destination): Json {
  const sender = asObject(asObject(colli["sender"])["names"]);
  return {
    barcode,
    title: text(sender["companyName"], STRINGS) ?? text(sender["personName"], STRINGS),
    delivered: colli["isDelivered"] === true,
    deliveryAddressType:
      colli["isAtRetailLocation"] === true ? "ServicePoint" : colli["deliveryAddressType"],
    detailsUrl: trackingPage(barcode, destination),
  };
}

/** Tracks numbers without an account through PostNL's public track & trace. */
export async function track(
  context: ProviderContext<Config, Secret>,
  barcodes: readonly string[],
): Promise<FetchResult> {
  const destination = {
    country: deliveryCountry(context),
    postalCode: recipientPostcode(context, context.config.postalCode, "PostNL", postcode),
  };
  const report = (kind: string, key: string): void => {
    context.reportUnknown(kind, key);
  };
  return await trackEach(barcodes, PLAUSIBLE, async (barcode) => {
    const colli = await lookUp(context.http, barcode, destination);
    if (colli === null) {
      return null;
    }
    const shipment = publicShipment(colli, barcode, destination);
    return shipmentSnapshot({ shipment, direction: "receiving", colli }, report);
  });
}
