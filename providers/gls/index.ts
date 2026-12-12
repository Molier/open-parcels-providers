import { z } from "zod";
import {
  carrierPattern,
  defineCarrier,
  InvalidConfigError,
  recipientPostcode,
  unknownReporter,
  postcodeSchema,
  type ParcelSnapshot,
  type ProviderContext,
  trackEach,
} from "../../provider/api.js";
import { DE_IDENTITY_HOST, DE_PARCEL_HOST, deSnapshot, GlsGermany } from "./de.js";
import { ES_HOST, esSnapshot, lookUpEs } from "./es.js";
import { groupSnapshot, lookUpGroup } from "./group.js";
import { CA_HOST, caSnapshot, lookUpCa, lookUpUs, US_HOST, usSnapshot } from "./na.js";
import { lookUpNl, nlSnapshot } from "./nl.js";
import { lookUpPl, PL_HOST, plSnapshot } from "./pl.js";
import { CARRIER_ID, COUNTRIES, GROUP_COUNTRIES, NL_HOST, type NationalCountry } from "./shared.js";
import { checkTrackingNumber } from "./check-digits.js";

/** GLS parcel numbers: digits, or short letter-and-digit references. Anything else is never sent. */
const BARCODE_PATTERN = carrierPattern("gls");

/**
 * Every GLS lookup is keyed on the delivery country and, for history, the delivery postcode, so
 * a tracking connection covers parcels delivered to one address. Poland and the US never send it.
 */
const POSTCODE = postcodeSchema({ pattern: /^[A-Za-z0-9 -]{3,10}$/ });

/** Both fall back to Home's (Settings) when not set, for parcels delivered home. */
const configSchema = z.looseObject({
  country: z.enum(COUNTRIES).optional().meta({ title: "Country" }),
  postalCode: POSTCODE.optional().meta({ title: "Postcode" }),
});
type Config = z.infer<typeof configSchema>;

const secretSchema = z.null();
type Secret = z.infer<typeof secretSchema>;

type Report = (code: string) => void;
type Lookup = (barcode: string) => Promise<ParcelSnapshot | null>;

function nationalLookup(
  context: ProviderContext<Config, Secret>,
  postcode: string,
  country: NationalCountry,
  report: Report,
  germany: () => GlsGermany,
): Lookup {
  const { http, logger, clock } = context;
  switch (country) {
    case "NL":
      return async (code) => {
        const raw = await lookUpNl(http, code, postcode);
        return raw === null ? null : nlSnapshot(raw, code, postcode, report);
      };
    case "DE":
      return async (code) => {
        const raw = await germany().parcel(code, postcode);
        return raw === null ? null : deSnapshot(raw, code, report);
      };
    case "ES":
    case "PT":
      return async (code) => {
        const raw = await lookUpEs(http, logger, clock.now(), code, postcode);
        return raw === null ? null : esSnapshot(raw, { barcode: code, postcode, country }, report);
      };
    case "PL":
      return async (code) => {
        const raw = await lookUpPl(http, code);
        return raw === null ? null : plSnapshot(raw, code, report);
      };
    case "US":
      return async (code) => {
        const raw = await lookUpUs(http, code);
        return raw === null ? null : usSnapshot(raw, code, report);
      };
    case "CA":
      return async (code) => {
        const raw = await lookUpCa(http, code, postcode);
        return raw === null ? null : caSnapshot(raw, code, report);
      };
  }
}

/** The connection's delivery country, else Home's when GLS serves it. */
function deliveryCountry(context: ProviderContext<Config, Secret>): (typeof COUNTRIES)[number] {
  const own = context.config.country;
  if (own !== undefined) return own;
  const home = COUNTRIES.find((country) => country === context.home?.country);
  if (home === undefined) {
    throw new InvalidConfigError(
      "GLS's tracking needs the delivery country: set it on the connection, or Home's in Settings.",
      "country_missing",
    );
  }
  return home;
}

async function track(context: ProviderContext<Config, Secret>, barcodes: readonly string[]) {
  const country = deliveryCountry(context);
  const postalCode = recipientPostcode(context, context.config.postalCode, "GLS", POSTCODE);
  const report = unknownReporter(context, "status_code", { once: false });
  let germany: GlsGermany | null = null;
  const openGermany = (): GlsGermany => {
    germany ??= new GlsGermany(
      context.http,
      context.logger,
      () => context.clock.now().getTime(),
      context.session.load(),
    );
    return germany;
  };
  const group = GROUP_COUNTRIES[country];
  const lookUp: Lookup =
    group === undefined
      ? nationalLookup(context, postalCode, country as NationalCountry, report, openGermany)
      : async (code) => {
          const millis = context.clock.now().getTime();
          const raw = await lookUpGroup(context.http, millis, group, code, postalCode);
          return raw === null ? null : groupSnapshot(raw, code, group, report);
        };
  try {
    // One at a time: the host limiter paces them, and an error stops the run before more go out.
    // GLS answers with its own parcel number in some networks; trackEach keeps the tracked code as
    // the key.
    return await trackEach(barcodes, BARCODE_PATTERN, lookUp);
  } finally {
    await (germany as GlsGermany | null)?.save(context.session);
  }
}

const paced = { intervalMs: 5_000, burst: 2 };

export const gls = defineCarrier<Config, Secret>({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [NL_HOST]: paced,
      "gls-group.com": paced,
      "gls-group.eu": paced,
      [DE_IDENTITY_HOST]: { intervalMs: 30_000, burst: 1 },
      [DE_PARCEL_HOST]: paced,
      [ES_HOST]: paced,
      [PL_HOST]: paced,
      [US_HOST]: paced,
      [CA_HOST]: paced,
      "*": { intervalMs: 10_000, burst: 1 },
    },
  },
  track,
});
