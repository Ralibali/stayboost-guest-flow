import { describe, expect, it, vi } from "vitest";
import {
  bookingGroups,
  dialable,
  guestLinkMessage,
  mailHref,
  nextStayStep,
  partyText,
  paymentLabel,
  paymentSummary,
  priceBreakdown,
  setStayStatus,
  smsHref,
  stayMoment,
  swishReminder,
} from "./booking-details";
import type { Booking } from "./supabase";

const booking = (patch: Partial<Booking> = {}): Booking => ({
  id: "b1",
  property_id: "p1",
  unit_id: "u1",
  source: "direct",
  guest_name: "Anna Andersson",
  guest_email: "anna@example.se",
  guest_phone: "070-123 45 67",
  checkin_date: "2027-06-10",
  checkout_date: "2027-06-13",
  status: "confirmed",
  guest_token: "t",
  notes: null,
  internal_notes: null,
  stay_status: "expected",
  payment_status: "paid",
  payment_amount: 4710,
  payment_ref: "SB-ABC123",
  payment_method: "stripe",
  payment_expires_at: null,
  payment_paid_at: "2026-11-20T10:05:00Z",
  payment_refund_requested_at: null,
  payment_refunded_at: null,
  payment_expired_at: null,
  stripe_session_id: null,
  stripe_payment_intent_id: null,
  stripe_refund_id: null,
  addons_total: 567,
  guests: 4,
  adults: 2,
  children_ages: [5, 9],
  quote_snapshot: null,
  created_at: "2026-11-20T10:00:00Z",
  updated_at: "2026-11-20T10:05:00Z",
  ...patch,
});

const snapshot = {
  version: 1,
  nights: 3,
  nightly: [
    { date: "2027-06-10", price: 1295 },
    { date: "2027-06-11", price: 1490 },
    { date: "2027-06-12", price: 1295 },
  ],
  subtotal: 4409,
  adultSubtotal: 4080,
  childrenSubtotal: 329,
  childrenPriceBasis: "per_booking",
  cleaningFee: 0,
  addons: [
    { name: "Frukost", quantity: 1, priceType: "per_night", lineTotal: 567 },
    { name: "Ved", quantity: 2, priceType: "per_booking", lineTotal: 200 },
  ],
  discount: { code: "SOMMAR10", amount: 408 },
  grandTotal: 4768,
};

