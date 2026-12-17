import { describe, expect, it } from "vitest";
import { parcelScraper } from "../../../src/carriers/parcel_scraper/index.js";
import { TransientError } from "../../../src/provider/errors.js";
import { json, on, World, type Call } from "../harness.js";

// Made-up codes, token and server address; the answers follow the scraper's OpenAPI shape.
const CONFIG = { url: "https://scraper.example.com" };
const SECRET = { token: "test-token" };
const CODE = "XX123456789YY";
const ROUTE = "POST scraper.example.com/v1/track";

const answer = (stage: string, events: unknown[]) =>
  json({
    carrier: "example_post",
    source: "example_post",
    attempts: [],
    result: {
      status: stage,
      current_stage: stage,
      last_status_text: "Arrived at the sorting centre",
      expected_delivery: "2026-11-20T00:00:00+01:00",
      events,
    },
  });

describe("Universal Parcel Scraper", () => {
  it("sends the code with the token and maps the stages and scans", async () => {
    const calls: Call[] = [];
    const world = new World(parcelScraper, [
      (call) => {
        calls.push(call);
        return undefined;
      },
      on(
        ROUTE,
        answer("in_transit", [
          {
            time: "2026-11-17T08:00:00+01:00",
            instant: "2026-11-17T07:00:00Z",
            description: "Shipment data received",
            stage: "registered",
            stage_source: "carrier",
          },
          {
            time: "2026-11-18T09:30:00+01:00",
            instant: "2026-11-18T08:30:00Z",
            description: "Arrived at the sorting centre",
            location: "Exampletown",
            stage: "in_transit",
            stage_source: "carrier",
          },
        ]),
      ),
    ]);
    const result = await world.track([CODE], CONFIG, SECRET);
    expect(calls[0]?.headers.get("authorization")).toBe("Bearer test-token");
    expect(JSON.parse(calls[0]?.body ?? "{}")).toMatchObject({ number: CODE });
    expect(result.asked).toEqual([CODE]);
    const parcel = result.snapshots[0];
    expect(parcel).toMatchObject({
      trackingNumber: CODE,
      status: "in_transit",
      rawStatus: "Arrived at the sorting centre",
    });
    expect(parcel?.history.map((e) => [e.at, e.status, e.location])).toEqual([
      ["2026-11-18T08:30:00.000Z", "in_transit", "Exampletown"],
      ["2026-11-17T07:00:00.000Z", "registered", null],
    ]);
  });

  it("files nothing, and does not fail, for a code no source knows, answers or can take", async () => {
    const world = new World(parcelScraper, [
      on(
        ROUTE,
        json({ error: "not_found" }, 404),
        json({ error: "No enabled source returned tracking history", attempts: [] }, 502),
        json({ error: "postcode", field: "postcode" }, 400),
      ),
    ]);
    const result = await world.track([CODE, "ZZ987654321QQ", "YY111111111ZZ"], CONFIG, SECRET);
    expect(result.snapshots).toEqual([]);
    expect(result.asked).toHaveLength(3);
  });

  it("leaves a busy scraper alone until it asks to be asked again", async () => {
    const world = new World(parcelScraper, [on(ROUTE, json({ error: "busy" }, 429))]);
    await expect(world.track([CODE, "ZZ987654321QQ"], CONFIG, SECRET)).rejects.toThrow(/slow down/);
  });

  it("reads a delivery as delivered at its newest scan", async () => {
    const world = new World(parcelScraper, [
      on(
        ROUTE,
        answer("delivered", [
          {
            instant: "2026-11-19T12:00:00Z",
            description: "Delivered",
            stage: "delivered",
            stage_source: "carrier",
          },
        ]),
      ),
    ]);
    const [parcel] = (await world.track([CODE], CONFIG, SECRET)).snapshots;
    expect(parcel).toMatchObject({ status: "delivered", deliveredAt: "2026-11-19T12:00:00.000Z" });
  });

  it("retries later on a refused token, sending no other code", async () => {
    const world = new World(parcelScraper, [on(ROUTE, json({ error: "unauthorized" }, 401))]);
    await expect(
      world.track([CODE, "ZZ987654321QQ", "YY111111111ZZ"], CONFIG, SECRET),
    ).rejects.toBeInstanceOf(TransientError);
    expect(world.calls).toHaveLength(1);
  });

  it("skips a code the scraper fails on and asks it again on the next run (AU-3-1)", async () => {
    const OTHER = "ZZ987654321QQ";
    const world = new World(parcelScraper, [
      on(ROUTE, json({ error: "boom" }, 500), json({ error: "not_found" }, 404), json({}, 404)),
    ]);
    expect((await world.track([CODE, OTHER], CONFIG, SECRET)).asked).toEqual([OTHER]);
    expect((await world.track([CODE, OTHER], CONFIG, SECRET)).asked).toEqual([CODE]);
  });
});
