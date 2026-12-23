import { describe, expect, it } from "vitest";
import { postnl } from "../../../src/carriers/postnl/index.js";
import {
  SignInRejectedError,
  TransientError,
  UnexpectedResponseError,
} from "../../../src/provider/errors.js";
import { json, onPrefix, World } from "../harness.js";
import { pasted } from "../pasted.js";

// Made-up codes and values only.
const CODE = "3STEST000000001";
const DONE = "3STEST000000002";
const TOKEN = "POST login.postnl.nl/101112a0-4a0f-4bbb-8176-2f1b2d370d7c/login/token";
const GRAPHQL = "POST jouw.postnl.nl/account/api/graphql";
const TNT = "GET jouw.postnl.nl/track-and-trace/api/trackAndTrace/";
const secret = { refreshToken: "rt-0" };
const tokens = (n: number) =>
  json({ access_token: `at-${n}`, refresh_token: `rt-${n}`, expires_in: 600 });

const shipment = (barcode: string, extra: Record<string, unknown> = {}) => ({
  key: `key-${barcode}`,
  barcode,
  title: "Testwinkel",
  delivered: false,
  receiverTitle: "T. Persoon",
  detailsUrl: `https://jouw.postnl.nl/track-and-trace/${barcode}`,
  ...extra,
});

const list = (receiver: unknown[], sender: unknown[] = []) =>
  json({ data: { trackedShipments: { receiverShipments: receiver, senderShipments: sender } } });

const observation = (code: string, at: string) => ({
  observationCode: code,
  observationDate: at,
  description: `Stap ${code}`,
});

const tnt = (barcode: string, codes: [string, string][]) =>
  json({
    colli: {
      [barcode]: {
        statusPhase: { message: "Je pakket wordt vandaag bezorgd" },
        routeInformation: {
          plannedDeliveryTimeWindow: {
            startDateTime: "2026-11-18T13:00:00+01:00",
            endDateTime: "2026-11-18T15:00:00+01:00",
          },
          expectedDeliveryTime: "2026-11-18T13:40:00+01:00",
        },
        details: { dimensions: { weight: 1500 } },
        analyticsInfo: { allObservations: codes.map(([code, at]) => observation(code, at)) },
      },
    },
  });

describe("PostNL sign-in", () => {
  it("builds a PKCE login address and trades the pasted code for a refresh token", async () => {
    const world = new World(postnl, [onPrefix(TOKEN, tokens(1))]);
    const { url, state } = await pasted(world.provider).start({}, world.clock);
    const login = new URL(url);
    expect(login.searchParams.get("code_challenge_method")).toBe("S256");
    const sent = login.searchParams.get("state") ?? "";
    const secretOut = await pasted(world.provider).finish(
      world.base().http,
      world.clock,
      state,
      `https://www.postnl.nl/?code=c-1&state=${sent}`,
    );
    expect(secretOut).toEqual({ refreshToken: "rt-1" });
    expect(world.calls[0]?.body).toContain("code_verifier=");
    await expect(
      pasted(world.provider).finish(
        world.base().http,
        world.clock,
        state,
        "https://www.postnl.nl/?code=c-1&state=other",
      ),
    ).rejects.toBeInstanceOf(SignInRejectedError);
  });
});

describe("PostNL account", () => {
  it("lists the shipments and reads each live one's track & trace", async () => {
    const world = new World(postnl, [
      onPrefix(TOKEN, tokens(1)),
      onPrefix(
        GRAPHQL,
        list([
          shipment(CODE),
          shipment(DONE, {
            delivered: true,
            deliveredTimeStamp: "2026-11-17T10:00:00Z",
            detailsUrl: "https://tracking.example.invalid/elsewhere",
          }),
        ]),
      ),
      onPrefix(
        TNT,
        tnt(CODE, [
          ["A03", "2026-11-16T09:00:00Z"],
          ["J01", "2026-11-17T09:00:00Z"],
          ["A19", "2026-11-18T07:00:00Z"],
          ["J05", "2026-11-18T08:00:00Z"],
        ]),
      ),
    ]);
    const result = await world.fetchAccount({}, secret);
    const [live, done] = result.snapshots;
    expect(live).toMatchObject({
      carrier: "postnl",
      trackingNumber: CODE,
      status: "out_for_delivery",
      expectedFrom: "2026-11-18T12:40:00.000Z",
      expectedTo: "2026-11-18T14:00:00.000Z",
      weightKg: 1.5,
      sender: "Testwinkel",
      receiver: "T. Persoon",
      url: `https://jouw.postnl.nl/track-and-trace/${CODE}`,
    });
    // The ETA notice inherits the stage before it.
    expect(live?.history.map((e) => e.status)).toEqual([
      "out_for_delivery",
      "in_transit",
      "in_transit",
      "registered",
    ]);
    expect(done).toMatchObject({
      status: "delivered",
      delivered: true,
      deliveredAt: "2026-11-17T10:00:00.000Z",
      // A link the answer points elsewhere is not shown as PostNL's tracking page (OP-107).
      url: null,
    });
    expect(world.requests().filter((p) => p.startsWith("GET"))).toHaveLength(1);
    expect(world.stored).toMatchObject({ refreshToken: "rt-1", accessToken: "at-1" });
  });

  it("reports an unknown observation code", async () => {
    const world = new World(postnl, [
      onPrefix(TOKEN, tokens(1)),
      onPrefix(GRAPHQL, list([shipment(CODE)])),
      onPrefix(
        TNT,
        tnt(CODE, [
          ["J01", "2026-11-17T09:00:00Z"],
          ["Q99", "2026-11-18T08:00:00Z"],
        ]),
      ),
    ]);
    const [parcel] = (await world.fetchAccount({}, secret)).snapshots;
    expect(parcel?.status).toBe("in_transit");
    expect(world.unknown).toEqual(["observation_code:Q99"]);
  });

  it("treats a refused refresh token as a sign-in problem", async () => {
    const world = new World(postnl, [onPrefix(TOKEN, json({ error: "invalid_grant" }, 400))]);
    await expect(world.fetchAccount({}, secret)).rejects.toBeInstanceOf(SignInRejectedError);
  });

  it("stops on an answer without its shipment lists instead of reading an empty account (OP-083)", async () => {
    const world = new World(postnl, [
      onPrefix(TOKEN, tokens(1)),
      onPrefix(GRAPHQL, json({ data: { trackedShipments: { error: "renamed" } } })),
    ]);
    await expect(world.fetchAccount({}, secret)).rejects.toBeInstanceOf(UnexpectedResponseError);
  });

  it("never refreshes again after a network error", async () => {
    const world = new World(postnl, [
      onPrefix(TOKEN, tokens(1)),
      onPrefix(GRAPHQL, new TypeError("offline")),
    ]);
    await expect(world.fetchAccount({}, secret)).rejects.toBeInstanceOf(TransientError);
    expect(world.requests().filter((p) => p === TOKEN)).toHaveLength(1);
  });
});