describe("one booking at a glance", () => {
  it("lists the prices the guest booked at", () => {
    const breakdown = priceBreakdown(snapshot)!;
    expect(breakdown.lines).toEqual([
      { kind: "stay", label: "3 nätter · vuxna", amount: 4080 },
      { kind: "children", label: "Barntillägg · per vistelse", amount: 329 },
      { kind: "addon", label: "Frukost × 1 · 3 nätter", amount: 567 },
      { kind: "addon", label: "Ved × 2", amount: 200 },
      { kind: "discount", label: "Rabattkod SOMMAR10", amount: -408 },
    ]);
    expect(breakdown.total).toBe(4768);
    expect(breakdown.nightly.map((night) => night.price)).toEqual([1295, 1490, 1295]);
    expect(
      priceBreakdown({ nights: 2, subtotal: 2990, cleaningFee: 300, grandTotal: 3290 })!.lines,
    ).toEqual([
      { kind: "stay", label: "2 nätter", amount: 2990 },
      { kind: "cleaning", label: "Städning", amount: 300 },
    ]);
    expect(priceBreakdown(null)).toBeNull();
    expect(priceBreakdown({ nights: 0, subtotal: 1 })).toBeNull();
  });

  it("says where the payment stands in plain words", () => {
    expect(paymentSummary(booking())).toMatchObject({
      tone: "green",
      title: "4 710 kr betalt med kort",
    });
    expect(
      paymentSummary(
        booking({
          payment_status: "pending",
          payment_method: "swish",
          payment_amount: 1495,
          payment_expires_at: "2026-11-30T13:32:00Z",
        }),
      ),
    ).toMatchObject({
      tone: "amber",
      title: "Väntar på Swish · 1 495 kr",
      detail: expect.stringContaining("ref SB-ABC123"),
    });
    expect(
      paymentSummary(booking({ payment_status: "refunded", payment_refund_amount: 2000 })).title,
    ).toBe("2 000 kr av 4 710 kr återbetalt");
    expect(
      paymentSummary(booking({ payment_status: "refund_pending", payment_method: "swish" })),
    ).toMatchObject({ tone: "red", title: "4 710 kr ska återbetalas via Swish" });
    expect(
      paymentSummary(booking({ source: "ical", payment_status: "none", payment_method: "none" }))
        .title,
    ).toBe("Betalas via bokningskanalen");
    expect(paymentLabel({ payment_method: "none", source: "manual" })).toBe("Manuell");
    expect(paymentLabel({ payment_method: "stripe", source: "direct" })).toBe("Kort");
  });

  it("describes the party with children's ages", () => {
    expect(partyText(booking())).toBe("2 vuxna · 2 barn (5 och 9 år)");
    expect(partyText(booking({ adults: 1, children_ages: [] }))).toBe("1 vuxen");
    expect(partyText(booking({ adults: null, children_ages: [], guests: 3 }))).toBe("3 gäster");
    expect(partyText(booking({ adults: null, children_ages: [], guests: null }))).toBe(
      "Antal gäster saknas",
    );
  });

  it("turns contact details into links a phone can use", () => {
    expect(dialable("070-123 45 67")).toBe("0701234567");
    expect(dialable("+46 (0)70-123 45 67")).toBe("+46701234567");
    expect(dialable("ring mig")).toBeNull();
    expect(smsHref("+46701234567", "Hej & välkommen")).toBe(
      "sms:+46701234567?&body=Hej%20%26%20v%C3%A4lkommen",
    );
    expect(mailHref("anna@example.se", "Din bokning")).toBe(
      "mailto:anna@example.se?subject=Din%20bokning",
    );
    expect(mailHref("inte en adress")).toBeNull();
    expect(guestLinkMessage(booking(), "Bergs Slussar Glamping", "https://x.se/g/t")).toBe(
      "Hej Anna! Här är din bokning hos Bergs Slussar Glamping med allt inför vistelsen: https://x.se/g/t",
    );
    expect(swishReminder(booking({ payment_amount: 1495 }), "123 123 45 67")).toBe(
      "Hej Anna! Din bokning väntar på betalning. Swisha 1 495 kr till 123 123 45 67 och märk betalningen SB-ABC123.",
    );
  });

  it("knows where the guest is today and what the next step is", () => {
    const today = "2027-06-10";
    expect(stayMoment(booking(), today)).toEqual({ label: "Ankommer idag", tone: "amber" });
    expect(stayMoment(booking({ stay_status: "checked_in" }), "2027-06-11")).toEqual({
      label: "Bor här nu",
      tone: "green",
    });
    expect(stayMoment(booking({ stay_status: "checked_in" }), "2027-06-13")).toEqual({
      label: "Reser idag",
      tone: "amber",
    });
    expect(stayMoment(booking({ stay_status: "checked_in" }), today)).toBeNull();
    expect(stayMoment(booking({ stay_status: "checked_out" }), "2027-06-13")).toBeNull();
    expect(stayMoment(booking({ status: "cancelled" }), today)).toBeNull();
    expect(nextStayStep(booking(), today)).toEqual({ status: "checked_in", label: "Checka in" });
    expect(nextStayStep(booking(), "2027-06-09")).toBeNull();
    // Just checked in: nothing to do until the day of departure.
    expect(nextStayStep(booking({ stay_status: "checked_in" }), today)).toBeNull();
    expect(nextStayStep(booking({ stay_status: "checked_in" }), "2027-06-12")).toBeNull();
    const checkOut = { status: "checked_out", label: "Checka ut" };
    expect(nextStayStep(booking({ stay_status: "checked_in" }), "2027-06-13")).toEqual(checkOut);
    // A forgotten check-out is still offered after the departure day.
    expect(nextStayStep(booking({ stay_status: "checked_in" }), "2027-06-15")).toEqual(checkOut);
    // A check-in that was never registered: offer check-out on departure day.
    expect(nextStayStep(booking(), "2027-06-13")).toEqual(checkOut);
    expect(nextStayStep(booking(), "2027-06-14")).toBeNull();
    expect(nextStayStep(booking({ stay_status: "checked_out" }), "2027-06-13")).toBeNull();
    expect(nextStayStep(booking({ status: "cancelled" }), today)).toBeNull();
  });

  it("groups coming stays as now, today, tomorrow and then per month", () => {
    const groups = bookingGroups(
      [
        { checkin_date: "2027-06-08" },
        { checkin_date: "2027-06-10" },
        { checkin_date: "2027-06-11" },
        { checkin_date: "2027-06-20" },
        { checkin_date: "2027-07-02" },
        { checkin_date: "2028-01-05" },
      ],
      "2027-06-10",
    );
    expect(groups.map((group) => [group.label, group.bookings.length])).toEqual([
      ["Pågår nu", 1],
      ["Idag", 1],
      ["Imorgon", 1],
      ["Juni", 1],
      ["Juli", 1],
      ["Januari 2028", 1],
    ]);
  });

  it("checks in with one tap and falls back on an older database", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    expect(await setStayStatus({ rpc }, booking(), "checked_in")).toBeNull();
    expect(rpc).toHaveBeenCalledWith("admin_set_stay_status", {
      p_booking_id: "b1",
      p_expected_updated_at: "2026-11-20T10:05:00Z",
      p_stay_status: "checked_in",
    });

    const stale = vi.fn().mockResolvedValue({ error: { message: "stale_booking" } });
    expect(await setStayStatus({ rpc: stale }, booking(), "checked_in")).toContain(
      "har ändrats sedan du öppnade den",
    );

    const older = vi
      .fn()
      .mockResolvedValueOnce({ error: { code: "PGRST202", message: "not found" } })
      .mockResolvedValueOnce({ error: null });
    expect(await setStayStatus({ rpc: older }, booking(), "checked_out")).toBeNull();
    expect(older).toHaveBeenLastCalledWith(
      "admin_update_booking",
      expect.objectContaining({ p_guest_name: "Anna Andersson", p_stay_status: "checked_out" }),
    );
    const nameless = vi.fn().mockResolvedValue({ error: { code: "PGRST202", message: "" } });
    expect(
      await setStayStatus({ rpc: nameless }, booking({ guest_name: null }), "checked_in"),
    ).toBe("Lägg till gästens namn under Ändra bokning först.");
  });
});
