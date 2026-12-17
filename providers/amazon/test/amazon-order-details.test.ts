import { readFileSync } from "node:fs";
import path from "node:path";
import { loadRules } from "open-parcels-rules";
import { describe, expect, it } from "vitest";
import { readAccount, type AmazonContext } from "../../../src/carriers/amazon/account.js";
import { readsAsStatus } from "../../../src/carriers/amazon/build.js";
import { amazonCarrier } from "../../../src/carriers/amazon/index.js";
import { parseOrderList } from "../../../src/carriers/amazon/order-list.js";
import {
  MAX_DETAILS_LOADS,
  parseOrderDetails,
} from "../../../src/carriers/amazon/order-details.js";
import { parseTotal } from "../../../src/carriers/amazon/orders.js";
import { loadSession, serializeSession } from "../../../src/carriers/amazon/session.js";
import { restoreJar, SignInRejectedError } from "../../../src/provider/api.js";
import { FakeClock } from "../../helpers.js";
import { fakeContext, fakeNetwork, html, json } from "../harness.js";
import {
  CAPTCHA_PAGE,
  cookieExchange,
  ordersPage,
  pagingHref,
  plain,
  SIGN_IN_PAGE,
  type TileSpec,
} from "./amazon-fixtures.js";

/**
 * The mobile pages the provider is served (it reads with a phone's User-Agent): the orders list
 * names neither return window nor total, so both come from each order's details page, read once
 * per order and remembered.
 */

const FIXTURES = path.join(import.meta.dirname, "..", "..", "fixtures", "orders", "amazon");
const LIST = readFileSync(path.join(FIXTURES, "orders-en-mobile.html"), "utf8");
const DETAILS = readFileSync(path.join(FIXTURES, "order-details-en-mobile.html"), "utf8");
/** The order the details fixture is of. */
const FIXTURE_ORDER = "900-0000000-0000502";

const rules = loadRules();
const plugin = amazonCarrier(rules);
const isStatus = (text: string): boolean => readsAsStatus(rules, text);
const REFRESH = ["Atnr", "made", "up"].join("|");
const DETAILS_PATH = "/your-orders/order-details";

/** The details fixture as another order's page: its number, windows and total swapped. */
function detailsOf(orderId: string): string {
  if (orderId === FIXTURE_ORDER) return DETAILS;
  if (orderId === "900-0000000-0000501") {
    return DETAILS.replaceAll(FIXTURE_ORDER, orderId)
      .replace("31 January 2027", "15 January 2027")
      .replace("2 January 2027", "20 January 2027")
      .replaceAll("€23.45", "€8.15");
  }
  return DETAILS.replaceAll(FIXTURE_ORDER, orderId);
}

/** A signed-in amazon.de serving `list` and every order's details page (a page, or an answer). */
function account(list: string, details: (orderId: string) => string | Response = detailsOf) {
  const network = fakeNetwork([
    ({ url }) => {
      if (url.pathname === "/ap/exchangetoken/cookies") return json(cookieExchange("amazon.de"));
      if (url.pathname.endsWith("/your-orders/orders")) {
        return html(list);
      }
      if (url.pathname.endsWith(DETAILS_PATH)) {
        const page = details(url.searchParams.get("orderID") ?? "");
        return typeof page === "string" ? html(page) : page;
      }
      return html("", 404);
    },
  ]);
  const fake = fakeContext(plugin, network.fetchImpl, {
    clock: new FakeClock("2026-12-08T10:00:00.000Z"),
  });
  const context: AmazonContext = {
    ...fake.base,
    config: { storefront: "amazon.de" },
    secret: { refreshToken: REFRESH, deviceSerial: "0123456789ABCDEF0123456789ABCDEF" },
  };
  return {
    context,
    fake,
    /** The details pages asked for so far, by order number. */
    detailsRead: () =>
      network.calls
        .filter((call) => call.url.pathname.endsWith(DETAILS_PATH))
        .map((call) => call.url.searchParams.get("orderID")),
    paths: () => network.calls.map((call) => call.url.pathname),
  };
}

const returnsOf = (result: Awaited<ReturnType<typeof readAccount>>) =>
  new Map(result.snapshots.map((s) => [s.order?.orderNumber, s.order?.returnUntil ?? null]));

const totalsOf = (result: Awaited<ReturnType<typeof readAccount>>) =>
  new Map(result.orders?.map((order) => [order.order.orderNumber, order.total]));

/** What the session store remembers of an order. */
function remembered(stored: unknown, orderId: string): Record<string, unknown> | undefined {
  const orders = (stored as { orders?: Record<string, Record<string, unknown>> }).orders;
  return orders?.[orderId];
}

