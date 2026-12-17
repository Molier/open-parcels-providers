import { z } from "zod";
import {
  defineAction,
  PageChangedError,
  UnexpectedResponseError,
  type ActionContext,
  type ActionResult,
  type ParcelSnapshot,
  type ProviderAction,
  type Rules,
} from "../../provider/api.js";
import {
  deliveredLongAgo,
  groupTiles,
  loadTrack,
  MAX_SHIPMENT_LOADS,
  StorefrontReader,
  type AmazonConfig,
  type Page,
  type PageReader,
} from "./account.js";
import type { AmazonSecret } from "./auth.js";
import { buildSnapshots, readsAsStatus } from "./build.js";
import { daysSince, placedDay, today } from "./dates.js";
import { parseOrderList, type OrderList } from "./order-list.js";
import { orderReports } from "./orders.js";
import { nextOrdersPage, parseOrderYears, shipmentKey, type OrderTile } from "./pages.js";
import { loadSession, serializeSession, type AmazonSession } from "./session.js";
import { STOREFRONTS, type Storefront } from "./storefronts.js";

/**
 * "Import history" (decision record 0002 §2.13): every year of the orders page, newest first,
 * page by page, each page's "next" link naming the one after it. Each page's orders are stored from their order lines alone; only shipments
 * placed recently and not delivered long ago get their tracking pages read, a few per batch.
 * Paced well below a person browsing, with a checkpoint after every batch.
 *
 * A year's pages follow its "next" link. The list Amazon serves the provider's mobile User-Agent
 * has no paging list at all (no "next" link), so there the job asks for the year's next orders
 * by `startIndex` (the number of orders read of that year so far), as the desktop list's own
 * paging links do. A page that adds no order the previous one did not list ends the year, so a
 * storefront that ignores `startIndex` costs one page per year, never a loop.
 *
 * The years come from the orders page's time filter. A page without one (Amazon serves the
 * mobile User-Agent the provider reads with a page that may lack it) is no reason to stop: the
 * job then reads the current year and goes back a year at a time, until a year shows no order on
 * its first page. Paging the default listing instead would not reach old orders: it shows only
 * the past three months.
 */

type AmazonActionContext = ActionContext<AmazonConfig, AmazonSecret | null>;

const ORDERS_PATH = "/your-orders/orders";
/** Rest between two page loads: 6 s plus up to 4 s of jitter (the host bucket adds its own). */
const PAGE_REST_MS = 6_000;
const PAGE_JITTER_MS = 4_000;
/** Every this many pages a longer break. */
const BREAK_EVERY_PAGES = 25;
const BREAK_MS = 2 * 60_000;
/** Pages one leg reads; then the job rests an hour and continues on its own. */
const LEG_PAGES = 300;
const LEG_REST_S = 60 * 60;
/** An orders page of an unexpected shape is read once more after this; twice stops the job. */
const SHAPE_RETRY_MS = 60_000;
/** Shipments placed longer ago than this are not followed to their tracking pages. */
const FOLLOW_DAYS = 90;
/** Going back year by year never reads past this one: Amazon opened in 1995. */
const FIRST_YEAR = 1995;
/** The orders page's paging list, there even on a listing of one page. */
const PAGINATION_RE = /<ul\b[^>]*\bclass="a-pagination"/;

/** The job's signal aborted during a rest: the leg ends with what it has. */
class Stopped extends Error {
  override readonly name = "Stopped";
}

const tileSchema = z.object({
  orderId: z.string(),
  lineItemId: z.string(),
  shipmentId: z.string(),
  packageId: z.string(),
  path: z.string(),
  title: z.string(),
  statusText: z.string(),
  note: z.string().nullable(),
  placedText: z.string().nullable(),
  position: z.number(),
  imageUrl: z.string().nullable(),
});

