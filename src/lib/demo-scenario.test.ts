import { describe, expect, it } from "vitest";
import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";
import { demoScenarioResult, readDemoScenario } from "./demo-scenario";

const input = { bookings: 7, bookingValue: 1200, commissionPercent: 9 };
const fee = amountForPlan("booking", "month") / 100;

describe("calculator handoff", () => {
  it("uses only the three calculator values, with the live plan amount and no guest overrides", () => {
    const scenario = readDemoScenario({
      ...input,
      monthlyFee: 1,
      total: 0,
      nights: 3,
      extras: "fika",
    });
    expect(scenario).toEqual(input);
    expect(demoScenarioResult(scenario!)).toEqual({
      avoidedCommission: 756,
      differenceBeforeOtherCosts: 756 - fee,
      monthlyFee: fee,
      perBooking: 108,
      bookingsToCoverFee: Math.ceil(fee / 108),
    });
  });
  it("does not claim savings for no bookings or invent a break-even point at zero commission", () => {
    expect(demoScenarioResult({ ...input, bookings: 0 })).toMatchObject({
      avoidedCommission: 0,
      differenceBeforeOtherCosts: -fee,
      perBooking: 108,
    });
    expect(demoScenarioResult({ ...input, commissionPercent: 0 })).toMatchObject({
      avoidedCommission: 0,
      differenceBeforeOtherCosts: -fee,
      bookingsToCoverFee: null,
    });
  });
  it("accepts inclusive slider limits and rejects malformed, off-step or incomplete state", () => {
    for (const limit of [
      { bookings: 0, bookingValue: 500, commissionPercent: 0 },
      { bookings: 100, bookingValue: 15000, commissionPercent: 30 },
    ])
      expect(readDemoScenario(limit)).toEqual(limit);

    for (const invalid of [
      undefined,
      null,
      [],
      {},
      "12",
      { bookings: 1 },
      ...[-1, 0.1, 101, Infinity, "7", null].map((bookings) => ({ ...input, bookings })),
      ...[400, 505, 15100, NaN].map((bookingValue) => ({ ...input, bookingValue })),
      ...[-1, 31, 1.5, false].map((commissionPercent) => ({ ...input, commissionPercent })),
    ])
      expect(readDemoScenario(invalid)).toBeNull();
  });
});
