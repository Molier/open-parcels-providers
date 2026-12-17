import { z } from "zod";
import { type CookieJar, restoreJar, serializeJar } from "../../provider/api.js";
import type { TrackPage } from "./pages.js";

/**
 * What the provider keeps between runs, in the connection's encrypted session store: the storefront
 * cookies, per shipment what its tracking page said, so delivered shipments are never loaded
 * again and a capped run can rotate through the rest, and per order what its details page said.
 */

const trackSchema = z.object({
  trackingId: z.string().nullable(),
  carrierCode: z.string().nullable(),
  carrierHeader: z.string().nullable(),
  timeZone: z.string().nullable(),
  shortStatus: z.string().nullable(),
  milestone: z.string().nullable(),
  promiseMessage: z.string().nullable(),
  windowEndsInMs: z.number().nullable(),
  events: z.array(
    z.object({
      dateText: z.string(),
      timeText: z.string(),
      message: z.string(),
      location: z.string().nullable(),
    }),
  ),
});

const shipmentSchema = z.object({
  readAt: z.string(),
  final: z.boolean(),
  trackPath: z.string().nullable(),
  track: trackSchema.nullable(),
});
export type RememberedShipment = z.infer<typeof shipmentSchema>;

/** What an order's details page said, and where its items stood when it was read. */
const orderSchema = z.object({
  readAt: z.string(),
  /** The items' statuses at the read; another one means the page is worth a second read. */
  signature: z.string(),
  /** `YYYY-MM-DD`, the earliest item's last return day. */
  returnUntil: z.string().nullable(),
  totalText: z.string().nullable(),
});
export type RememberedOrder = z.infer<typeof orderSchema>;

const sessionSchema = z.object({
  version: z.literal(1),
  jar: z.unknown(),
  shipments: z.record(z.string(), shipmentSchema),
  orders: z.record(z.string(), orderSchema),
});

export interface AmazonSession {
  readonly jar: CookieJar;
  shipments: Record<string, RememberedShipment>;
  orders: Record<string, RememberedOrder>;
}

/** A session the provider did not write (or an older shape) starts over empty. */
export function loadSession(saved: unknown): AmazonSession {
  const parsed = sessionSchema.safeParse(saved);
  if (!parsed.success) {
    return { jar: restoreJar(null), shipments: {}, orders: {} };
  }
  return {
    jar: restoreJar(parsed.data.jar),
    shipments: parsed.data.shipments,
    orders: parsed.data.orders,
  };
}

export function serializeSession(session: AmazonSession): unknown {
  return {
    version: 1,
    jar: serializeJar(session.jar),
    shipments: session.shipments,
    orders: session.orders,
  };
}

/** The tracking page as remembered: the anti-forgery token is short-lived and never stored. */
export function rememberTrack(track: TrackPage | null): RememberedShipment["track"] {
  if (track === null) {
    return null;
  }
  return {
    trackingId: track.trackingId,
    carrierCode: track.carrierCode,
    carrierHeader: track.carrierHeader,
    timeZone: track.timeZone,
    shortStatus: track.shortStatus,
    milestone: track.milestone,
    promiseMessage: track.promiseMessage,
    windowEndsInMs: track.windowEndsInMs,
    events: track.events.map((event) => ({ ...event })),
  };
}

/**
 * A remembered page, for a shipment not loaded this run. Its promise ("today 14:00 - 16:00") and
 * countdown were relative to the earlier read, so they are dropped; the order line's own arrival
 * text, read fresh, stands in.
 */
export function recallTrack(stored: RememberedShipment["track"]): TrackPage | null {
  return stored === null
    ? null
    : {
        ...stored,
        promiseMessage: null,
        windowEndsInMs: null,
        csrfToken: null,
        mapShown: false,
        callout: null,
        // Its address has expired by now; the server kept the photo when it first saw it.
        deliveryPhotoUrl: null,
      };
}