/** One shape only: a checkpoint of another shape (an older import) is discarded and the import starts over. */
const checkpointSchema = z.object({
  /** The years planned, newest first. */
  years: z.array(z.number().int()),
  /** Index into `years` of the year being read. */
  year: z.number().int().min(0),
  /** Path of the current year's next page as its "next" link named it; null: its first page. */
  page: z.string().nullable(),
  /**
   * No time filter listed the years: `years` grows by the year before the last one read while
   * that one had orders, down to `oldest`.
   */
  probing: z.boolean(),
  oldest: z.number().int(),
  /** Pages of the current year read so far, for the phase text. */
  yearPage: z.number().int().min(0),
  /** Orders of the current year read so far: the next page's `startIndex` on a mobile list. */
  yearOrders: z.number().int().min(0),
  /** The order numbers of the current year's last page, to see a page that repeats it. */
  lastPage: z.array(z.string()),
  /** Shipments whose tracking pages are still to be read. */
  pending: z.array(z.array(tileSchema).min(1)),
  orders: z.number().int().min(0),
  parcels: z.number().int().min(0),
});
type Checkpoint = z.infer<typeof checkpointSchema>;

const importInputSchema = z.object({
  since_year: z
    .number()
    .int()
    .min(1995)
    .max(2100)
    .optional()
    .describe("Leave empty to read back to the first order.")
    .meta({ title: "Oldest year" }),
});

/** Paces the leg's page loads and counts them. */
class PacedReader implements PageReader {
  pages = 0;

  constructor(
    private readonly context: AmazonActionContext,
    private readonly reader: StorefrontReader,
  ) {}

  async page(path: string): Promise<Page | null> {
    if (this.pages > 0) {
      const rest =
        this.pages % BREAK_EVERY_PAGES === 0
          ? BREAK_MS
          : PAGE_REST_MS + Math.floor(Math.random() * PAGE_JITTER_MS);
      await this.context.wait(rest);
    }
    if (this.context.signal.aborted) {
      throw new Stopped("The job was stopped.");
    }
    this.pages += 1;
    return this.reader.page(path);
  }

  /** An orders page, read once more after a pause when its shape is not what was expected. */
  async ordersPage<T>(path: string, read: (page: Page | null) => T): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return read(await this.page(path));
      } catch (error) {
        if (!(error instanceof UnexpectedResponseError)) throw error;
        if (attempt > 0) throw new PageChangedError(error.message);
        this.context.reportUnknown("page", "history_unexpected_page");
        await this.context.wait(SHAPE_RETRY_MS);
      }
    }
  }
}

function yearPath(year: number, startIndex = 0): string {
  const query = new URLSearchParams({ timeFilter: `year-${String(year)}` });
  if (startIndex > 0) query.set("startIndex", String(startIndex));
  return `${ORDERS_PATH}?${query.toString()}`;
}

/** Whether a shipment is worth its tracking page: placed recently, not delivered long ago. */
function worthFollowing(rules: Rules, storefront: Storefront, lead: OrderTile, now: Date): boolean {
  const placed = placedDay(lead.placedText);
  if (placed !== null && daysSince(placed, now, storefront.timeZone) > FOLLOW_DAYS) return false;
  return !deliveredLongAgo(rules, lead, now, storefront);
}

/** A shipment's key, from its first line. */
const keyOf = (group: readonly OrderTile[]): string =>
  group[0] === undefined ? "" : shipmentKey(group[0]);

class HistoryImport {
  readonly #storefront: Storefront;
  readonly #session: AmazonSession;
  readonly #reader: StorefrontReader;
  readonly #paced: PacedReader;

  constructor(
    private readonly context: AmazonActionContext,
    private readonly rules: Rules,
  ) {
    this.#storefront = STOREFRONTS[context.config.storefront];
    this.#session = loadSession(context.session.load());
    this.#reader = new StorefrontReader(context, this.#storefront, this.#session);
    this.#paced = new PacedReader(context, this.#reader);
  }

  summary(state: Checkpoint): string {
    return `${String(state.orders)} orders, ${String(state.parcels)} parcels`;
  }

