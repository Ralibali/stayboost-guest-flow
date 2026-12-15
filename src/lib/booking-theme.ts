/** Colours of the public booking page. */
export const BOOKING_COLORS = {
  page: "var(--booking-page, #F3F0E8)",
  paper: "var(--booking-paper, #FCFBF7)",
  ink: "var(--booking-ink, #17231D)",
  muted: "var(--booking-muted, #6D746E)",
  line: "var(--booking-line, #DDD8CB)",
  forest: "var(--booking-accent, #173D2E)",
  forestSoft: "var(--booking-accent-soft, #E9F0EC)",
  brass: "var(--booking-accent, #A37B34)",
  danger: "#A33B2A",
  faint: "#B4B3AC",
} as const;

/** Keep white button labels and accent text on the pale booking background legible. */
export function bookingAccent(hex: string): string {
  let rgb = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  const luminance = () =>
    rgb.reduce((sum, value, i) => {
      const s = value / 255;
      return (
        sum +
        [0.2126, 0.7152, 0.0722][i] * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
      );
    }, 0);
  while (luminance() > 0.145) rgb = rgb.map((value) => Math.floor(value * 0.95));
  return "#" + rgb.map((value) => value.toString(16).padStart(2, "0")).join("");
}

export function bookingCurrency(locale: string): string {
  return /^(en|de)(-|$)/i.test(locale) ? "SEK" : "kr";
}

/** Whole kronor with the currency kept on the same line. */
export function formatKr(value: number, locale: string): string {
  return `${Math.round(value).toLocaleString(locale)}\u00a0${bookingCurrency(locale)}`;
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
