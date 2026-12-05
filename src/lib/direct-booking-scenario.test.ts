import { describe, expect, it } from "vitest";
import { calculateDirectBookingScenario } from "./direct-booking-scenario";

describe("direct-booking scenario", () => {
  it("subtracts the monthly cost once, not once per shifted booking", () => {
    expect(
      calculateDirectBookingScenario({
        bookings: 8,
        bookingValue: 2500,
        commissionPercent: 15,
        monthlyFee: 449,
      }),
    ).toEqual({ avoidedCommission: 3000, monthlyFee: 449, differenceBeforeOtherCosts: 2551 });
  });
  it("does not imply savings when no booking is moved or no commission is charged", () => {
    for (const input of [
      { bookings: 0, commissionPercent: 15 },
      { bookings: 8, commissionPercent: 0 },
    ]) {
      expect(
        calculateDirectBookingScenario({ ...input, bookingValue: 2500, monthlyFee: 449 })
          .differenceBeforeOtherCosts,
      ).toBe(-449);
    }
  });
  it("handles fractional amounts and rejects invalid numerical inputs", () => {
    expect(
      calculateDirectBookingScenario({
        bookings: 1,
        bookingValue: 1999.95,
        commissionPercent: 12.5,
        monthlyFee: 449,
      }).avoidedCommission,
    ).toBe(249.99);
    expect(
      calculateDirectBookingScenario({
        bookings: NaN,
        bookingValue: Infinity,
        commissionPercent: -15,
        monthlyFee: 449,
      }),
    ).toEqual({ avoidedCommission: 0, monthlyFee: 449, differenceBeforeOtherCosts: -449 });
  });
});
