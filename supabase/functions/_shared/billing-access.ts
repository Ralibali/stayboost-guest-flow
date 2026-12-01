// When a place may take bookings, as far as its StayBoost subscription goes.
// A place created after self-serve signup opened has a 30-day free trial
// (properties.trial_ends_at). When the trial has ended, the booking page
// pauses until the owner has a paying subscription. Places without a trial
// end date are never paused by billing.

/** Stripe subscription states that count as paying, including Stripe's own retries. */
export const PAYING_SUBSCRIPTION_STATUSES = new Set(["trialing", "active", "past_due"]);

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function trialEnded(trialEndsAt: string | null | undefined, now = new Date()): boolean {
  if (!trialEndsAt) return false;
  const end = Date.parse(trialEndsAt);
  return Number.isFinite(end) && end <= now.getTime();
}

export function bookingPausedByBilling(
  trialEndsAt: string | null | undefined,
  subscriptionStatus: string | null | undefined,
  now = new Date(),
): boolean {
  return (
    trialEnded(trialEndsAt, now) && !PAYING_SUBSCRIPTION_STATUSES.has(subscriptionStatus ?? "")
  );
}

/** Whole days left of the trial, rounded up; 0 once it has ended, null without a trial. */
export function trialDaysLeft(
  trialEndsAt: string | null | undefined,
  now = new Date(),
): number | null {
  if (!trialEndsAt) return null;
  const end = Date.parse(trialEndsAt);
  if (!Number.isFinite(end)) return null;
  return Math.max(0, Math.ceil((end - now.getTime()) / MS_PER_DAY));
}

/**
 * Stripe's trial_end for a checkout started during the free trial, so the card
 * is charged when our trial ends and no free days are lost. Stripe wants it at
 * least 48 hours ahead; closer than that, billing starts at once.
 */
export function checkoutTrialEnd(
  trialEndsAt: string | null | undefined,
  now = new Date(),
): number | null {
  if (!trialEndsAt) return null;
  const end = Date.parse(trialEndsAt);
  if (!Number.isFinite(end) || end - now.getTime() < 49 * 60 * 60 * 1000) return null;
  return Math.floor(end / 1000);
}

export type TrialReminder = "7d" | "1d" | "ended";

/** Which reminder a place without a paying subscription should get now, if any. */
export function trialReminderDue(
  trialEndsAt: string | null | undefined,
  subscriptionStatus: string | null | undefined,
  now = new Date(),
): TrialReminder | null {
  if (!trialEndsAt || PAYING_SUBSCRIPTION_STATUSES.has(subscriptionStatus ?? "")) return null;
  const end = Date.parse(trialEndsAt);
  if (!Number.isFinite(end)) return null;
  const left = end - now.getTime();
  if (left <= 0) return left > -3 * MS_PER_DAY ? "ended" : null;
  if (left <= MS_PER_DAY) return "1d";
  if (left <= 7 * MS_PER_DAY) return "7d";
  return null;
}
