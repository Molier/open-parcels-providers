import { z } from "zod";
import { defineCarrier, pastedRedirect, SignInRejectedError } from "../../provider/api.js";
import { fetchDeAccount } from "./de-account.js";
import { readDeLive } from "./de-live.js";
import { DHL_EMAIL_RULES } from "./email-rules.js";
import { CARRIER_ID } from "./constants.js";
import { finishSignIn, startSignIn } from "./de-session.js";
import { IBERIA_HOST } from "./iberia.js";
import { fetchNlAccount, NL_HOST, nlSignIn } from "./nl-account.js";
import { fetchPlAccount, plSignIn } from "./pl-account.js";
import { PL_HOST } from "./pl-public.js";
import { SWEDEN_HOST } from "./sweden.js";
import { DEFAULT_LANGUAGE, LANGUAGES, TRACKING_HOST } from "./post-constants.js";
import { DEUTSCHE_POST_EMAIL_RULES } from "./post-email-rules.js";
import { isDeutschePostCode } from "./post-formats.js";
import { trackCodes as trackLetters } from "./post-tracking.js";
import { trackCodes } from "./tracking.js";
import { checkTrackingNumber } from "./check-digits.js";

/**
 * Sign-in data. A German account connection stores the refresh token from the pasted-link sign-in, a
 * Dutch one the account's email and password, a Polish one its device id and session cookies;
 * a tracking connection may store the user's own key for
 * DHL's official tracking API.
 */
const secretSchema = z
  .object({
    refreshToken: z.string().min(1).optional().meta({ title: "Refresh token" }),
    apiKey: z.string().min(1).optional().meta({ title: "API key" }),
    nl: z
      .object({
        email: z.string().min(1).meta({ title: "Email" }),
        password: z.string().min(1).meta({ title: "Password" }),
      })
      .optional()
      .meta({ title: "DHL Netherlands account" }),
    pl: z
      .object({
        deviceId: z.string().min(1).meta({ title: "Device ID" }),
        jar: z.unknown().meta({ title: "Cookies" }),
      })
      .optional()
      .meta({ title: "Mój DHL account" }),
  })
  .nullable();
type Secret = z.infer<typeof secretSchema>;

const configSchema = z.looseObject({
  /**
   * Regional DHL networks to ask as well, for parcels the gateway does not know: `ES`/`PT`
   * (DHL eCommerce Iberia), `SE` (DHL Freight Sweden) and `PL` (Mój DHL's public lookup, behind a
   * proof-of-work challenge). Off by default, so codes are not
   * sent to back ends that cannot know them.
   */
  regions: z
    .array(z.enum(["ES", "PT", "SE", "PL"]))
    .optional()
    .meta({
      title: "Regions",
      description:
        "Regional DHL networks to ask as well. PL: Mój DHL's public lookup asks every client to " +
        "compute a proof of work first (up to 2,000,000 SHA-256 hashes, at most 4 seconds of CPU " +
        "per lookup), which open-parcels does; it never answers a challenge meant for a person. " +
        "With a DHL API key (optional sign-in) Polish parcels come from DHL's official API " +
        "instead, without the proof of work.",
    }),
  /** Which DHL account an account connection reads: dhl.de (default), my.dhlecommerce.nl or mojdhl.pl. */
  account: z.enum(["de", "nl", "pl"]).optional().meta({ title: "Account" }),
  /** The language of Deutsche Post's letter event texts. It only changes display texts. */
  language: z.enum(LANGUAGES).optional().meta({ title: "Language" }),
});
type Config = z.infer<typeof configSchema>;

/**
 * DHL and Deutsche Post. Tracking sends Deutsche Post's letters (German S10 letters, Matrixcodes)
 * to deutschepost.de's letter tracking and everything else to the keyless DHL Parcel gateway and,
 * with a key, DHL's official API, merging their answers. The German account lists everything a
 * dhl.de account sees; the Dutch account everything my.dhlecommerce.nl lists.
 */
