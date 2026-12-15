import { describe, expect, it } from "vitest";
import { protectionDeadline } from "../../supabase/functions/_shared/guest-stay";
import {
  cancellationQuote,
  type CancellationPolicy,
} from "../../supabase/functions/_shared/cancellation";

const previous: CancellationPolicy = {
  version: 1,
  tiers: [
    { minDays: 6, refundPercent: 100 },
    { minDays: 3, refundPercent: 50 },
  ],
  protection: null,
};
const protectionId = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const terms: CancellationPolicy = {
  ...previous,
  protection: { addonId: protectionId, minDays: 0, refundFee: false },
};

function booking(protectedStay: boolean, cancellationPolicy = terms) {
  // One night, two adults, two children, pet, early arrival and late departure.
  const addons = [
    { id: "pet", lineTotal: 499 },
    { id: "early", lineTotal: 400 },
    { id: "late", lineTotal: 400 },
  ];
  if (protectedStay) addons.push({ id: protectionId, lineTotal: 399 });
  return {
    source: "direct",
    status: "confirmed",
    checkin_date: "2027-07-10",
    payment_method: "stripe",
    payment_status: "paid",
    payment_amount: 1995 + 2 * 329 + addons.reduce((sum, item) => sum + item.lineTotal, 0),
    quote_snapshot: { addons, cancellationPolicy },
  };
}

describe("Bergs Slussar 2027 cancellation amounts in SEK", () => {
  it.each([
    ["2027-07-01", 9, 100, 3952],
    ["2027-07-04", 6, 100, 3952],
    ["2027-07-05", 5, 50, 1976],
    ["2027-07-06", 4, 50, 1976],
    ["2027-07-07", 3, 50, 1976],
    ["2027-07-08", 2, 0, 0],
    ["2027-07-09", 1, 0, 0],
    ["2027-07-10", 0, 0, 0],
  ] as const)(
    "applies the paid protection or ordinary tiers on %s",
    (today, daysBefore, percent, amount) => {
      expect(cancellationQuote(booking(true), terms, today)).toMatchObject({
        available: true,
        daysBefore,
        paidAmount: 4351,
        protection: true,
        protectionApplies: true,
        retainedProtectionFee: 399,
        refundPercent: 100,
        refundAmount: 3952,
      });
      expect(cancellationQuote(booking(false), terms, today)).toMatchObject({
        available: true,
        daysBefore,
        paidAmount: 3952,
        protection: false,
        protectionApplies: false,
        retainedProtectionFee: 0,
        refundPercent: percent,
        refundAmount: amount,
      });
    },
  );

  it.each([
    [false, "12:59:59", "13:00:00"],
    [true, "09:59:59", "10:00:00"],
  ] as const)("ends at booked local check-in, early=%s", (early, before, at) => {
    const ids = ["7ab82d8a-3546-5fe9-81a3-f483bf514b4b"];
    if (early) ids.push("95f5e7c4-7f6d-5ec7-b5e7-8f39e1ddc9bc");
    const saved = booking(true);
    Object.assign(saved.quote_snapshot, protectionDeadline("anlaggning-c96440", "15:00:00", ids));
    const instant = (time: string) => new Date(saved.checkin_date + "T" + time + "Z");
    expect(cancellationQuote(saved, terms, saved.checkin_date, instant(before))).toMatchObject({
      refundAmount: 3952,
      retainedProtectionFee: 399,
    });
    const tooLate = { available: false, reason: "too_late" };
    expect(cancellationQuote(saved, terms, saved.checkin_date, instant(at))).toEqual(tooLate);
    expect(
      cancellationQuote(
        { ...saved, stay_status: "checked_in" },
        terms,
        saved.checkin_date,
        instant(before),
      ),
    ).toEqual(tooLate);
    expect(protectionDeadline("other", "15:00", ids)).toEqual({});
    expect(protectionDeadline("anlaggning-c96440", "15:00", [])).toEqual({});
  });

  it("preserves the original policy snapshot even when an old add-on has the same ID", () => {
    const saved = booking(true, previous);
    const original = structuredClone(saved);
    for (const date of ["2027-07-04", "2027-07-07", "2027-07-09", "2027-07-10"]) {
      expect(cancellationQuote(saved, terms, date)).toEqual(
        cancellationQuote(saved, previous, date),
      );
    }
    expect(cancellationQuote(saved, terms, "2027-07-09")).toMatchObject({
      protection: false,
      refundAmount: 0,
      retainedProtectionFee: 0,
    });
    expect(saved).toEqual(original);
  });
});
