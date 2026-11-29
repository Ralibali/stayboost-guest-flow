/** Colours of the public booking page. */
export const BOOKING_COLORS = {
  page: "#F3F0E8",
  paper: "#FCFBF7",
  ink: "#17231D",
  muted: "#6D746E",
  line: "#DDD8CB",
  forest: "#173D2E",
  forestSoft: "#E9F0EC",
  brass: "#A37B34",
  danger: "#A33B2A",
  faint: "#B4B3AC",
} as const;

/** Whole kronor in the guest's language, e.g. "1 495 kr", never broken before "kr". */
export function formatKr(value: number, locale: string): string {
  return `${Math.round(value).toLocaleString(locale)}\u00a0kr`;
}

/** Upper-cases the first letter only, so "juni" stays lower case mid-sentence. */
export function capitalizeFirst(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

/**
 * A date as the guest reads it: "Fre 12 juni" where it starts a line, or
 * "fre 12 juni" after something else, as in "Ons 9 juni – lör 12 juni".
 */
export function formatDay(iso: string, locale: string, startsLine = true): string {
  const text = new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, {
    weekday: "short",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  return startsLine ? capitalizeFirst(text) : text;
}

/** A stay as the guest reads it, e.g. "12–15 juni" or "30 juni – 2 juli". */
export function formatRange(checkin: string, checkout: string, locale: string): string {
  const from = new Date(`${checkin}T12:00:00Z`);
  const to = new Date(`${checkout}T12:00:00Z`);
  const sameMonth =
    from.getUTCFullYear() === to.getUTCFullYear() && from.getUTCMonth() === to.getUTCMonth();
  const day = (date: Date, withMonth: boolean) =>
    date.toLocaleDateString(locale, {
      day: "numeric",
      ...(withMonth ? { month: "short" } : {}),
      timeZone: "UTC",
    });
  return sameMonth
    ? `${day(from, false)}–${day(to, true)}`
    : `${day(from, true)} – ${day(to, true)}`;
}
