import { isLang, type Lang } from "./boka-i18n";

export const GLAMPING_ORIGIN = "https://goglampingsweden.se";
// The website answers on both the apex and the www host. Both belong to the same
// property; any other parent (including look-alike hosts) gets no handshake.
export const GLAMPING_ORIGINS: readonly string[] = [
  GLAMPING_ORIGIN,
  "https://www.goglampingsweden.se",
];
// This public property identifier must work in published builds without a host override.
export const GOGLAMPING_PROPERTY_SLUG =
  import.meta.env.VITE_GOGLAMPING_PROPERTY_SLUG?.trim() || "anlaggning-c96440";

// Bounds for the height the parent page gives the booking frame. They keep a
// malfunctioning layout from collapsing the frame or growing it without limit.
export const EMBED_MIN_HEIGHT = 480;
export const EMBED_MAX_HEIGHT = 12000;

export function isGlampingProperty(slug: string, configuredSlug?: string) {
  return Boolean(configuredSlug && slug === configuredSlug);
}

export function glampingEmbedTarget(
  slug: string,
  configuredSlug: string | undefined,
  search: string,
  referrer: string,
): string | null {
  if (
    !isGlampingProperty(slug, configuredSlug) ||
    new URLSearchParams(search).get("embed") !== "goglamping"
  )
    return null;
  try {
    const origin = new URL(referrer).origin;
    return GLAMPING_ORIGINS.includes(origin) ? origin : null;
  } catch {
    return null;
  }
}

export function bookingLanguage(search: string): Lang | null {
  const lang = new URLSearchParams(search).get("lang");
  return isLang(lang) ? lang : null;
}

/**
 * The goglampingsweden.se page sets `returnTo=goglamping` on the frame when it
 * can show a paid booking. The frame then asks Stripe to send the guest back to
 * the site, which hands `payment=paid` on to the frame. Older site builds set
 * neither, and their guests land on the guest page as before.
 */
export function siteTakesPaidReturn(search: string): boolean {
  return new URLSearchParams(search).get("returnTo") === "goglamping";
}

/** Older host pages only pass paid returns into the frame. */
export function siteTakesCancelledReturn(search: string): boolean {
  return siteTakesPaidReturn(search) && new URLSearchParams(search).get("returnOnCancel") === "1";
}

export function checkoutReturnKind(search: string): "paid" | "cancelled" | null {
  const value = new URLSearchParams(search).get("payment");
  return value === "paid" || value === "cancelled" ? value : null;
}

/**
 * Booking steps the goglampingsweden.se page counts in its own analytics, which
 * asks the visitor for consent. Posted as `{ type: "stayboost:event", ...event }`.
 * They carry no guest data: counts, the booking total, and the operator's own
 * name for an extra. `booking_paid` comes once per booking, after the guest
 * page reports the Stripe payment as paid.
 */
export type EmbedEvent =
  | { name: "tents_shown"; available: number }
  | { name: "extra_added"; extra: string }
  | { name: "checkout_started"; extras: number }
  | { name: "booking_paid"; extras: number; total: number };

/** An extra counts as added when its quantity goes from none to some. */
export function extraAddedEvent(name: string, before: number, after: number): EmbedEvent | null {
  return before <= 0 && after > 0 ? { name: "extra_added", extra: name.trim().slice(0, 40) } : null;
}

export function isHostedStripeCheckout(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.origin === "https://checkout.stripe.com" && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Whole CSS pixels within the frame bounds, or null for an unusable measurement. */
export function embedFrameHeight(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return Math.min(EMBED_MAX_HEIGHT, Math.max(EMBED_MIN_HEIGHT, Math.ceil(value)));
}

export type EmbedViewport = { top: number; height: number; width?: number };

/**
 * The parent reports which part of the frame is visible: `top` is how far the
 * frame's own top edge is scrolled above the browser viewport and `height` is the
 * visible height. Dialogs use it to open where the guest is actually looking.
 */
export function parseEmbedViewport(data: unknown): EmbedViewport | null {
  if (!data || typeof data !== "object") return null;
  const message = data as { type?: unknown; top?: unknown; height?: unknown; width?: unknown };
  if (message.type !== "stayboost:viewport") return null;
  const { top, height, width } = message;
  if (typeof top !== "number" || typeof height !== "number") return null;
  if (!Number.isFinite(top) || !Number.isFinite(height) || top < 0 || height <= 0) return null;
  return {
    // Older hosts send only the vertical viewport. Ignore nonsensical widths.
    ...(typeof width === "number" && Number.isFinite(width) && width >= 240 && width <= 10000
      ? { width: Math.floor(width) }
      : {}),
    top: Math.min(EMBED_MAX_HEIGHT, Math.round(top)),
    height: Math.min(EMBED_MAX_HEIGHT, Math.round(height)),
  };
}