export const dhlDeutschePost = defineCarrier<Config, Secret>({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  emailRules: [...DHL_EMAIL_RULES, ...DEUTSCHE_POST_EMAIL_RULES],
  signIn: [
    pastedRedirect<Config, Secret>({
      id: "de_account",
      label: "DHL Germany account (sign in in your browser)",
      kinds: ["account"],
      when: (config) => config.account !== "nl" && config.account !== "pl",
      // DHL ends a finished sign-in on a blank page; reopening the address reaches the callback.
      resumeOnBlankPage: true,
      start: () => Promise.resolve(startSignIn()),
      finish: (context, state, pasted) => finishSignIn(context.http, state, pasted),
    }),
    nlSignIn<Config>({ when: (config) => config.account === "nl" }),
    plSignIn<Config>({ when: (config) => config.account === "pl" }),
    {
      type: "api_key",
      id: "tracking_api_key",
      label: "DHL API key (optional)",
      kinds: ["tracking"],
      fields: z.object({
        apiKey: z.string().min(1).meta({ title: "DHL API key" }).meta({ title: "API key" }),
      }),
    },
  ],
  http: {
    // Conservative: these are free services; nothing here needs to be fast.
    limits: {
      "api-gw.dhlparcel.nl": { intervalMs: 6_000, burst: 2 },
      // The official API's free tier allows about one call per five seconds.
      "api-eu.dhl.com": { intervalMs: 6_000, burst: 1 },
      "login.dhl.de": { intervalMs: 5_000, burst: 2 },
      "www.dhl.de": { intervalMs: 6_000, burst: 2 },
      [NL_HOST]: { intervalMs: 6_000, burst: 2 },
      [IBERIA_HOST]: { intervalMs: 6_000, burst: 2 },
      [SWEDEN_HOST]: { intervalMs: 6_000, burst: 2 },
      [PL_HOST]: { intervalMs: 8_000, burst: 2 },
      // A free public page behind a bot check.
      [TRACKING_HOST]: { intervalMs: 8_000, burst: 1 },
      "*": { intervalMs: 10_000, burst: 1 },
    },
  },
  async fetchAccount(context) {
    if (context.config.account === "nl") {
      const credentials = context.secret?.nl;
      if (credentials === undefined) {
        throw new SignInRejectedError("Sign in to your DHL Netherlands account first.");
      }
      return fetchNlAccount(context, credentials);
    }
    if (context.config.account === "pl") {
      const signedIn = context.secret?.pl;
      if (signedIn === undefined) {
        throw new SignInRejectedError("Sign in to your Mój DHL account first.");
      }
      return fetchPlAccount(context, signedIn);
    }
    const refreshToken = context.secret?.refreshToken;
    if (refreshToken === undefined) {
      throw new SignInRejectedError("Sign in to your DHL account first.");
    }
    return fetchDeAccount(context, refreshToken);
  },
  async readLive(context, target) {
    // The German account only: its answer carries the courier map for its own parcels.
    const refreshToken = context.secret?.refreshToken;
    if (context.config.account === "nl" || context.config.account === "pl") return null;
    if (refreshToken === undefined) return null;
    return readDeLive(context, refreshToken, target);
  },
  async track(context, barcodes) {
    const letters = barcodes.filter((code) => isDeutschePostCode(code));
    const parcels = barcodes.filter((code) => !isDeutschePostCode(code));
    const regions = new Set(context.config.regions ?? []);
    const fromDhl =
      parcels.length === 0
        ? null
        : await trackCodes(context, context.secret?.apiKey ?? null, parcels, {
            iberia: regions.has("ES") || regions.has("PT"),
            sweden: regions.has("SE"),
            poland: regions.has("PL"),
          });
    const fromPost =
      letters.length === 0
        ? null
        : await trackLetters(context, letters, context.config.language ?? DEFAULT_LANGUAGE);
    // A code one part skipped keeps its lookup state (AU-3-1); unset: every code was asked.
    const skipped = fromDhl?.asked !== undefined || fromPost?.asked !== undefined;
    return {
      snapshots: [...(fromDhl?.snapshots ?? []), ...(fromPost?.snapshots ?? [])],
      complete: !skipped,
      ...(skipped
        ? { asked: [...(fromDhl?.asked ?? parcels), ...(fromPost?.asked ?? letters)] }
        : {}),
    };
  },
});
