import { z } from "zod";
import {
  carrierPattern,
  asObject,
  defineCarrier,
  isObject,
  readJson,
  trackEach,
  TransientError,
  UnexpectedResponseError,
  type HostLimit,
  type Json,
  type ProviderContext,
  type ProviderHttp,
} from "../../provider/api.js";
import { CARRIER_ID, MARKET_IDS, MARKETS, orderSnapshot, type Market } from "./parse.js";

const CODE_PATTERN = carrierPattern("shopee_xpress");

const configSchema = z.looseObject({
  /** The market the parcels were sent in; a code only resolves on its own market's host. */
  market: z.enum(MARKET_IDS).meta({ title: "Market" }),
});
type Config = z.infer<typeof configSchema>;
const secretSchema = z.null();

/**
 * Returns the `data` block, or null when SPX answers with its error envelope. That envelope
 * looks the same for an unknown code and a broken backend, so null means "no answer", not
 * "does not exist".
 */
async function lookUp(http: ProviderHttp, code: string, market: Market): Promise<Json | null> {
  const { host, language } = MARKETS[market];
  const url = new URL(`https://${host}/shipment/order/open/order/get_order_info`);
  url.searchParams.set("spx_tn", code);
  url.searchParams.set("language_code", language);
  const response = await http.request(url, { headers: { accept: "application/json" } });
  if (response.status !== 200) {
    throw new TransientError(`Shopee Xpress answered HTTP ${response.status}.`);
  }
  const body = asObject(readJson(response, "Shopee Xpress"));
  if (typeof body["retcode"] !== "number") {
    throw new UnexpectedResponseError("Shopee Xpress answered without a result code.");
  }
  if (body["retcode"] !== 0) {
    return null;
  }
  const data = body["data"];
  if (!isObject(data)) {
    throw new UnexpectedResponseError("Shopee Xpress answered success without data.");
  }
  return data;
}

async function track(context: ProviderContext<Config, null>, barcodes: readonly string[]) {
  const market = context.config.market;
  const unanswered = new Set<string>();
  const report = (code: string): void => {
    context.reportUnknown("milestone_code", code);
  };
  // One code at a time through the kit (AU-3-1): a code whose own answer fails is skipped and
  // keeps its lookup state; an error about the connection, or several failures in a row, stops.
  const result = await trackEach(barcodes, CODE_PATTERN, async (barcode) => {
    const raw = await lookUp(context.http, barcode, market);
    if (raw === null) {
      unanswered.add(barcode);
      return null;
    }
    return orderSnapshot(raw, barcode, market, report);
  });
  const really = result.asked === undefined ? null : new Set(result.asked);
  const skipped = (barcode: string): boolean =>
    really !== null && CODE_PATTERN.test(barcode) && !really.has(barcode);
  // The error envelope is no answer, so its codes keep their lookup state instead of reading "not
  // found" (OP-080); so do the codes skipped. A code that cannot be an SPX number counts as asked.
  const asked = barcodes.filter((barcode) => !unanswered.has(barcode) && !skipped(barcode));
  return { snapshots: result.snapshots, complete: asked.length === barcodes.length, asked };
}

const PUBLIC: HostLimit = { intervalMs: 6_000, burst: 2 };

export const shopeeXpress = defineCarrier<Config, null>({
  id: CARRIER_ID,
  configSchema,
  secretSchema,
  signIn: { type: "none" },
  http: {
    limits: {
      ...Object.fromEntries(MARKET_IDS.map((id) => [MARKETS[id].host, PUBLIC])),
      "*": { intervalMs: 10_000, burst: 1 },
    },
  },
  track,
});
