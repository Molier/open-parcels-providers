import { describe, expect, it } from "vitest";
import { liveTargetOf, readingOf } from "../../../src/carriers/dhl_deutsche_post/de-live.js";

// Made-up values only: no real tracking numbers or places.
const CODE = "00340000000000000001";

function entry(liveTracking: object | undefined, delivered = false) {
  return {
    id: CODE,
    sendungsdetails: { istZugestellt: delivered, ...(liveTracking ? { liveTracking } : {}) },
  };
}

function recorder() {
  const unknown: [string, string][] = [];
  return {
    unknown,
    reportUnknown: (kind: string, value: string) => {
      unknown.push([kind, value]);
    },
  };
}

describe("DHL courier map (dhl.de liveTracking)", () => {
  it("offers the map while DHL shows it, and not otherwise", () => {
    expect(liveTargetOf(entry({ state: "ok", authorized: true }))).toEqual({
      ref: { pieceCode: CODE },
      mapShown: true,
    });
    expect(liveTargetOf(entry({ state: "reduced", authorized: false }))?.mapShown).toBe(false);
    expect(liveTargetOf(entry({ state: "finished" }))).toBeNull();
    expect(liveTargetOf(entry(undefined))).toBeNull();
  });

  it("reads the van's position and the stops before this one", () => {
    const deps = recorder();
    const reading = readingOf(
      deps,
      entry({
        state: "ok",
        authorized: true,
        countdown: 3,
        countdownTextKey: "CD10",
        tourCoords: { lat: 50.5, lng: 10.5 },
        destinationCoords: { lat: 50.6, lng: 10.6 },
      }),
    );
    expect(reading).toEqual({
      state: "en_route",
      stopsAway: 3,
      stopsMore: false,
      latitude: 50.5,
      longitude: 10.5,
      accuracy: null,
      positionAt: null,
      message: null,
    });
    expect(deps.unknown).toEqual([]);
  });

  it("reads a far-away bucket as 'more than N' (dhl.de 2026-12-18 sends no count then)", () => {
    const deps = recorder();
    const reading = readingOf(
      deps,
      entry({
        state: "ok",
        authorized: true,
        countdownTextKey: "CD30",
        distance: 1.0,
        tourCoords: { lat: 50.5, lng: 10.5 },
      }),
    );
    expect(reading).toMatchObject({
      state: "en_route",
      stopsAway: 30,
      stopsMore: true,
      message: "More than 30 stops away",
      latitude: 50.5,
    });
    expect(deps.unknown).toEqual([]);
    expect(
      readingOf(deps, entry({ state: "ok", authorized: true, countdownTextKey: "CD01" })),
    ).toMatchObject({ state: "next_stop" });
    readingOf(deps, entry({ state: "ok", authorized: true, countdownTextKey: "CD99" }));
    expect(deps.unknown).toEqual([["live_countdown", "CD99"]]);
  });

  it("says next stop at zero stops, and never takes the destination for the van", () => {
    const reading = readingOf(
      recorder(),
      entry({ state: "ok", authorized: true, countdown: 0, destinationCoords: { lat: 1, lng: 2 } }),
    );
    expect(reading).toMatchObject({ state: "next_stop", stopsAway: 0, latitude: null });
  });

  it("reads nothing without authorization (the public page's postcode case)", () => {
    expect(
      readingOf(recorder(), entry({ state: "ok", authorized: false, countdown: 2 })),
    ).toBeNull();
  });

  it("reads a delivery that removed the map as delivered (dhl.de 2026-12-18)", () => {
    expect(readingOf(recorder(), entry(undefined, true))?.state).toBe("delivered");
    expect(readingOf(recorder(), entry(undefined, false))).toBeNull();
  });

  it("ends with the map: delivered when DHL says so, else ended", () => {
    expect(readingOf(recorder(), entry({ state: "finished" }, true))?.state).toBe("delivered");
    expect(readingOf(recorder(), entry({ state: "finished" }, false))?.state).toBe("ended");
  });

  it("reports a state it does not know and reads nothing", () => {
    const deps = recorder();
    expect(readingOf(deps, entry({ state: "teleported", authorized: true }))).toBeNull();
    expect(deps.unknown).toEqual([["live_state", "teleported"]]);
  });

  it("drops coordinates that are no position", () => {
    const reading = readingOf(
      recorder(),
      entry({ state: "ok", authorized: true, countdown: 1, tourCoords: { lat: 200, lng: "x" } }),
    );
    expect(reading).toMatchObject({ latitude: null, longitude: null, stopsAway: 1 });
  });
});