/** The session store with one remembered order changed. */
function withOrder(stored: unknown, orderId: string, change: Record<string, unknown>): unknown {
  const session = structuredClone(stored) as { orders: Record<string, Record<string, unknown>> };
  session.orders[orderId] = { ...session.orders[orderId], ...change };
  return session;
}

describe("Amazon mobile orders list", () => {
  it("reads each item's status, from the primary or the secondary line alike", () => {
    const list = parseOrderList(LIST, isStatus);
    expect(
      list.tiles.map((tile) => [tile.orderId, tile.title, tile.statusText, tile.placedText]),
    ).toEqual([
      ["900-0000000-0000501", "Made-up desk lamp", "Delivered 7 December", "6 December 2026"],
      ["900-0000000-0000502", "Made-up tea towel", "Delivered 3 December", "1 December 2026"],
      ["900-0000000-0000502", "Made-up oven glove", "Delivered 3 December", "1 December 2026"],
      ["900-0000000-0000503", "Made-up plant pot", "Delivered 1 October", "1 October 2026"],
    ]);
    expect(list.tiles[0]?.note).toBe("Parcel was left in letterbox");
    expect(list.orders.map((order) => order.totalText)).toEqual([null, null, null]);
    expect(list.encrypted).toBe(0);
  });

  it("asks for the list without client-side decryption, and reads two pages at most", async () => {
    const line = (n: number): TileSpec => ({
      orderId: `900-0000000-${String(700 + n).padStart(7, "0")}`,
      shipmentId: `MadeUpShip${String(700 + n)}`,
      title: `Made-up item ${String(n)}`,
      status: "Delivered 3 October",
      placed: "1 October 2026",
    });
    const network = fakeNetwork([
      ({ url }) => {
        if (url.pathname === "/ap/exchangetoken/cookies") return json(cookieExchange("amazon.de"));
        const page = Number(url.searchParams.get("page") ?? "0");
        return html(ordersPage([line(page)], { next: page + 1 }));
      },
    ]);
    const fake = fakeContext(plugin, network.fetchImpl, {
      clock: new FakeClock("2026-12-08T10:00:00.000Z"),
    });
    const result = await readAccount(
      {
        ...fake.base,
        config: { storefront: "amazon.de" },
        secret: { refreshToken: REFRESH, deviceSerial: "0123456789ABCDEF0123456789ABCDEF" },
      },
      rules,
    );
    expect(network.calls.map((call) => `${call.url.pathname}${call.url.search}`).slice(1)).toEqual([
      plain("/your-orders/orders"),
      plain(pagingHref(undefined, 1).replaceAll("&amp;", "&")),
    ]);
    expect(result.orders).toHaveLength(2);
    for (const report of result.orders ?? []) {
      expect(report.order.url).toBe(
        `https://www.amazon.de/your-orders/order-details?orderID=${report.order.orderNumber}`,
      );
    }
    // Older pages follow that this run did not read.
    expect(result.complete).toBe(false);
  });

  it("reports blocks still sent encrypted and keeps the result incomplete", async () => {
    const encrypted =
      `<div class="csd-encrypted-sensitive" id="00000000-0000-4000-8000-000000000000">` +
      `<noscript><meta http-equiv="refresh" content="0;url=?disableCsd=no-js"></noscript></div>`;
    const { context, fake } = account(LIST.replace("</body>", `${encrypted}</body>`));
    const result = await readAccount(context, rules);
    expect(fake.unknown).toContain("page:orders_encrypted");
    expect(result.complete).toBe(false);
    expect(returnsOf(result).has(FIXTURE_ORDER)).toBe(true);
  });

  it("reads totals in either notation", () => {
    expect(parseTotal("€23.45")).toEqual({ amount: 23.45, currency: "EUR" });
    expect(parseTotal("1.234,56 €")).toEqual({ amount: 1234.56, currency: "EUR" });
    expect(parseTotal("€1,234.56")).toEqual({ amount: 1234.56, currency: "EUR" });
    expect(parseTotal("£7")).toEqual({ amount: 7, currency: "GBP" });
    expect(parseTotal("CDN$ 12.00")).toEqual({ amount: 12, currency: "CAD" });
    expect(parseTotal("$1,234")).toEqual({ amount: 1234, currency: "USD" });
    expect(parseTotal("free")).toBeNull();
    expect(parseTotal(null)).toBeNull();
  });
});

