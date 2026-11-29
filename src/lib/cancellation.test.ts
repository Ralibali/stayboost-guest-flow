import { describe, expect, it } from "vitest";
import {
  cancellationQuote,
  daysBeforeArrival,
  parseCancellationPolicy,
  type CancellableBooking,
} from "../../supabase/functions/_shared/cancellation";

const PROTECTION = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
// Bergs Slussar: free more than five days before, 50 % three to five days before.
const TERMS = {
  version: 1,
  tiers: [
    { minDays: 6, refundPercent: 100 },
    { minDays: 3, refundPercent: 50 },
  ],
  protection: null,
};
const withProtection = (refundFee: boolean) => ({
  ...TERMS,
  protection: { addonId: PROTECTION, minDays: 1, refundFee },
});

const booking = (patch: Partial<CancellableBooking> = {}): CancellableBooking => ({
  source: "direct",
  status: "confirmed",
  checkin_date: "2027-06-10",
  payment_method: "stripe",
  payment_status: "paid",
  payment_amount: 2000,
  payment_expires_at: null,
  quote_snapshot: { addons: [] },
  ...patch,
});

const protectedBooking = (patch: Partial<CancellableBooking> = {}) =>
  booking({
    payment_amount: 2399,
    quote_snapshot: { addons: [{ id: PROTECTION, lineTotal: 399 }] },
    ...patch,
  });

const refund = (quote: ReturnType<typeof cancellationQuote>) =>
  quote.available ? [quote.refundPercent, quote.refundAmount] : quote.reason;

