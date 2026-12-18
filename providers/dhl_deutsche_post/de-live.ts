import { type LiveReading, type LiveTarget, type ProviderContext } from "../../provider/api.js";
import { fetchEnvelope } from "./de-inbox.js";
import { DeSession } from "./de-session.js";
import { asString, type Json } from "./util.js";

type Deps = Pick<
  ProviderContext<unknown, unknown>,
  "http" | "clock" | "session" | "reportUnknown" | "logger"
>;

/**
 * What DHL says about the courier map, without positions: its state, whether this session may
 * see it, and which fields came. Logged so a missing map can be told apart from a refused one.
 */
export function describeLive(element: Json): Record<string, unknown> | null {
  const live = liveTracking(element);
  if (live === null) return null;
  return {
    state: asString(live["state"]),
    authorized: live["authorized"] === true,
    fields: Object.keys(live).sort(),
  };
}

/**
 * dhl.de's live tracking block (`sendungsdetails.liveTracking`), as its tracking page reads it:
 * `state` ok|reduced shows the map, finished hides it; the van (`tourCoords`), the destination
 * and the stop count (`countdown`) come only when `authorized`, which a signed-in account is for
 * its own parcels (the public page asks for the recipient's postcode instead).
 */
const ON_MAP = new Set(["ok", "reduced"]);
const KNOWN = new Set([...ON_MAP, "finished", "n/a", "notavailable", "invalid"]);

function liveTracking(element: Json): Json | null {
  const details = element["sendungsdetails"];
  if (typeof details !== "object" || details === null || Array.isArray(details)) return null;
  const live = (details as Json)["liveTracking"];
  return typeof live === "object" && live !== null && !Array.isArray(live) ? (live as Json) : null;
}

function coordinates(value: unknown): { latitude: number; longitude: number } | null {
  if (typeof value !== "object" || value === null) return null;
  const { lat, lng } = value as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { latitude: lat, longitude: lng };
}

/** The live target of an account entry whose courier map DHL offers right now, else null. */
export function liveTargetOf(element: Json): LiveTarget | null {
  const live = liveTracking(element);
  const pieceCode = asString(element["id"]);
  const state = live === null ? null : asString(live["state"]);
  if (live === null || pieceCode === null || state === null || !ON_MAP.has(state)) return null;
  return { ref: { pieceCode }, mapShown: live["authorized"] === true };
}

/**
 * Far away, DHL sends no count, only a bucket: CD30 is "Noch etwas mehr als 30 Zustellstopps"
 * on dhl.de. The message is English, as every provider text is.
 */
const BUCKETS = /^CD(10|20|30|40|50)$/;
const NEAR = new Set(["CD01", "CD02"]);

function stopsOf(
  deps: Pick<Deps, "reportUnknown">,
  live: Json,
): { stopsAway: number | null; stopsMore: boolean; message: string | null } {
  const countdown = live["countdown"];
  if (typeof countdown === "number" && Number.isInteger(countdown) && countdown >= 0) {
    return { stopsAway: countdown, stopsMore: false, message: null };
  }
  const key = asString(live["countdownTextKey"]);
  const bucket = key === null ? null : BUCKETS.exec(key);
  if (bucket?.[1] !== undefined) {
    return {
      stopsAway: Number(bucket[1]),
      stopsMore: true,
      message: `More than ${bucket[1]} stops away`,
    };
  }
  if (key !== null && !NEAR.has(key)) deps.reportUnknown("live_countdown", key);
  return { stopsAway: null, stopsMore: false, message: null };
}

function delivered(element: Json): boolean {
  const details = element["sendungsdetails"];
  return (
    typeof details === "object" && details !== null && (details as Json)["istZugestellt"] === true
  );
}

/** A reading that ends the courier session. */
function ended(state: "delivered" | "ended"): LiveReading {
  return {
    state,
    stopsAway: null,
    latitude: null,
    longitude: null,
    accuracy: null,
    positionAt: null,
    message: null,
  };
}

/** One reading of the courier map from an account entry. */
export function readingOf(deps: Pick<Deps, "reportUnknown">, element: Json): LiveReading | null {
  const live = liveTracking(element);
  // At delivery dhl.de drops `liveTracking` altogether (seen 2026-12-18) instead of "finished".
  if (live === null) return delivered(element) ? ended("delivered") : null;
  const state = asString(live["state"]) ?? "";
  if (!KNOWN.has(state)) deps.reportUnknown("live_state", state);
  if (state === "finished") return ended(delivered(element) ? "delivered" : "ended");
  if (!ON_MAP.has(state) || live["authorized"] !== true) return null;
  const { stopsAway, stopsMore, message } = stopsOf(deps, live);
  const van = coordinates(live["tourCoords"]);
  return {
    state: stopsAway === 0 || live["countdownTextKey"] === "CD01" ? "next_stop" : "en_route",
    stopsAway,
    stopsMore,
    latitude: van?.latitude ?? null,
    longitude: van?.longitude ?? null,
    accuracy: null,
    // DHL sends no time with the position; the reading's own time stands for it.
    positionAt: null,
    message,
  };
}

/** dhl.de's own page asks again at most once a minute (`liveTrackingRefreshTime`). */
const LIVE_REFRESH_MS = 60_000;
/** The last reading per parcel, answered again until it is a minute old. */
const lastReadings = new Map<string, { at: number; reading: LiveReading | null }>();

/**
 * Reads the courier map of one parcel through the German account, as dhl.de's "Status
 * aktualisieren" does (`cid=livetracking`), at most once a minute per parcel. Null without a
 * German account sign-in.
 */
export async function readDeLive(
  deps: Deps,
  refreshToken: string,
  target: LiveTarget,
): Promise<LiveReading | null> {
  const ref = target.ref as { pieceCode?: unknown } | null;
  const pieceCode = typeof ref?.pieceCode === "string" ? ref.pieceCode : null;
  if (pieceCode === null) return null;
  const now = deps.clock.now().getTime();
  const last = lastReadings.get(pieceCode);
  if (last !== undefined && now - last.at < LIVE_REFRESH_MS) return last.reading;
  const session = new DeSession(deps, refreshToken);
  const element = (await fetchEnvelope(deps, session, pieceCode, "livetracking")).find(
    (entry) => asString(entry["id"]) === pieceCode,
  );
  const reading = element === undefined ? null : readingOf(deps, element);
  if (element !== undefined) {
    deps.logger.info(describeLive(element) ?? { state: null }, "DHL's courier map was read.");
  }
  lastReadings.set(pieceCode, { at: now, reading });
  return reading;
}