describe("PostNL tracking without an account", () => {
  const config = { country: "BE", postalCode: "1000" } as const;
  const found = (extra: Record<string, unknown> = {}) =>
    json({
      colli: {
        [CODE]: {
          isDelivered: false,
          isAtRetailLocation: false,
          deliveryAddressType: "Recipient",
          sender: { names: { companyName: "Testwinkel", personName: "" } },
          recipient: { names: { companyName: null, personName: "T. Persoon" } },
          eta: { start: "2026-11-18T12:30:00+01:00", end: "2026-11-18T16:30:00+01:00" },
          routeInformation: null,
          statusPhase: { message: "Pakket is ontvangen door PostNL" },
          details: { dimensions: { weight: 460 } },
          analyticsInfo: {
            allObservations: [
              observation("A01", "2026-11-17T15:17:10+01:00"),
              observation("B01", "2026-11-17T23:46:02+01:00"),
              observation("A95", "2026-11-17T23:47:20+01:00"),
            ],
          },
          ...extra,
        },
      },
    });

  it("asks with the delivery country and postcode, and never signs in", async () => {
    const world = new World(postnl, [onPrefix(TNT, found())]);
    const { snapshots } = await world.track([CODE], config, null);
    expect(world.requests()).toEqual([`${TNT}${CODE}-BE-1000`]);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]).toMatchObject({
      carrier: "postnl",
      trackingNumber: CODE,
      direction: "receiving",
      status: "in_transit",
      delivered: false,
      expectedFrom: "2026-11-18T11:30:00.000Z",
      expectedTo: "2026-11-18T15:30:00.000Z",
      sender: "Testwinkel",
      receiver: "T. Persoon",
      weightKg: 0.46,
      url: `https://postnl.nl/tracktrace/?B=${CODE}&P=1000&D=BE&T=C`,
    });
  });

  it("falls back to Home's country and postcode, written without spaces", async () => {
    const world = new World(postnl, [onPrefix(TNT, found())]);
    const home = { postcode: "1234 ab", country: "NL" };
    await world.provider.track({ ...world.base(), home }, {}, null, [CODE]);
    expect(world.requests()).toEqual([`${TNT}${CODE}-NL-1234AB`]);
  });

  it("asks nothing without a delivery country PostNL serves", async () => {
    const world = new World(postnl, [onPrefix(TNT, found())]);
    const home = { postcode: "55120", country: "DE" };
    await expect(world.provider.track({ ...world.base(), home }, {}, null, [CODE])).rejects.toThrow(
      /delivery country/,
    );
    expect(world.requests()).toEqual([]);
  });

  it("dates a delivery by its observation", async () => {
    const world = new World(postnl, [
      onPrefix(
        TNT,
        found({
          isDelivered: true,
          analyticsInfo: { allObservations: [observation("I01", "2026-11-18T14:00:00+01:00")] },
        }),
      ),
    ]);
    const [parcel] = (await world.track([CODE], config, null)).snapshots;
    expect(parcel).toMatchObject({
      status: "delivered",
      delivered: true,
      deliveredAt: "2026-11-18T13:00:00.000Z",
      expectedFrom: null,
    });
  });

  it("asks only about 3S barcodes", async () => {
    const world = new World(postnl, [onPrefix(TNT, json({ colli: {} }))]);
    await world.track(["3STEST0000001", "3STEST00000001", "RR000000005NL"], config, null);
    expect(world.requests()).toEqual([`${TNT}3STEST0000001-BE-1000`]);
  });

  it("finds nothing when PostNL does not know the number at that address", async () => {
    const world = new World(postnl, [onPrefix(TNT, json({ colli: {} }))]);
    expect((await world.track([CODE], config, null)).snapshots).toEqual([]);
  });

  it("stops on an answer it cannot read instead of reading it as not found", async () => {
    const world = new World(postnl, [onPrefix(TNT, json({ error: "renamed" }))]);
    await expect(world.track([CODE], config, null)).rejects.toBeInstanceOf(UnexpectedResponseError);
    world.routes = [onPrefix(TNT, json({ colli: { [DONE]: {} } }))];
    await expect(world.track([CODE], config, null)).rejects.toBeInstanceOf(UnexpectedResponseError);
  });
});
