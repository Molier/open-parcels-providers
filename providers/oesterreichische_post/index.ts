import { z } from "zod";
import { defineCarrier, type ProviderContext, trackEach } from "../../provider/api.js";
import { CARRIER_ID, TRACKING_HOST } from "./shared.js";
import { BARCODE_PATTERN, lookUp, trackingSnapshot } from "./tracking.js";
import { checkTrackingNumber } from "./check-digits.js";

const configSchema = z.looseObject({
  /** Language of event texts and place names; the carrier knows only German and English. */
  language: z.enum(["de", "en"]).optional().meta({ title: "Language" }),
});
type Config = z.infer<typeof configSchema>;

/** The public tracking is keyed on the code alone; there is no account. */
const secretSchema = z.null();
type Secret = z.infer<typeof secretSchema>;

function track(context: ProviderContext<Config, Secret>, barcodes: readonly string[]) {
  const report = (key: string): void => {
    context.reportUnknown("status_code", key);
  };
  const language = context.config.language ?? "de";
  // One at a time: the host limiter paces them, and an error stops the run before more go out.
  return trackEach(barcodes, BARCODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode, language);
    return raw === null ? null : trackingSnapshot(raw, barcode, report);
  });
}

export const oesterreichischePost = defineCarrier<Config, Secret>({
  id: CARRIER_ID,
  checkTrackingNumber,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      [TRACKING_HOST]: { intervalMs: 5_000, burst: 2 },
      "*": { intervalMs: 10_000, burst: 1 },
    },
  },
  track,
});
