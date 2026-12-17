import { describe, expect, it } from "vitest";
import { shopeeXpress } from "../../../src/carriers/shopee_xpress/index.js";
import { TransientError } from "../../../src/provider/errors.js";
import { registerBuiltin } from "../../manifests.js";
import { fakeContext, fakeNetwork, json, routeTable, type Answer } from "../harness.js";

/** Routes by `METHOD host/path`; anything unscripted answers 404 with {}. */
const network = (table: Record<string, Answer[]>) =>
  fakeNetwork([routeTable(table)], () => json({}, 404));

const plugin = registerBuiltin(shopeeXpress);

// Made-up codes and values only.
const CODE = "SPXTEST00000001";
const OTHER = "SPXTEST00000002";
const ROUTE = "GET spx.com.my/shipment/order/open/order/get_order_info";
const config = { market: "MY" };

const record = (milestone_code: number, actual_time: number, text: string, display_flag = 1) => ({
  milestone_code,
  actual_time,
  buyer_description: text,
  display_flag,
});

const found = (records: unknown[], extra: object = {}): Answer =>
  json(
    {
      retcode: 0,
      message: "success",
      data: {
        order_info: { spx_tn: CODE },
        sls_tracking_info: { receiver_name: "T*** P***", records },
        ...extra,
      },
    },
    200,
  );

describe("Shopee Xpress tracking", () => {
  it("reads the milestone, the estimate window and the visible history", async () => {
    const { fetchImpl, calls } = network({
      [ROUTE]: [
        found(
          [
            record(6, 1_795_000_000, "Out for delivery"),
            record(5, 1_794_990_000, "internal", 0),
            record(5, 1_794_900_000, "Arrived at hub"),
            record(1, 1_794_800_000, "Order created"),
          ],
          { edd_info: { edd_min: 1_795_010_000, edd_max: 1_795_020_000 } },
        ),
      ],
    });
    const { base } = fakeContext(shopeeXpress, fetchImpl);
    const result = await plugin.track(base, config, null, [CODE]);
    expect(result.complete).toBe(true);
    expect(result.snapshots[0]).toMatchObject({
      carrier: "shopee_xpress",
      trackingNumber: CODE,
      status: "out_for_delivery",
      rawStatus: "Out for delivery",
      expectedFrom: new Date(1_795_010_000_000).toISOString(),
      expectedTo: new Date(1_795_020_000_000).toISOString(),
      url: `https://spx.com.my/track?${CODE}`,
    });
    expect(result.snapshots[0]?.history.map((e) => e.status)).toEqual([
      "out_for_delivery",
      "in_transit",
      "registered",
    ]);
    expect(calls[0]?.url.searchParams.get("language_code")).toBe("ms");
  });

  it("drops the window once delivered", async () => {
    const { fetchImpl } = network({
      [ROUTE]: [
        found([record(8, 1_795_000_000, "Delivered")], {
          edd_info: { edd_min: 1_795_010_000, edd_max: 1_795_020_000 },
        }),
      ],
    });
    const { base } = fakeContext(shopeeXpress, fetchImpl);
    const [parcel] = (await plugin.track(base, config, null, [CODE])).snapshots;
    expect(parcel).toMatchObject({ delivered: true, expectedFrom: null, expectedTo: null });
  });

  it("leaves a code answered with the error envelope out of the asked codes (OP-080)", async () => {
    const { fetchImpl, calls } = network({
      [ROUTE]: [
        json({ retcode: 2, message: "record not unique" }, 200),
        found([record(5, 1_794_900_000, "Arrived at hub")]),
      ],
    });
    const { base } = fakeContext(shopeeXpress, fetchImpl);
    const result = await plugin.track(base, config, null, [OTHER, CODE, "../x"]);
    // The envelope means "no answer", not "does not exist": OTHER must keep its lookup state.
    expect(result.asked).toEqual([CODE, "../x"]);
    expect(result.complete).toBe(false);
    expect(result.snapshots.map((parcel) => parcel.trackingNumber)).toEqual([CODE]);
    expect(calls).toHaveLength(2);
  });

  it("names every code as asked when each one was answered", async () => {
    const { fetchImpl } = network({
      [ROUTE]: [found([record(1, 1_794_800_000, "Order created")])],
    });
    const { base } = fakeContext(shopeeXpress, fetchImpl);
    const result = await plugin.track(base, config, null, [CODE]);
    expect(result).toMatchObject({ complete: true, asked: [CODE] });
  });

  it("reports an unknown milestone code", async () => {
    const { fetchImpl } = network({ [ROUTE]: [found([record(42, 1_795_000_000, "New")])] });
    const { base, unknownKeys: unknown } = fakeContext(shopeeXpress, fetchImpl);
    const [parcel] = (await plugin.track(base, config, null, [CODE])).snapshots;
    expect(parcel?.status).toBeNull();
    expect(unknown).toEqual(["42"]);
  });

  it("skips a code whose own answer fails and asks the others (AU-3-1)", async () => {
    const { fetchImpl, calls } = network({
      [ROUTE]: [json({}, 502), found([record(5, 1_794_900_000, "Arrived at hub")])],
    });
    const { base } = fakeContext(shopeeXpress, fetchImpl);
    const result = await plugin.track(base, config, null, [OTHER, CODE, "../x"]);
    expect(result.asked).toEqual([CODE, "../x"]);
    expect(result.complete).toBe(false);
    expect(result.snapshots.map((parcel) => parcel.trackingNumber)).toEqual([CODE]);
    expect(calls).toHaveLength(2);
  });

  it("stops on HTTP errors and answers without a result code", async () => {
    const one = fakeContext(shopeeXpress, network({ [ROUTE]: [json({}, 502)] }).fetchImpl);
    await expect(plugin.track(one.base, config, null, [CODE])).rejects.toBeInstanceOf(
      TransientError,
    );
    const two = fakeContext(shopeeXpress, network({ [ROUTE]: [json({}, 200)] }).fetchImpl);
    await expect(plugin.track(two.base, config, null, [CODE])).rejects.toThrow(/result code/);
  });
});