  /** Reads the years the account has orders in, or plans to go back from the current one. */
  async plan(sinceYear: number | undefined): Promise<Checkpoint> {
    const listed = await this.#paced.ordersPage(ORDERS_PATH, (page) => {
      if (page === null) {
        throw new UnexpectedResponseError("Amazon's orders page was not found.");
      }
      const years = parseOrderYears(page.body);
      // Without a time filter it must still read as the orders page: orders or paging.
      const read = parseOrderList(page.body, (text) => readsAsStatus(this.rules, text));
      if (years.length === 0 && read.orders.length === 0 && !PAGINATION_RE.test(page.body)) {
        throw new UnexpectedResponseError("Amazon's orders page lists neither years nor orders.");
      }
      return years;
    });
    const oldest = Math.max(FIRST_YEAR, sinceYear ?? FIRST_YEAR);
    const probing = listed.length === 0;
    if (probing) {
      this.context.reportUnknown("page", "history_no_year_filter");
    }
    const current = today(this.context.clock.now(), this.#storefront.timeZone).year;
    return {
      years: (probing ? [current] : listed).filter((year) => year >= oldest),
      year: 0,
      page: null,
      probing,
      oldest,
      yearPage: 0,
      yearOrders: 0,
      lastPage: [],
      pending: [],
      orders: 0,
      parcels: 0,
    };
  }

  /** Reads the tracking pages of a few pending shipments and stores their parcels. */
  async follow(state: Checkpoint): Promise<Checkpoint> {
    const now = this.context.clock.now();
    const batch = state.pending.slice(0, MAX_SHIPMENT_LOADS);
    const snapshots: ParcelSnapshot[] = [];
    for (const tiles of batch) {
      const lead = tiles[0];
      if (lead === undefined) continue;
      const loaded = await loadTrack(this.context, this.#paced, lead);
      const built = buildSnapshots({
        rules: this.rules,
        storefront: this.#storefront,
        tiles,
        ...loaded,
        now,
        report: (kind, value) => {
          this.context.reportUnknown(kind, value);
        },
      });
      // No return windows: the import reads no order-details pages (owner's decision 2026-12-08).
      snapshots.push(...built);
    }
    await this.context.emit({ snapshots });
    return {
      ...state,
      pending: state.pending.slice(batch.length),
      parcels: state.parcels + snapshots.length,
    };
  }

  /** Reads the next page of the current year and stores its orders. */
  async readPage(state: Checkpoint): Promise<Checkpoint> {
    const year = state.years[state.year];
    if (year === undefined) return state;
    const { list, next } = await this.#paced.ordersPage(state.page ?? yearPath(year), (page) => {
      if (page === null) {
        throw new UnexpectedResponseError("Amazon's orders page for a year was not found.");
      }
      const read = parseOrderList(page.body, (text) => readsAsStatus(this.rules, text));
      return { list: read, next: this.nextPage(state, year, read, page.body) };
    });
    const seen = new Set(state.lastPage);
    if (list.orders.length > 0 && list.orders.every((order) => seen.has(order.orderId))) {
      // The page repeats the one before it: the storefront ignored `startIndex`. Already stored.
      this.context.reportUnknown("page", "history_index_ignored");
      return { ...state, ...this.nextYear(state, year, false) };
    }
    const tiles = list.tiles;
    if (list.encrypted > 0) {
      // Asked for the page without client-side decryption and still sent encrypted blocks: those
      // orders are not imported.
      this.context.reportUnknown("page", "orders_encrypted");
    }
    const emptyYear = list.orders.length === 0 && state.page === null;
    if (emptyYear && !state.probing) {
      // A year the filter offers without physical orders (digital ones are listed elsewhere).
      this.context.reportUnknown("page", "history_year_without_lines");
    }
    const now = this.context.clock.now();
    const follow = [...groupTiles(this.rules, tiles).values()].filter((group) => {
      const lead = group[0];
      return lead !== undefined && worthFollowing(this.rules, this.#storefront, lead, now);
    });
    const orders = orderReports(
      {
        rules: this.rules,
        storefront: this.#storefront,
        now,
        report: (kind, key) => {
          this.context.reportUnknown(kind, key);
        },
      },
      list,
    );
    await this.context.emit({ orders });
    const known = new Set(state.pending.map(keyOf));
    return {
      ...state,
      ...(next === null
        ? this.nextYear(state, year, emptyYear)
        : {
            page: next,
            yearPage: state.yearPage + 1,
            yearOrders: state.yearOrders + list.orders.length,
            lastPage: list.orders.map((order) => order.orderId),
          }),
      pending: [...state.pending, ...follow.filter((group) => !known.has(keyOf(group)))],
      orders: state.orders + orders.length,
    };
  }

  /**
   * The year's next page: the one its "next" link names, or on a list without a paging list (the
   * mobile one) the orders after those read so far. None after a page without orders.
   */
  nextPage(state: Checkpoint, year: number, list: OrderList, body: string): string | null {
    if (list.orders.length === 0) return null;
    if (PAGINATION_RE.test(body)) return nextOrdersPage(body);
    return yearPath(year, state.yearOrders + list.orders.length);
  }

  /** The checkpoint's fields once `year` is read to its end. */
  nextYear(state: Checkpoint, year: number, empty: boolean) {
    return {
      years: this.yearsAfter(state, year, empty),
      year: state.year + 1,
      page: null,
      yearPage: 0,
      yearOrders: 0,
      lastPage: [],
    };
  }

  /**
   * The planned years once `year` is read. Going back year by year, the year before it is added
   * unless `year` had no order (the current year may have none yet) or is the oldest asked for.
   */
  yearsAfter(state: Checkpoint, year: number, empty: boolean): number[] {
    const previous = year - 1;
    const goOn = state.probing && (!empty || state.year === 0) && previous >= state.oldest;
    return goOn ? [...state.years, previous] : state.years;
  }

  async save(state: Checkpoint): Promise<void> {
    // Cookies minted here replace the stored ones; otherwise the polling runs' session stays.
    if (this.#reader.minted) {
      await this.context.session.save(serializeSession(this.#session));
    }
    await this.context.checkpoint.save(state);
    const year = state.years[state.year];
    this.context.progress({
      done: state.year,
      total: state.probing ? null : state.years.length,
      phase:
        year === undefined
          ? "Tracking pages"
          : `${String(year)}: page ${String(state.yearPage + 1)}`,
    });
  }

  async run(saved: Checkpoint | undefined, sinceYear: number | undefined): Promise<ActionResult> {
    let state = saved;
    try {
      await this.#reader.ensureCookies();
      if (state === undefined) {
        state = await this.plan(sinceYear);
        await this.save(state);
      }
      while (state.year < state.years.length || state.pending.length > 0) {
        if (this.context.signal.aborted) {
          return { status: "partial", summary: this.summary(state) };
        }
        if (this.#paced.pages >= LEG_PAGES) {
          return { status: "pause", seconds: LEG_REST_S, summary: this.summary(state) };
        }
        state = state.pending.length > 0 ? await this.follow(state) : await this.readPage(state);
        await this.save(state);
      }
      return { status: "done", summary: this.summary(state) };
    } catch (error) {
      if (error instanceof Stopped && state !== undefined) {
        return { status: "partial", summary: this.summary(state) };
      }
      throw error;
    }
  }
}

/** The "Import history" action of the Amazon provider. */
export function importHistory(
  getRules: () => Rules,
): ProviderAction<AmazonConfig, AmazonSecret | null> {
  return defineAction({
    input: importInputSchema,
    run(context: AmazonActionContext, input) {
      const saved = checkpointSchema.safeParse(context.checkpoint.load());
      return new HistoryImport(context, getRules()).run(
        saved.success ? saved.data : undefined,
        input.since_year,
      );
    },
  });
}
