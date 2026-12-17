import { z } from "zod";
import {
  carrierPattern,
  asArray,
  CaptchaError,
  carrierKey,
  defineCarrier,
  isObject,
  readObject,
  SignInRejectedError,
  TransientError,
  UnexpectedResponseError,
  type ProviderContext,
  trackEach,
} from "../../provider/api.js";

import { ACCOUNT_HOST, accountSignIn, fetchPostnordAccount } from "./account.js";
import { CARRIER_ID, shipmentSnapshot } from "./parcel.js";
import { checkTrackingNumber } from "./check-digits.js";

const HOST = "api2.postnord.com";
const API = `https://${HOST}/rest/shipment/v5/trackandtrace/recipientview`;

const BARCODE = carrierPattern("postnord");

const configSchema = z.looseObject({});
const secretSchema = z
  .object({ refreshToken: z.string().min(1).meta({ title: "Refresh token" }) })
  .nullable();
type Config = z.infer<typeof configSchema>;
type Secret = z.infer<typeof secretSchema>;

function track(context: ProviderContext<Config, Secret>, barcodes: readonly string[]) {
  const report = (status: string): void => {
    context.reportUnknown("status_code", status);
  };
  return trackEach(barcodes, BARCODE, async (barcode) => {
    const url = new URL(API);
    url.search = new URLSearchParams({ id: barcode, locale: "en" }).toString();
    const response = await context.http.request(url, {
      headers: {
        accept: "application/json",
        // The tag PostNord's own tracking website sends; a public client name, not a secret.
        "x-bap-key": carrierKey(CARRIER_ID, "web_client"),
      },
    });
    // A refusal of the web client tag (or a block in front of it) concerns the client as a
    // whole, never one code: it stops the run and pauses the connection, so the next code is not
    // asked (AU-3-1). We never work around it.
    if (response.status === 401 || response.status === 403) {
      throw new CaptchaError(`PostNord refused its web client tag (HTTP ${response.status}).`);
    }
    if (response.status !== 200) {
      throw new TransientError(`PostNord tracking answered HTTP ${response.status}.`);
    }
    const envelope = readObject(response, "PostNord tracking")["TrackingInformationResponse"];
    if (!isObject(envelope)) {
      throw new UnexpectedResponseError("PostNord answered without its tracking envelope.");
    }
    const first: unknown = asArray(envelope["shipments"])[0];
    if (first === undefined) {
      return null;
    }
    if (!isObject(first)) {
      throw new UnexpectedResponseError("PostNord listed something that is not a shipment.");
    }
    // An item id or SSCC answers with its shipment: filed under the code tracked, the shipment id
    // kept as the reference (trackEach does it), so the tracked code never reads as not found.
    return shipmentSnapshot(first, barcode, report);
  });
}

/** PostNord (Denmark, Sweden, Norway, Finland): the public recipient view and the receiver app account. */
export const postnord = defineCarrier<Config, Secret>({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: [accountSignIn<Config>(), { type: "none", kinds: ["tracking"] }],
  http: {
    limits: {
      [HOST]: { intervalMs: 4_000, burst: 2 },
      [ACCOUNT_HOST]: { intervalMs: 10_000, burst: 2 },
      "*": { intervalMs: 10_000, burst: 1 },
    },
  },
  track,
  async fetchAccount(context) {
    if (context.secret === null) {
      throw new SignInRejectedError("Sign in to your PostNord account first.");
    }
    return fetchPostnordAccount(context, context.secret);
  },
});
