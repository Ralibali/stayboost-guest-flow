import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";
import {
  calculateDirectBookingScenario,
  type DirectBookingScenario,
} from "./direct-booking-scenario";

export type DemoScenario = Omit<DirectBookingScenario, "monthlyFee">;

// Only the current navigation carries the inputs. No query string, account, cookie or
// analytics field should contain a host's figures. A shared URL opens the ordinary demo.
declare module "@tanstack/react-router" {
  interface HistoryState {
    hostScenario?: DemoScenario;
  }
}

export const scenarioRanges = {
  bookings: { min: 0, max: 100, step: 1 },
  bookingValue: { min: 500, max: 15000, step: 100 },
  commissionPercent: { min: 0, max: 30, step: 1 },
};

function valid(value: unknown, range: { min: number; max: number; step: number }): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= range.min &&
    value <= range.max &&
    (value - range.min) % range.step === 0
  );
}

export function readDemoScenario(value: unknown): DemoScenario | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { bookings, bookingValue, commissionPercent } = value as Record<string, unknown>;
  if (
    !valid(bookings, scenarioRanges.bookings) ||
    !valid(bookingValue, scenarioRanges.bookingValue) ||
    !valid(commissionPercent, scenarioRanges.commissionPercent)
  )
    return null;
  return { bookings, bookingValue, commissionPercent };
}

export function demoScenarioResult(input: DemoScenario) {
  const monthlyFee = amountForPlan("booking", "month") / 100;
  const result = calculateDirectBookingScenario({ ...input, monthlyFee });
  const perBooking = calculateDirectBookingScenario({
    ...input,
    bookings: 1,
    monthlyFee,
  }).avoidedCommission;
  return {
    ...result,
    perBooking,
    bookingsToCoverFee: perBooking > 0 ? Math.ceil(monthlyFee / perBooking) : null,
  };
}
