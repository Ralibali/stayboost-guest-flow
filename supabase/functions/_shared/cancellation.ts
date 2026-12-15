/**
 * Guest self-cancellation under the property's published cancellation terms.
 * Pure TypeScript, shared by the guest page, the booking engine and vitest.
 *
 * Terms are counted in whole calendar days at the property: with a check-in on
 * the 7th, cancelling on the 1st is six days before arrival. The first tier
 * whose minDays the guest reaches decides the refund; below every tier nothing
 * is refunded. Cancellation protection bought as an add-on gives a full refund
 * while at least its minDays remain. The terms in force when the guest booked
 * (kept in the quote snapshot) apply; self-service itself follows the current
 * setting, so an owner can always turn it off.
 */

export interface CancellationTier {
  /** At least this many days before arrival. */
  minDays: number;
  /** Whole percent of the refundable amount, 0–100. */
  refundPercent: number;
}

export interface CancellationProtection {
  /** The add-on sold as cancellation protection. */
  addonId: string;
  /** Full refund while at least this many days remain before arrival. */
  minDays: number;
  /** Whether the price of the protection itself is refunded as well. */
  refundFee: boolean;
}

export interface CancellationPolicy {
  version: 1;
  tiers: CancellationTier[];
  protection: CancellationProtection | null;
}

export type CancellationUnavailable =
  | "disabled"
  | "not_direct"
  | "not_confirmed"
  | "too_late"
  | "payment_state";

export type CancellationQuote =
  | {
      available: true;
      daysBefore: number;
      refundPercent: number;
      /** Whole SEK returned to the guest. */
      refundAmount: number;
      /** Whole SEK the guest has paid; 0 when nothing has been paid. */
      paidAmount: number;
      /** The booking includes cancellation protection. */
      protection: boolean;
      /** The protection applies to this cancellation. */
      protectionApplies: boolean;
      /** Protection price kept by the host. */
      retainedProtectionFee: number;
      method: "stripe" | "swish" | "none";
      tiers: CancellationTier[];
      protectionMinDays: number | null;
    }
  | { available: false; reason: CancellationUnavailable };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TIERS = 6;
const MAX_DAYS = 365;

const wholeNumber = (value: unknown, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;

/** Strict parser; anything unexpected disables self-service rather than guessing. */
export function parseCancellationPolicy(value: unknown): CancellationPolicy | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const policy = value as Record<string, unknown>;
  if (policy.version !== 1 || !Array.isArray(policy.tiers)) return null;
  if (policy.tiers.length < 1 || policy.tiers.length > MAX_TIERS) return null;
  const tiers: CancellationTier[] = [];
  for (const tier of policy.tiers) {
    if (!tier || typeof tier !== "object") return null;
    const { minDays, refundPercent } = tier as Record<string, unknown>;
    if (!wholeNumber(minDays, MAX_DAYS) || !wholeNumber(refundPercent, 100)) return null;
    if (tiers.some((existing) => existing.minDays === minDays)) return null;
    tiers.push({ minDays, refundPercent });
  }
  tiers.sort((a, b) => b.minDays - a.minDays);
  let protection: CancellationProtection | null = null;
  if (policy.protection != null) {
    if (typeof policy.protection !== "object" || Array.isArray(policy.protection)) return null;
    const { addonId, minDays, refundFee } = policy.protection as Record<string, unknown>;
    if (typeof addonId !== "string" || !UUID.test(addonId)) return null;
    if (!wholeNumber(minDays, MAX_DAYS) || typeof refundFee !== "boolean") return null;
    protection = { addonId: addonId.toLowerCase(), minDays, refundFee };
  }
  return { version: 1, tiers, protection };
}

