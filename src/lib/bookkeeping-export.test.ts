import { describe, expect, it } from "vitest";
import { bookkeepingCsv, bookkeepingRows, type BookkeepingBooking } from "./bookkeeping-export";

const period = { from: "2026-10-31T23:00:00.000Z", to: "2026-11-30T23:00:00.000Z" }; // November, Swedish time
const snapshot = {
  nights: 2,
  subtotal: 3990,
  cleaningFee: 0,
  addons: [
    { name: "Frukost", quantity: 2, lineTotal: 836, vatRate: 12 },
    { name: "Ved", quantity: 1, lineTotal: 100, vatRate: 25 },
  ],
  grandTotal: 4926,
};
const booking = (patch: Partial<BookkeepingBooking> = {}): BookkeepingBooking => ({
  id: "b1",
  guest_name: "Anna Gäst",
  checkin_date: "2027-06-10",
  checkout_date: "2027-06-12",
  payment_method: "stripe",
  payment_status: "paid",
  payment_amount: 4926,
  payment_ref: "SB-1A2B3C",
  payment_paid_at: "2026-11-29T08:05:00.000Z",
  payment_refunded_at: null,
  quote_snapshot: snapshot,
  unit: { name: "Lugnets yta" },
  ...patch,
});

describe("bookkeeping export", () => {
  it("dates payments by receipt and splits VAT per rate", () => {
    const [row] = bookkeepingRows([booking()], period, 12);
    expect(row).toMatchObject({
      date: "2026-11-29",
      type: "payment",
      reference: "SB-1A2B3C",
      method: "Kort",
      amount: 4926,
      note: "",
      vat: { 25: { vat: 20, net: 80 }, 12: { vat: 517.07, net: 4308.93 }, 0: { vat: 0, net: 0 } },
    });
  });

  it("uses Swedish time for the period boundary", () => {
    // 00:30 on 1 December in Sweden belongs to December, not November.
    expect(
      bookkeepingRows([booking({ payment_paid_at: "2026-11-30T23:30:00.000Z" })], period, 12),
    ).toEqual([]);
    expect(
      bookkeepingRows([booking({ payment_paid_at: "2026-10-31T23:30:00.000Z" })], period, 12)[0]
        .date,
    ).toBe("2026-11-01");
  });

  it("books a refund as a negative row in the month it was completed", () => {
    const rows = bookkeepingRows(
      [
        booking({
          payment_status: "refunded",
          payment_paid_at: "2026-10-02T10:00:00.000Z",
          payment_refunded_at: "2026-11-03T10:00:00.000Z",
        }),
      ],
      period,
      12,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "refund", amount: -4926, vat: { 12: { vat: -517.07 } } });
  });

  it("flags a payment whose price snapshot no longer matches instead of guessing VAT", () => {
    const [row] = bookkeepingRows(
      [booking({ payment_amount: 5200, payment_method: "swish" })],
      period,
      12,
    );
    expect(row.vat).toBeNull();
    expect(row.method).toBe("Swish");
    expect(row.note).toMatch(/Momsunderlag saknas/);
  });

  it("ignores bookings without a card or Swish payment", () => {
    expect(
      bookkeepingRows(
        [
          booking({ payment_method: "none" }),
          booking({ payment_status: "pending" }),
          booking({ payment_amount: 0 }),
        ],
        period,
        12,
      ),
    ).toEqual([]);
  });

  it("writes a semicolon CSV with decimal commas, plain negative amounts and totals", () => {
    const csv = bookkeepingCsv(
      bookkeepingRows(
        [
          booking(),
          booking({
            id: "b2",
            payment_ref: "SB-REF2",
            guest_name: "=HYPERLINK()",
            payment_status: "refunded",
            payment_refunded_at: "2026-11-20T10:00:00.000Z",
          }),
        ],
        period,
        12,
      ),
    );
    const lines = csv.split("\n");
    expect(lines[0]).toBe(
      "Datum;Typ;Kvittonr;Gäst;Boende;Ankomst;Avresa;Betalsätt;Belopp inkl. moms;Moms 25 %;Moms 12 %;Underlag 25 %;Underlag 12 %;Underlag 0 %;Anmärkning",
    );
    // Sorted by date: the refund on 20 November comes before both payments on the 29th.
    expect(lines[1]).toBe(
      "2026-11-20;Återbetalning;SB-REF2;'=HYPERLINK();Lugnets yta;2027-06-10;2027-06-12;Kort;-4926,00;-20,00;-517,07;-80,00;-4308,93;0,00;",
    );
    expect(lines[2]).toBe(
      "2026-11-29;Betalning;SB-1A2B3C;Anna Gäst;Lugnets yta;2027-06-10;2027-06-12;Kort;4926,00;20,00;517,07;80,00;4308,93;0,00;",
    );
    expect(lines).toHaveLength(5);
    expect(lines.at(-1)).toBe("Summa;;;;;;;;4926,00;20,00;517,07;80,00;4308,93;0,00;");
  });
});
