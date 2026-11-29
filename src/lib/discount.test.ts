import { describe, expect, it } from "vitest";
import {
  discountAmount,
  discountIssue,
  isDiscountRule,
  normalizeDiscountCode,
  type DiscountRow,
} from "../../supabase/functions/_shared/discount";
import { snapshotLines } from "../../supabase/functions/_shared/receipt";
import { bookkeepingRows } from "./bookkeeping-export";

const row = (patch: Partial<DiscountRow> = {}): DiscountRow => ({
  id: "code",
  code: "VINTER",
  kind: "percent",
  value: 15,
  valid_from: null,
  valid_to: null,
  min_nights: null,
  max_uses: null,
  uses: 0,
  active: true,
  ...patch,
});

describe("discount codes", () => {
  it("accepts codes as guests type them and nothing else", () => {
    expect(normalizeDiscountCode(" vinter 2027 ")).toBe("VINTER2027");
    expect(normalizeDiscountCode("lucia_24-b")).toBe("LUCIA_24-B");
    for (const bad of ["", "x", "-ABC", "ÅÄÖ", "A".repeat(33), "SOM MAR'", 10, null])
      expect(normalizeDiscountCode(bad)).toBeNull();
  });

  it("takes whole kronor off the accommodation price", () => {
    expect(discountAmount({ kind: "percent", value: 15 }, 1990)).toBe(299); // 298.5
    expect(discountAmount({ kind: "percent", value: 100 }, 1990)).toBe(1990);
    expect(discountAmount({ kind: "amount", value: 300 }, 1990)).toBe(300);
    expect(discountAmount({ kind: "amount", value: 3000 }, 1990)).toBe(1990);
    expect(discountAmount({ kind: "amount", value: 300 }, 0)).toBe(0);
  });

  it("checks the booking date, uses and stay length", () => {
    const today = "2027-01-15";
    expect(discountIssue(row(), today, 2)).toBeNull();
    expect(discountIssue(null, today, 2)).toBe("discount_invalid");
    expect(discountIssue(row({ active: false }), today, 2)).toBe("discount_invalid");
    expect(discountIssue(row({ valid_from: "2027-01-16" }), today, 2)).toBe("discount_invalid");
    expect(discountIssue(row({ valid_to: "2027-01-14" }), today, 2)).toBe("discount_invalid");
    expect(discountIssue(row({ valid_from: today, valid_to: today }), today, 2)).toBeNull();
    expect(discountIssue(row({ max_uses: 1, uses: 1 }), today, 2)).toBe("discount_used_up");
    expect(discountIssue(row({ min_nights: 3 }), today, 2)).toBe("discount_min_nights");
    // Without dates the stay length is checked later, at booking.
    expect(discountIssue(row({ min_nights: 3 }), today, null)).toBeNull();
  });

  it("validates a rule the booking page receives", () => {
    expect(isDiscountRule({ code: "VINTER", kind: "percent", value: 15, minNights: null })).toBe(
      true,
    );
    expect(isDiscountRule({ code: "VINTER", kind: "percent", value: 150, minNights: null })).toBe(
      false,
    );
    expect(isDiscountRule({ code: "vinter", kind: "amount", value: 100, minNights: 2 })).toBe(
      false,
    );
  });

  it("keeps receipts and the bookkeeping export exact with a discount", () => {
    const snapshot = {
      nights: 2,
      subtotal: 2000,
      cleaningFee: 300,
      discount: { code: "VINTER", kind: "percent", value: 15, amount: 300 },
      addons: [{ name: "Frukost", quantity: 2, lineTotal: 378, vatRate: 12 }],
      grandTotal: 2378,
    };
    expect(snapshotLines(snapshot, 12)).toMatchObject({ total: 2378 });
    // A discount larger than the accommodation price is not a valid snapshot.
    expect(
      snapshotLines({ ...snapshot, discount: { code: "X1", amount: 2500 }, grandTotal: -122 }, 12),
    ).toBeNull();
    const [payment] = bookkeepingRows(
      [
        {
          id: "b1",
          guest_name: "Gäst",
          checkin_date: "2027-01-20",
          checkout_date: "2027-01-22",
          payment_method: "stripe",
          payment_status: "paid",
          payment_amount: 2378,
          payment_ref: "SB-1",
          payment_paid_at: "2027-01-15T10:00:00.000Z",
          payment_refunded_at: null,
          quote_snapshot: snapshot,
        },
      ],
      { from: "2027-01-01T00:00:00.000Z", to: "2027-02-01T00:00:00.000Z" },
      12,
    );
    // (2000 − 300 + 300 + 378) kr at 12 %.
    expect(payment.vat?.[12]).toEqual({ vat: 254.79, net: 2123.21 });
    expect(payment.note).toBe("");
  });
});
