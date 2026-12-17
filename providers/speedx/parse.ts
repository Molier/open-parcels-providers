import {
  ruleStatus,
  isTimeZone,
  isoTime,
  snapshot,
  text,
  type ParcelSnapshot,
  type ParcelStatus,
  type SnapshotEvent,
  rulesTrackingUrl,
} from "../../provider/api.js";

export const CARRIER_ID = "speedx";

import type { Json } from "../../provider/api.js";

export type { Json };

/**
 * The category first, then the numeric event code. The shared table maps codes seen that say
 * nothing about where the parcel is (an intercept, an internal hold) to `unknown`.
 */
function eventKey(event: Json): string | null {
  return text(event["category"]) ?? text(event["eventCode"]);
}

function mapEvent(event: Json): ParcelStatus | null {
  const key = eventKey(event);
  if (key === null) {
    return null;
  }
  const description = (text(event["eventDescription"]) ?? "").toLowerCase();
  if (key === "LAST_MILE_ENROUTE" && description.includes("out for delivery")) {
    return "out_for_delivery";
  }
  return ruleStatus(CARRIER_ID, key);
}

/**
 * `localTs` usually carries its offset; a bare wall time (with `T` or a space) is placed in the
 * event's `timeZone`, never in the server's zone (AU-3-9). Without a known zone it gives no time.
 */
function eventTime(event: Json): string | null {
  const zone = text(event["timeZone"]);
  return isoTime(event["localTs"], {
    naive: zone !== null && isTimeZone(zone) ? { zone } : "reject",
  });
}

/** Turns the event list (newest first) into a snapshot; `report` receives unmapped codes. */
export function eventsSnapshot(
  events: readonly Json[],
  barcode: string,
  report: (code: string) => void,
): ParcelSnapshot {
  const seen = new Set<string>();
  const history: SnapshotEvent[] = [];
  for (const event of events) {
    const identity = JSON.stringify([
      event["eventCode"],
      event["localTs"],
      event["category"],
      event["eventDescription"],
    ]);
    const at = eventTime(event);
    const rawStatus = text(event["eventCode"]) ?? eventKey(event);
    if (seen.has(identity) || at === null || rawStatus === null) {
      continue;
    }
    seen.add(identity);
    history.push({ at, status: mapEvent(event), rawStatus, location: null });
  }
  history.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const newest = events[0] ?? {};
  const key = eventKey(newest);
  const status = mapEvent(newest);
  if (key !== null && status === null) {
    report(key);
  }
  return snapshot({
    carrier: CARRIER_ID,
    trackingNumber: barcode,
    status,
    rawStatus: text(newest["eventCode"]) ?? key,
    deliveredAt: status === "delivered" ? eventTime(newest) : null,
    url: rulesTrackingUrl(CARRIER_ID, barcode),
    history,
    raw: { eventCode: newest["eventCode"], category: newest["category"] },
  });
}