/** Whole calendar days from `today` to `checkin` (negative once arrival has passed). */
export function daysBeforeArrival(today: string, checkin: string): number {
  if (!DAY.test(today) || !DAY.test(checkin)) return Number.NaN;
  return Math.round(
    (Date.parse(`${checkin}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000,
  );
}

export function tierRefundPercent(tiers: CancellationTier[], daysBefore: number): number {
  return (
    [...tiers].sort((a, b) => b.minDays - a.minDays).find((tier) => daysBefore >= tier.minDays)
      ?.refundPercent ?? 0
  );
}

export interface CancellableBooking {
  source: string;
  status: string;
  checkin_date: string;
  payment_method: string | null;
  payment_status: string | null;
  payment_amount: number | null;
  payment_expires_at?: string | null;
  stay_status?: string | null;
  quote_snapshot?: unknown;
}

function snapshotRecord(snapshot: unknown): Record<string, unknown> | null {
  return snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
    ? (snapshot as Record<string, unknown>)
    : null;
}

/** Price paid for the protection add-on, from the booking-time snapshot. */
export function protectionFee(snapshot: unknown, addonId: string): number | null {
  const addons = snapshotRecord(snapshot)?.addons;
  if (!Array.isArray(addons)) return null;
  let total: number | null = null;
  for (const line of addons) {
    if (!line || typeof line !== "object") continue;
    const { id, lineTotal } = line as Record<string, unknown>;
    if (typeof id !== "string" || id.toLowerCase() !== addonId) continue;
    if (typeof lineTotal !== "number" || !Number.isFinite(lineTotal) || lineTotal < 0) return null;
    total = (total ?? 0) + lineTotal;
  }
  return total;
}

/**
 * What a guest cancellation would do right now. `currentPolicy` is the
 * property's setting; null means guests cannot cancel themselves.
 */
export function cancellationQuote(
  booking: CancellableBooking,
  currentPolicy: unknown,
  today: string,
  now = new Date(),
): CancellationQuote {
  const enabled = parseCancellationPolicy(currentPolicy);
  if (!enabled) return { available: false, reason: "disabled" };
  if (booking.source !== "direct") return { available: false, reason: "not_direct" };
  if (booking.status !== "confirmed") return { available: false, reason: "not_confirmed" };
  const daysBefore = daysBeforeArrival(today, booking.checkin_date);
  if (!Number.isFinite(daysBefore) || daysBefore < 0)
    return { available: false, reason: "too_late" };
  const policy =
    parseCancellationPolicy(snapshotRecord(booking.quote_snapshot)?.cancellationPolicy) ?? enabled;
  const method: "stripe" | "swish" | "none" =
    booking.payment_method === "stripe" || booking.payment_method === "swish"
      ? booking.payment_method
      : "none";
  const status = booking.payment_status ?? "none";
  const base = {
    available: true as const,
    daysBefore,
    method,
    tiers: policy.tiers,
    protectionMinDays: policy.protection?.minDays ?? null,
  };
  if (status === "none" || status === "pending" || status === "expired") {
    // A lapsed payment hold is cancelled by the scheduler; nothing to refund.
    if (
      status === "pending" &&
      booking.payment_expires_at &&
      Date.parse(booking.payment_expires_at) <= now.getTime()
    )
      return { available: false, reason: "payment_state" };
    if (status === "expired") return { available: false, reason: "payment_state" };
    return {
      ...base,
      refundPercent: 0,
      refundAmount: 0,
      paidAmount: 0,
      protection: false,
      protectionApplies: false,
      retainedProtectionFee: 0,
    };
  }
  if (status !== "paid") return { available: false, reason: "payment_state" };
  const paid = booking.payment_amount;
  if (typeof paid !== "number" || !Number.isSafeInteger(paid) || paid <= 0)
    return { available: false, reason: "payment_state" };

  const fee = policy.protection
    ? protectionFee(booking.quote_snapshot, policy.protection.addonId)
    : null;
  const protection = policy.protection !== null && fee !== null;
  // Recheck the recorded cut-off on both the preview and the cancellation
  // request. Older snapshots and other properties keep their whole-day rules.
  const deadline = snapshotRecord(booking.quote_snapshot)?.protectionUntilStockholm;
  if (protection && deadline != null) {
    if (booking.stay_status && booking.stay_status !== "expected")
      return { available: false, reason: "too_late" };
    if (daysBefore === 0) {
      const currentTime = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Europe/Stockholm",
        hourCycle: "h23",
        hour: "2-digit",
        minute: "2-digit",
      }).format(now);
      if (
        typeof deadline !== "string" ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(deadline) ||
        currentTime >= deadline
      )
        return { available: false, reason: "too_late" };
    }
  }
  const protectionApplies = protection && daysBefore >= policy.protection!.minDays;
  const refundPercent = protectionApplies ? 100 : tierRefundPercent(policy.tiers, daysBefore);
  const keepsFee = protection && !policy.protection!.refundFee;
  const refundable = Math.max(0, paid - (keepsFee ? Math.round(fee!) : 0));
  const refundAmount = Math.min(paid, Math.round((refundable * refundPercent) / 100));
  return {
    ...base,
    refundPercent,
    refundAmount,
    paidAmount: paid,
    protection,
    protectionApplies,
    retainedProtectionFee: keepsFee && refundPercent > 0 ? Math.min(paid, Math.round(fee!)) : 0,
  };
}

/** Default terms offered when an owner turns self-service on. */
export const DEFAULT_CANCELLATION_TIERS: CancellationTier[] = [
  { minDays: 6, refundPercent: 100 },
  { minDays: 3, refundPercent: 50 },
];
