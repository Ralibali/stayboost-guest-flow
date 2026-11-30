/**
 * Discount codes for direct bookings. Pure TypeScript, shared by the booking
 * engine, the booking page and vitest.
 *
 * A code lowers the accommodation price only (nights and child supplements):
 * cleaning and add-ons keep their price, so the VAT on them is unchanged. A
 * percentage is rounded to whole kronor; a fixed amount never exceeds the
 * accommodation price. The database claims a use when the booking is saved
 * and gives it back if the booking is cancelled or removed.
 */

export type DiscountKind = "percent" | "amount";

export interface DiscountRule {
  code: string;
  kind: DiscountKind;
  /** Whole percent (1–100) or whole SEK. */
  value: number;
  minNights: number | null;
}

export interface DiscountRow {
  id: string;
  code: string;
  kind: string;
  value: number;
  valid_from: string | null;
  valid_to: string | null;
  min_nights: number | null;
  max_uses: number | null;
  uses: number;
  active: boolean;
}

export type DiscountIssue = "discount_invalid" | "discount_used_up" | "discount_min_nights";

/** Two to 32 characters: A–Z, 0–9, dash and underscore. Stored in capitals. */
export const DISCOUNT_CODE = /^[A-Z0-9][A-Z0-9_-]{1,31}$/;

export function normalizeDiscountCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.replace(/\s+/g, "").toUpperCase();
  return DISCOUNT_CODE.test(code) ? code : null;
}

const whole = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value);

export function isDiscountRule(value: unknown): value is DiscountRule {
  if (!value || typeof value !== "object") return false;
  const rule = value as Record<string, unknown>;
  return (
    typeof rule.code === "string" &&
    DISCOUNT_CODE.test(rule.code) &&
    (rule.kind === "percent" || rule.kind === "amount") &&
    whole(rule.value) &&
    rule.value >= 1 &&
    (rule.kind !== "percent" || rule.value <= 100) &&
    (rule.minNights === null || (whole(rule.minNights) && rule.minNights >= 1))
  );
}

/** Whole SEK off the accommodation price. */
export function discountAmount(
  rule: Pick<DiscountRule, "kind" | "value">,
  accommodation: number,
): number {
  if (!Number.isFinite(accommodation) || accommodation <= 0) return 0;
  const off = rule.kind === "percent" ? Math.round((accommodation * rule.value) / 100) : rule.value;
  return Math.max(0, Math.min(Math.round(accommodation), off));
}

/**
 * Whether a stored code can be used today (booking date, at the property) for
 * a stay of `nights`. Unknown, inactive and out-of-period codes look the same
 * to the guest so codes cannot be probed.
 */
export function discountIssue(
  row: DiscountRow | null,
  today: string,
  nights: number | null,
): DiscountIssue | null {
  if (!row || !row.active || (row.kind !== "percent" && row.kind !== "amount"))
    return "discount_invalid";
  if ((row.valid_from && today < row.valid_from) || (row.valid_to && today > row.valid_to))
    return "discount_invalid";
  if (row.max_uses !== null && row.uses >= row.max_uses) return "discount_used_up";
  if (nights !== null && row.min_nights !== null && nights < row.min_nights)
    return "discount_min_nights";
  return null;
}

export function discountRule(row: DiscountRow): DiscountRule {
  return {
    code: row.code,
    kind: row.kind as DiscountKind,
    value: row.value,
    minNights: row.min_nights,
  };
}