describe("Amazon order details", () => {
  it("reads every item's return window and the grand total", () => {
    expect(parseOrderDetails(DETAILS)).toEqual({
      orderId: FIXTURE_ORDER,
      returnWindows: ["Eligible until 31 January 2027", "Eligible until 2 January 2027"],
      unreadReturns: [],
      totalText: "€23.45",
    });
    expect(parseOrderDetails("<html><body><p>Something else</p></body></html>")).toBeNull();
  });

  it("fills returnUntil (the earliest item's) and the total from the details pages", async () => {
    const { context, fake, detailsRead } = account(LIST);
    const result = await readAccount(context, rules);
    expect(returnsOf(result)).toEqual(
      new Map([
        ["900-0000000-0000501", "2027-01-15"],
        ["900-0000000-0000502", "2027-01-02"],
        // Placed over 45 days ago: its window is not looked up.
        ["900-0000000-0000503", null],
      ]),
    );
    expect(totalsOf(result)).toEqual(
      new Map([
        ["900-0000000-0000501", { amount: 8.15, currency: "EUR" }],
        ["900-0000000-0000502", { amount: 23.45, currency: "EUR" }],
        ["900-0000000-0000503", null],
      ]),
    );
    // Oldest placed first.
    expect(detailsRead()).toEqual(["900-0000000-0000502", "900-0000000-0000501"]);
    expect(fake.unknown.filter((entry) => entry.includes("order_details"))).toEqual([]);
  });

  it("asks under the list's language prefix and remembers what it read", async () => {
    const { context, fake, paths } = account(LIST);
    await readAccount(context, rules);
    expect(paths().filter((entry) => entry.endsWith(DETAILS_PATH))).toEqual([
      `/-/en${DETAILS_PATH}`,
      `/-/en${DETAILS_PATH}`,
    ]);
    expect(remembered(fake.stored(), "900-0000000-0000501")).toMatchObject({
      returnUntil: "2027-01-15",
      totalText: "€8.15",
    });
  });

  it("reads an order once and keeps what it found", async () => {
    const first = account(LIST);
    await readAccount(first.context, rules);
    const second = account(LIST);
    second.fake.restore(first.fake.stored());
    const result = await readAccount(second.context, rules);
    expect(second.detailsRead()).toEqual([]);
    expect(returnsOf(result).get("900-0000000-0000502")).toBe("2027-01-02");
    expect(totalsOf(result).get("900-0000000-0000501")).toEqual({ amount: 8.15, currency: "EUR" });
  });

  it("reads an order once more after its items moved, while its window is open", async () => {
    const first = account(LIST);
    await readAccount(first.context, rules);
    const second = account(LIST);
    second.fake.restore(withOrder(first.fake.stored(), FIXTURE_ORDER, { signature: "earlier" }));
    await readAccount(second.context, rules);
    expect(second.detailsRead()).toEqual([FIXTURE_ORDER]);
  });

  it("never reads an order again whose window has closed", async () => {
    const first = account(LIST);
    await readAccount(first.context, rules);
    const second = account(LIST);
    const closed = { signature: "earlier", returnUntil: "2026-12-01" };
    second.fake.restore(withOrder(first.fake.stored(), FIXTURE_ORDER, closed));
    const result = await readAccount(second.context, rules);
    expect(second.detailsRead()).toEqual([]);
    expect(returnsOf(result).get(FIXTURE_ORDER)).toBe("2026-12-01");
  });

  it("reads at most MAX_DETAILS_LOADS details pages a run, the rest on the next", async () => {
    const lines: TileSpec[] = Array.from({ length: MAX_DETAILS_LOADS + 2 }, (_, index) => ({
      orderId: `900-0000000-${String(600 + index).padStart(7, "0")}`,
      shipmentId: `MadeUpShip${String(600 + index)}`,
      title: `Made-up item ${String(index)}`,
      status: "Delivered 20 November",
      placed: "18 November 2026",
    }));
    const list = ordersPage(lines);
    const first = account(list);
    const result = await readAccount(first.context, rules);
    expect(first.detailsRead()).toHaveLength(MAX_DETAILS_LOADS);
    expect([...returnsOf(result).values()].filter((day) => day !== null)).toHaveLength(
      MAX_DETAILS_LOADS,
    );
    const second = account(list);
    second.fake.restore(first.fake.stored());
    await readAccount(second.context, rules);
    expect(second.detailsRead()).toHaveLength(2);
  });

  it("reports a details page of another shape and does not read it again unchanged", async () => {
    const first = account(LIST, () => "<html><body><p>Something else</p></body></html>");
    const result = await readAccount(first.context, rules);
    expect(first.fake.unknown).toContain("page:order_details_unknown");
    expect(returnsOf(result).get(FIXTURE_ORDER)).toBeNull();
    const second = account(LIST);
    second.fake.restore(first.fake.stored());
    await readAccount(second.context, rules);
    expect(second.detailsRead()).toEqual([]);
  });

  it("reports a return text it cannot read", async () => {
    const odd = DETAILS.replace(
      "Return or Withdraw: Eligible until 2 January 2027",
      "Return or Withdraw: Ask the seller",
    );
    const { context, fake } = account(LIST, (orderId) =>
      orderId === FIXTURE_ORDER ? odd : detailsOf(orderId),
    );
    const result = await readAccount(context, rules);
    expect(fake.unknown).toContain("return_text:Return or Withdraw: Ask the seller");
    expect(returnsOf(result).get(FIXTURE_ORDER)).toBe("2027-01-31");
  });

  it("keeps the run's results when a details page shows a captcha, then pauses", async () => {
    const { context, fake, detailsRead } = account(LIST, (orderId) =>
      orderId === FIXTURE_ORDER ? CAPTCHA_PAGE : detailsOf(orderId),
    );
    const result = await readAccount(context, rules);
    expect([...returnsOf(result).keys()]).toEqual([
      "900-0000000-0000501",
      FIXTURE_ORDER,
      "900-0000000-0000503",
    ]);
    expect(result.complete).toBe(true);
    // Stored as usual, then the connection pauses as after any captcha (owner, 2026-12-08).
    expect(result.blocked).toBe("captcha");
    expect(fake.unknown).toContain("page:order_details_captcha");
    expect(fake.warnings).toHaveLength(1);
    // The captcha came first (oldest placed): the other order is not asked for after it.
    expect(detailsRead()).toEqual([FIXTURE_ORDER]);
    expect(remembered(fake.stored(), FIXTURE_ORDER)).toBeUndefined();
  });

  it("reads an order whose details page failed again on the next run", async () => {
    const first = account(LIST, (orderId) =>
      orderId === FIXTURE_ORDER ? CAPTCHA_PAGE : detailsOf(orderId),
    );
    await readAccount(first.context, rules);
    const second = account(LIST);
    second.fake.restore(first.fake.stored());
    const result = await readAccount(second.context, rules);
    expect(second.detailsRead()).toEqual([FIXTURE_ORDER, "900-0000000-0000501"]);
    expect(returnsOf(result).get(FIXTURE_ORDER)).toBe("2027-01-02");
    expect(second.fake.unknown.filter((entry) => entry.includes("order_details"))).toEqual([]);
  });

  it("stops the details reads on any other error too, keeping what was read before it", async () => {
    const { context, fake, detailsRead } = account(LIST, (orderId) =>
      orderId === "900-0000000-0000501" ? html("", 500) : detailsOf(orderId),
    );
    const result = await readAccount(context, rules);
    expect(detailsRead()).toEqual([FIXTURE_ORDER, "900-0000000-0000501"]);
    expect(fake.unknown).toContain("page:order_details_failed");
    expect(returnsOf(result).get(FIXTURE_ORDER)).toBe("2027-01-02");
    expect(returnsOf(result).get("900-0000000-0000501")).toBeNull();
    expect(remembered(fake.stored(), FIXTURE_ORDER)).toBeDefined();
    expect(remembered(fake.stored(), "900-0000000-0000501")).toBeUndefined();
  });

  it("fails the run when a details page refuses the sign-in", async () => {
    const { context, detailsRead } = account(LIST, (orderId) =>
      orderId === FIXTURE_ORDER ? SIGN_IN_PAGE : detailsOf(orderId),
    );
    await expect(readAccount(context, rules)).rejects.toBeInstanceOf(SignInRejectedError);
    // No other order's page is asked for after the refusal.
    expect(new Set(detailsRead())).toEqual(new Set([FIXTURE_ORDER]));
  });

  it("stops after a bot-wall 403 on a details page without signing in again", async () => {
    const { context, fake, detailsRead, paths } = account(LIST, (orderId) =>
      orderId === FIXTURE_ORDER ? html("<html><body>Request blocked.</body></html>", 403) : "",
    );
    const result = await readAccount(context, rules);
    expect(detailsRead()).toEqual([FIXTURE_ORDER]);
    expect(fake.unknown).toContain("page:order_details_failed");
    expect(paths().filter((entry) => entry.endsWith("/cookies"))).toHaveLength(1);
    expect(result.snapshots).not.toHaveLength(0);
  });
});

describe("Amazon session store", () => {
  it("starts over from a session of another shape instead of filling in its missing fields (AU-3-8)", () => {
    const shipments = {
      SHIP1: { readAt: "2026-11-18T08:00:00.000Z", final: true, trackPath: null, track: null },
    };
    const current = serializeSession({ jar: restoreJar(null), shipments, orders: {} });
    expect(loadSession(current).shipments).toEqual(shipments);
    const older: Record<string, unknown> = { ...(current as Record<string, unknown>) };
    delete older["orders"];
    expect(loadSession(older).shipments).toEqual({});
  });
});
