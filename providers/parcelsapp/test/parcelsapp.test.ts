import { describe, expect, it } from "vitest";
import { parcelsApp } from "../../../src/carriers/parcelsapp/index.js";
import { TransientError } from "../../../src/provider/errors.js";
import { json, on, World, type Call } from "../harness.js";

// Made-up codes and key; the answers follow the Parcels API v5 OpenAPI shape.
const CONFIG = { country: "DE" };
const SECRET = { apiKey: "test-key" };
const CODE = "XX123456789YY";
const CREATE = "POST parcelsapp.com/api/v5/trackings";
const READ = "GET parcelsapp.com/api/v5/trackings/req-1";

const shipment = (status: string) => ({
  trackingId: CODE,
  status,
  states: [
    {
      date: "2026-11-18T09:30:00",
      utcOffset: "+01:00",
      status: "Arrived at the sorting centre",
      location: "Exampletown",
    },
    { date: "2026-11-17T08:00:00", status: "Shipment information received" },
  ],
});

describe("Parcels API", () => {
  it("files a cached answer at once, with the key and the destination country", async () => {
    const calls: Call[] = [];
    const world = new World(parcelsApp, [
      (call) => {
        calls.push(call);
        return undefined;
      },
      on(
        CREATE,
        json({
          request_id: "req-1",
          status: "completed",
          done: true,
          results: [
            {
              tracking_number: CODE,
              state: "completed",
              from_cache: true,
              shipment: shipment("transit"),
            },
          ],
        }),
      ),
    ]);
    const result = await world.track([CODE], CONFIG, SECRET);
    expect(calls[0]?.headers.get("authorization")).toBe("Bearer test-key");
    expect(JSON.parse(calls[0]?.body ?? "{}")).toMatchObject({
      shipments: [{ tracking_number: CODE, destination_country: "DE" }],
    });
    expect(result.snapshots[0]).toMatchObject({ trackingNumber: CODE, status: "in_transit" });
    expect(result.snapshots[0]?.history.map((e) => [e.at, e.location])).toEqual([
      ["2026-11-18T08:30:00.000Z", "Exampletown"],
      ["2026-11-17T08:00:00.000Z", null],
    ]);
  });

  it("reads a request still processing at the next run", async () => {
    const world = new World(parcelsApp, [
      on(
        CREATE,
        json({
          request_id: "req-1",
          status: "processing",
          done: false,
          results: [{ tracking_number: CODE, state: "processing", from_cache: false }],
        }),
      ),
      on(
        READ,
        json({
          request_id: "req-1",
          status: "completed",
          done: true,
          results: [
            {
              tracking_number: CODE,
              state: "completed",
              from_cache: false,
              shipment: shipment("delivered"),
            },
          ],
        }),
      ),
    ]);
    const first = await world.track([CODE], CONFIG, SECRET);
    expect(first.snapshots).toEqual([]);
    // Read again in minutes, not on the usual schedule.
    expect(first.askAgainInMs).toBe(2 * 60 * 1000);
    const later = await world.track([CODE], CONFIG, SECRET);
    expect(later.snapshots[0]).toMatchObject({ status: "delivered" });
  });

  it("counts a state that only asks for the postcode as an empty answer, not a scan", async () => {
    // As Parcels answered live (2026-12-13) for a GLS number without a postcode; code made up.
    const world = new World(parcelsApp, [
      on(
        CREATE,
        json({
          request_id: "req-1",
          status: "completed",
          done: true,
          results: [
            {
              tracking_number: CODE,
              state: "completed",
              shipment: {
                status: "transit",
                states: [
                  {
                    date: "2026-12-13T11:39:38Z",
                    require_fields: [{ label: "Postal Code", name: "zipcode", type: "text" }],
                    carrier: 0,
                    status: "Enter the recipient's postal code to track with GLS",
                  },
                ],
              },
            },
          ],
        }),
      ),
    ]);
    const result = await world.track([CODE], CONFIG, SECRET);
    expect(result.snapshots).toHaveLength(1);
    expect(result.snapshots[0]).toMatchObject({ trackingNumber: CODE, empty: true, history: [] });
  });

  it("waits when the key is refused or the quota is used up", async () => {
    const world = new World(parcelsApp, [
      on(CREATE, json({ error: { code: "SUBSCRIPTION_LIMIT_REACHED" } }, 402)),
    ]);
    await expect(world.track([CODE], CONFIG, SECRET)).rejects.toBeInstanceOf(TransientError);
  });
});
