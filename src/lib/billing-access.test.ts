import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bookingPausedByBilling,
  checkoutTrialEnd,
  trialDaysLeft,
  trialEnded,
  trialReminderDue,
} from "../../supabase/functions/_shared/billing-access";

import { createSaasCheckout, saasCheckoutBody } from "../../supabase/functions/_shared/saas-stripe";

const now = new Date("2026-12-01T12:00:00Z");
const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString();

describe("billing access", () => {
  it("never pauses a place without a trial end date", () => {
    expect(trialEnded(null, now)).toBe(false);
    expect(bookingPausedByBilling(null, null, now)).toBe(false);
    expect(bookingPausedByBilling(undefined, "canceled", now)).toBe(false);
    expect(trialDaysLeft(null, now)).toBeNull();
  });

  it("keeps bookings open during the trial and pauses them after it without a paying plan", () => {
    expect(bookingPausedByBilling(inDays(3), null, now)).toBe(false);
    expect(bookingPausedByBilling(inDays(-0.01), null, now)).toBe(true);
    for (const status of [
      "inactive",
      "canceled",
      "unpaid",
      "incomplete",
      "incomplete_expired",
      "paused",
    ])
      expect(bookingPausedByBilling(inDays(-1), status, now)).toBe(true);
    for (const status of ["active", "trialing", "past_due"])
      expect(bookingPausedByBilling(inDays(-1), status, now)).toBe(false);
  });

  it("counts the days left and lets the card be charged when the trial ends", () => {
    expect(trialDaysLeft(inDays(29.2), now)).toBe(30);
    expect(trialDaysLeft(inDays(0.5), now)).toBe(1);
    expect(trialDaysLeft(inDays(-2), now)).toBe(0);
    expect(checkoutTrialEnd(inDays(10), now)).toBe(Math.floor(Date.parse(inDays(10)) / 1000));
    expect(checkoutTrialEnd(inDays(1.5), now)).toBe(Math.floor(Date.parse(inDays(1.5)) / 1000));
    expect(checkoutTrialEnd(inDays(0), now)).toBeNull();
    expect(checkoutTrialEnd(null, now)).toBeNull();
  });

  it("sends one reminder a week ahead, one the last day and one when the page pauses", () => {
    expect(trialReminderDue(inDays(20), null, now)).toBeNull();
    expect(trialReminderDue(inDays(6.5), null, now)).toBe("7d");
    expect(trialReminderDue(inDays(0.5), null, now)).toBe("1d");
    expect(trialReminderDue(inDays(-1), null, now)).toBe("ended");
    expect(trialReminderDue(inDays(-5), null, now)).toBeNull();
    expect(trialReminderDue(inDays(0.5), "active", now)).toBeNull();
    expect(trialReminderDue(null, null, now)).toBeNull();
  });
});

describe("the first charge sent to Stripe Checkout", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([10, 2.5, 1.5, 0])("keeps the first billing date with %s days left", async (days) => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const request = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ id: "cs_test_checkout", url: "https://checkout.stripe.com/example" }),
    );
    vi.stubGlobal("fetch", request);
    const trialEndUnix = checkoutTrialEnd(inDays(days), now);
    const choice = {
      customerId: "customer",
      ownerId: "owner",
      interval: "month" as const,
      trialEndUnix,
      taxRateId: "vat",
      successUrl: "https://example.com/ok",
      cancelUrl: "https://example.com/cancel",
    };
    const expiresAt = now.getTime() / 1000 + 23 * 3600;
    await createSaasCheckout({
      secretKey: "test",
      attemptId: "first-attempt",
      requestBody: saasCheckoutBody({ ...choice, plan: "booking" }, "first-attempt", expiresAt),
    });
    await createSaasCheckout({
      secretKey: "test",
      attemptId: "second-attempt",
      requestBody: saasCheckoutBody({ ...choice, plan: "all" }, "second-attempt", expiresAt),
    });
    const [first, second] = request.mock.calls.map(([, options]) => options);
    expect(new Headers(first.headers).get("Idempotency-Key")).not.toBe(
      new Headers(second.headers).get("Idempotency-Key"),
    );
    const form = new URLSearchParams(String(first.body));
    expect(form.get("subscription_data[trial_end]")).toBe(
      days === 10 ? String(trialEndUnix) : null,
    );
    expect(form.get("subscription_data[billing_cycle_anchor]")).toBe(
      days === 1.5 || days === 2.5 ? String(trialEndUnix) : null,
    );
    expect(form.get("subscription_data[proration_behavior]")).toBe(
      days === 1.5 || days === 2.5 ? "none" : null,
    );
  });
});
