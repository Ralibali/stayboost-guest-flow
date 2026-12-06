export interface DirectBookingScenario {
  bookings: number;
  bookingValue: number;
  commissionPercent: number;
  monthlyFee: number;
}

/** An explicit scenario, never a forecast. All amounts use the same VAT basis. */
export function calculateDirectBookingScenario(input: DirectBookingScenario) {
  const nonNegative = (value: number) => (Number.isFinite(value) ? Math.max(0, value) : 0);
  const bookings = Math.floor(nonNegative(input.bookings));
  const bookingValue = nonNegative(input.bookingValue);
  const commissionPercent = Math.min(100, nonNegative(input.commissionPercent));
  const monthlyFee = nonNegative(input.monthlyFee);
  const avoidedCommission = Math.round(bookings * bookingValue * commissionPercent) / 100;
  return {
    avoidedCommission,
    monthlyFee,
    differenceBeforeOtherCosts: Math.round((avoidedCommission - monthlyFee) * 100) / 100,
  };
}
