import { describe, expect, it } from "vitest";
import {
  buildReceipt,
  includedVat,
  receiptSeller,
  suggestedVatNumber,
  vatGroups,
  type ReceiptBooking,
} from "../../supabase/functions/_shared/receipt";

const property = {
  legal_name: "Aurora Media AB",
  org_number: "559272-0220",
  vat_number: "SE559272022001",
  legal_address: "Slussvägen 1, 590 00 Ljungsbro",
  accommodation_vat_rate: 12,
};

const snapshot = {
  version: 1,
  nights: 2,
  subtotal: 3990,
  cleaningFee: 0,
  total: 3990,
  addons: [
    { name: "Frukost", quantity: 2, lineTotal: 836, vatRate: 12 },
    { name: "Ved", quantity: 1, lineTotal: 100, vatRate: null },
  ],
  addonsTotal: 936,
  grandTotal: 4926,
};

const booking = (patch: Partial<ReceiptBooking> = {}): ReceiptBooking => ({
  guest_name: "Anna Gäst",
  checkin_date: "2027-06-10",
  checkout_date: "2027-06-12",
  created_at: "2026-11-29T08:00:00.000Z",
  payment_method: "stripe",
  payment_status: "paid",
  payment_amount: 4926,
  payment_ref: "SB-1A2B3C",
  payment_paid_at: "2026-11-29T08:05:00.000Z",
  payment_refunded_at: null,
  quote_snapshot: snapshot,
  ...patch,
});

describe("guest receipts", () => {
  it("breaks out VAT per rate from VAT-inclusive prices", () => {
    expect(includedVat(4826, 12)).toBe(517.07);
    expect(includedVat(100, 25)).toBe(20);
    expect(includedVat(500, 0)).toBe(0);
    expect(
      vatGroups([
        { amount: 3990, vatRate: 12 },
        { amount: 836, vatRate: 12 },
        { amount: 100, vatRate: 25 },
      ]),
    ).toEqual([
      { rate: 25, gross: 100, vat: 20, net: 80 },
      { rate: 12, gross: 4826, vat: 517.07, net: 4308.93 },
    ]);
  });

  it("builds a receipt that accounts for exactly the amount paid", () => {
    const receipt = buildReceipt({ booking: booking(), unitName: "Lugnets yta", property });
    expect(receipt).toMatchObject({
      number: "SB-1A2B3C",
      paidAt: "2026-11-29T08:05:00.000Z",
      method: "stripe",
      seller: {
        legalName: "Aurora Media AB",
        orgNumber: "559272-0220",
        vatNumber: "SE559272022001",
      },
      buyerName: "Anna Gäst",
      unitName: "Lugnets yta",
      total: 4926,
      refund: null,
      lines: [
        { kind: "accommodation", nights: 2, amount: 3990, vatRate: 12 },
        { kind: "addon", name: "Frukost", quantity: 2, amount: 836, vatRate: 12 },
        // An add-on without a stated rate uses the standard rate.
        { kind: "addon", name: "Ved", quantity: 1, amount: 100, vatRate: 25 },
      ],
    });
    expect(receipt!.vat.reduce((sum, group) => sum + group.gross, 0)).toBe(4926);
  });

  it("includes a cleaning fee as accommodation", () => {
    const receipt = buildReceipt({
      booking: booking({
        payment_amount: 4426,
        quote_snapshot: {
          nights: 1,
          subtotal: 3990,
          cleaningFee: 436,
          addons: [],
          grandTotal: 4426,
        },
      }),
      unitName: null,
      property,
    });
    expect(receipt?.lines).toEqual([
      { kind: "accommodation", nights: 1, amount: 3990, vatRate: 12 },
      { kind: "cleaning", amount: 436, vatRate: 12 },
    ]);
  });

  it("refuses a receipt whose lines would not match the payment", () => {
    for (const patch of [
      { payment_amount: 4000 },
      { quote_snapshot: { ...snapshot, grandTotal: 5000 } },
      {
        quote_snapshot: { ...snapshot, addons: [{ name: "Frukost", quantity: 0, lineTotal: 936 }] },
      },
      { quote_snapshot: null },
      { payment_status: "pending" },
      { payment_method: "none" },
      { payment_ref: null },
      { payment_amount: 0, quote_snapshot: { nights: 2, subtotal: 0, addons: [] } },
    ] as Partial<ReceiptBooking>[])
      expect(buildReceipt({ booking: booking(patch), unitName: null, property })).toBeNull();
  });

  it("needs complete seller details before issuing receipts", () => {
    expect(receiptSeller(property)).not.toBeNull();
    for (const patch of [
      { legal_name: " " },
      { org_number: "55927-0220" },
      { vat_number: null },
      { vat_number: "SE5592720220" },
    ])
      expect(
        buildReceipt({ booking: booking(), unitName: null, property: { ...property, ...patch } }),
      ).toBeNull();
    expect(receiptSeller({ ...property, vat_number: "se 5592 7202 2001" })?.vatNumber).toBe(
      "SE559272022001",
    );
  });

  it("marks a refunded payment on the receipt", () => {
    expect(
      buildReceipt({
        booking: booking({
          payment_status: "refunded",
          payment_refunded_at: "2026-12-01T10:00:00.000Z",
        }),
        unitName: null,
        property,
      })?.refund,
    ).toEqual({ status: "refunded", at: "2026-12-01T10:00:00.000Z", amount: 4926 });
    expect(
      buildReceipt({
        booking: booking({ payment_status: "refund_pending" }),
        unitName: null,
        property,
      })?.refund,
    ).toEqual({ status: "pending", at: null, amount: 4926 });
  });

  it("shows a partial refund as the amount actually returned", () => {
    expect(
      buildReceipt({
        booking: booking({
          payment_status: "refunded",
          payment_refunded_at: "2026-12-01T10:00:00.000Z",
          payment_refund_amount: 2463,
        }),
        unitName: null,
        property,
      })?.refund,
    ).toEqual({ status: "refunded", at: "2026-12-01T10:00:00.000Z", amount: 2463 });
    // A stored amount that is not below the payment means the whole payment.
    expect(
      buildReceipt({
        booking: booking({ payment_status: "refund_pending", payment_refund_amount: 4926 }),
        unitName: null,
        property,
      })?.refund?.amount,
    ).toBe(4926);
  });

  it("suggests the VAT number from the organisation number", () => {
    expect(suggestedVatNumber("559272-0220")).toBe("SE559272022001");
    expect(suggestedVatNumber("12345")).toBeNull();
  });
});
