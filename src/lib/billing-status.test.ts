import { describe, expect, it } from "vitest";
import {
  billingSituation,
  INTRO_LABEL,
  priceLabel,
  subscriptionPriceLabel,
  type BillingStatus,
} from "./billing-status";

const now = new Date("2026-12-01T12:00:00Z");
const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString();
const status = (patch: Partial<BillingStatus>): BillingStatus => ({
  enabled: true,
  subscription: null,
  trialEndsAt: null,
  bookingPaused: false,
  ...patch,
});
const subscription = (value: string) => ({
  status: value,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  hasCustomer: true,
  hasSubscription: true,
});

describe("billing situation in the operator view", () => {
  it("counts down the free trial until a plan is chosen", () => {
    expect(billingSituation(status({ trialEndsAt: inDays(12) }), now)).toEqual({
      kind: "trial",
      daysLeft: 12,
    });
    expect(
      billingSituation(
        status({ trialEndsAt: inDays(12), subscription: subscription("trialing") }),
        now,
      ),
    ).toEqual({ kind: "paying" });
  });

  it("puts a paused booking page and a failed payment first", () => {
    expect(
      billingSituation(status({ trialEndsAt: inDays(-1), bookingPaused: true }), now).kind,
    ).toBe("paused");
    expect(billingSituation(status({ subscription: subscription("past_due") }), now).kind).toBe(
      "past_due",
    );
  });

  it("says nothing without Stripe, without a trial, or before the status loads", () => {
    expect(billingSituation(undefined, now).kind).toBe("none");
    expect(billingSituation(status({ enabled: false, trialEndsAt: inDays(2) }), now).kind).toBe(
      "none",
    );
    expect(billingSituation(status({}), now).kind).toBe("none");
  });

  it("shows the same prices as the landing page", () => {
    expect(priceLabel("all", "month")).toBe("499 kr/mån");
    expect(priceLabel("booking", "month")).toBe("199 kr/mån");
    expect(priceLabel("all", "year").replace(/\s/g, " ")).toBe("4 990 kr/år");
    expect(priceLabel("booking", "year").replace(/\s/g, " ")).toBe("1 990 kr/år");
  });

  it("shows what the owner pays: the 99 kr first month, today's price or an earlier one", () => {
    const paying = (unitAmount: number, planInterval: "month" | "year" = "month") => ({
      ...subscription("active"),
      plan: "booking" as const,
      planInterval,
      unitAmount,
    });
    expect(INTRO_LABEL).toBe("Första månaden 99 kr");
    expect(subscriptionPriceLabel(paying(9_900))).toBe("99 kr första månaden, sedan 199 kr/mån");
    expect(subscriptionPriceLabel(paying(19_900))).toBe("199 kr/mån");
    expect(subscriptionPriceLabel(paying(44_900))).toBe("449 kr/mån");
    expect(subscriptionPriceLabel(paying(449_000, "year"))?.replace(/\s/g, " ")).toBe(
      "4 490 kr/år",
    );
  });
});