describe("cancellation terms", () => {
  it("parses only complete, sensible terms and orders the tiers", () => {
    expect(parseCancellationPolicy({ ...TERMS, tiers: [...TERMS.tiers].reverse() })?.tiers).toEqual(
      TERMS.tiers,
    );
    expect(parseCancellationPolicy(withProtection(true))?.protection).toEqual({
      addonId: PROTECTION,
      minDays: 1,
      refundFee: true,
    });
    for (const invalid of [
      null,
      "terms",
      { ...TERMS, version: 2 },
      { ...TERMS, tiers: [] },
      { ...TERMS, tiers: [{ minDays: 3, refundPercent: 101 }] },
      { ...TERMS, tiers: [{ minDays: 2.5, refundPercent: 50 }] },
      { ...TERMS, tiers: [{ minDays: -1, refundPercent: 50 }] },
      { ...TERMS, tiers: [{ minDays: 3, refundPercent: "50" }] },
      { ...TERMS, tiers: [...TERMS.tiers, { minDays: 3, refundPercent: 20 }] },
      { ...TERMS, tiers: Array.from({ length: 7 }, (_, i) => ({ minDays: i, refundPercent: 0 })) },
      { ...TERMS, protection: { addonId: "not-a-uuid", minDays: 1, refundFee: true } },
      { ...TERMS, protection: { addonId: PROTECTION, minDays: 1 } },
    ])
      expect(parseCancellationPolicy(invalid)).toBeNull();
  });

  it("counts whole calendar days to arrival", () => {
    expect(daysBeforeArrival("2027-06-04", "2027-06-10")).toBe(6);
    expect(daysBeforeArrival("2027-03-27", "2027-03-29")).toBe(2); // across the DST change
    expect(daysBeforeArrival("2027-06-11", "2027-06-10")).toBe(-1);
    expect(daysBeforeArrival("2027-6-1", "2027-06-10")).toBeNaN();
  });

  it("applies the published Bergs Slussar terms day by day", () => {
    const at = (today: string) => refund(cancellationQuote(booking(), TERMS, today));
    expect(at("2027-06-01")).toEqual([100, 2000]);
    expect(at("2027-06-04")).toEqual([100, 2000]); // six days: more than five
    expect(at("2027-06-05")).toEqual([50, 1000]); // five days
    expect(at("2027-06-07")).toEqual([50, 1000]); // three days
    expect(at("2027-06-08")).toEqual([0, 0]); // two days
    expect(at("2027-06-10")).toEqual([0, 0]); // arrival day: may still cancel, nothing back
    expect(at("2027-06-11")).toBe("too_late");
  });

  it("rounds a share to whole kronor", () => {
    const quote = cancellationQuote(booking({ payment_amount: 1999 }), TERMS, "2027-06-05");
    expect(refund(quote)).toEqual([50, 1000]);
  });

  it("gives a full refund with cancellation protection until the day before arrival", () => {
    const quote = cancellationQuote(protectedBooking(), withProtection(true), "2027-06-09");
    expect(quote).toMatchObject({
      available: true,
      protection: true,
      protectionApplies: true,
      refundPercent: 100,
      refundAmount: 2399,
      retainedProtectionFee: 0,
    });
    // On the arrival day the ordinary terms apply again.
    expect(cancellationQuote(protectedBooking(), withProtection(true), "2027-06-10")).toMatchObject(
      { protectionApplies: false, refundPercent: 0, refundAmount: 0 },
    );
  });

  it("can keep the price of the protection itself", () => {
    expect(
      cancellationQuote(protectedBooking(), withProtection(false), "2027-06-08"),
    ).toMatchObject({ refundPercent: 100, refundAmount: 2000, retainedProtectionFee: 399 });
    // Even when the ordinary terms would refund everything.
    expect(
      cancellationQuote(protectedBooking(), withProtection(false), "2027-06-01"),
    ).toMatchObject({ refundAmount: 2000, retainedProtectionFee: 399 });
    // Nothing is said about a retained fee when nothing is refunded.
    expect(
      cancellationQuote(protectedBooking(), withProtection(false), "2027-06-10"),
    ).toMatchObject({ refundAmount: 0, retainedProtectionFee: 0 });
  });

  it("only counts protection the guest actually bought", () => {
    expect(cancellationQuote(booking(), withProtection(true), "2027-06-08")).toMatchObject({
      protection: false,
      refundPercent: 0,
    });
  });

  it("uses the terms the guest booked under, while self-service follows today's setting", () => {
    const generous = { version: 1, tiers: [{ minDays: 1, refundPercent: 100 }] };
    const booked = booking({ quote_snapshot: { addons: [], cancellationPolicy: generous } });
    expect(refund(cancellationQuote(booked, TERMS, "2027-06-08"))).toEqual([100, 2000]);
    expect(refund(cancellationQuote(booked, null, "2027-06-08"))).toBe("disabled");
    // An unreadable booked copy falls back to the current terms.
    const broken = booking({ quote_snapshot: { cancellationPolicy: { version: 9 } } });
    expect(refund(cancellationQuote(broken, TERMS, "2027-06-08"))).toEqual([0, 0]);
  });

  it("lets guests cancel only their own direct, active bookings", () => {
    expect(refund(cancellationQuote(booking({ source: "manual" }), TERMS, "2027-06-01"))).toBe(
      "not_direct",
    );
    expect(refund(cancellationQuote(booking({ source: "channex" }), TERMS, "2027-06-01"))).toBe(
      "not_direct",
    );
    expect(refund(cancellationQuote(booking({ status: "cancelled" }), TERMS, "2027-06-01"))).toBe(
      "not_confirmed",
    );
    expect(
      refund(cancellationQuote(booking({ payment_status: "refund_pending" }), TERMS, "2027-06-01")),
    ).toBe("payment_state");
  });

  it("releases an unpaid reservation without a refund", () => {
    const now = new Date("2027-06-01T10:00:00Z");
    expect(
      cancellationQuote(
        booking({ payment_status: "pending", payment_expires_at: "2027-06-01T10:30:00Z" }),
        TERMS,
        "2027-06-01",
        now,
      ),
    ).toMatchObject({ available: true, refundAmount: 0, paidAmount: 0 });
    // A lapsed hold is the scheduler's to cancel.
    expect(
      refund(
        cancellationQuote(
          booking({ payment_status: "pending", payment_expires_at: "2027-06-01T09:00:00Z" }),
          TERMS,
          "2027-06-01",
          now,
        ),
      ),
    ).toBe("payment_state");
    expect(
      cancellationQuote(
        booking({ payment_method: "none", payment_status: "none", payment_amount: null }),
        TERMS,
        "2027-06-01",
      ),
    ).toMatchObject({ available: true, method: "none", refundAmount: 0 });
  });
});
