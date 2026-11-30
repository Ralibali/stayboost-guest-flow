// Receipts for paid direct bookings, built from the price snapshot stored at
// booking time. Shared by the guest page, the owner's bookkeeping export and tests.
// Prices in StayBoost include VAT; VAT is broken out per rate, rounded to öre.
//
// A receipt is only produced when the snapshot accounts for exactly the amount
// paid and the seller's legal details are complete. Anything else returns null,
// so a guest never receives a receipt with wrong amounts.

import { isVatRate, type VatRate } from "./addon-content.ts";

export const DEFAULT_ADDON_VAT_RATE: VatRate = 25;

export type ReceiptSeller = {
  legalName: string;
  orgNumber: string;
  vatNumber: string;
  address: string | null;
};

export type ReceiptLine =
  | { kind: "accommodation"; nights: number; amount: number; vatRate: VatRate }
  | { kind: "cleaning"; amount: number; vatRate: VatRate }
  | { kind: "addon"; name: string; quantity: number; amount: number; vatRate: VatRate }
  /** A discount code off the accommodation price; amount is negative. */
  | { kind: "discount"; code: string; amount: number; vatRate: VatRate };

export type ReceiptVatGroup = { rate: VatRate; gross: number; vat: number; net: number };

export type Receipt = {
  number: string;
  paidAt: string;
  method: "stripe" | "swish";
  seller: ReceiptSeller;
  buyerName: string | null;
  unitName: string | null;
  checkin: string;
  checkout: string;
  lines: ReceiptLine[];
  vat: ReceiptVatGroup[];
  total: number;
  /** amount: whole SEK returned, which can be part of the total. */
  refund: { status: "pending" | "refunded"; at: string | null; amount: number } | null;
};

export type ReceiptBooking = {
  guest_name: string | null;
  checkin_date: string;
  checkout_date: string;
  created_at?: string | null;
  payment_method: string | null;
  payment_status: string | null;
  payment_amount: number | null;
  payment_ref: string | null;
  payment_paid_at: string | null;
  payment_refunded_at?: string | null;
  payment_refund_amount?: number | null;
  quote_snapshot: unknown;
};

export type ReceiptProperty = {
  legal_name?: string | null;
  org_number?: string | null;
  vat_number?: string | null;
  legal_address?: string | null;
  accommodation_vat_rate?: number | null;
};

const ORG_NUMBER = /^\d{6}-?\d{4}$/;
const VAT_NUMBER = /^SE\d{12}$/;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function wholeKronor(value: unknown): number | null {
  return Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The seller block, or null while the owner has not completed it. */
export function receiptSeller(property: ReceiptProperty): ReceiptSeller | null {
  const legalName = text(property.legal_name);
  const orgNumber = text(property.org_number);
  const vatNumber = text(property.vat_number)?.replace(/\s/g, "").toUpperCase() ?? null;
  if (!legalName || !orgNumber || !ORG_NUMBER.test(orgNumber)) return null;
  if (!vatNumber || !VAT_NUMBER.test(vatNumber)) return null;
  return { legalName, orgNumber, vatNumber, address: text(property.legal_address) };
}

/** Swedish VAT number derived from an organisation number (SE + ten digits + 01). */
export function suggestedVatNumber(orgNumber: string | null | undefined): string | null {
  const digits = (orgNumber ?? "").replace(/\D/g, "");
  return digits.length === 10 ? `SE${digits}01` : null;
}

/** VAT contained in a VAT-inclusive amount, rounded to öre. */
export function includedVat(gross: number, rate: VatRate): number {
  return Math.round((gross * rate * 100) / (100 + rate)) / 100;
}

export function vatGroups(lines: { amount: number; vatRate: VatRate }[]): ReceiptVatGroup[] {
  const byRate = new Map<VatRate, number>();
  for (const line of lines) byRate.set(line.vatRate, (byRate.get(line.vatRate) ?? 0) + line.amount);
  return [...byRate.entries()]
    .sort(([a], [b]) => b - a)
    .map(([rate, gross]) => {
      const vat = includedVat(gross, rate);
      return { rate, gross, vat, net: Math.round((gross - vat) * 100) / 100 };
    });
}

/** Lines from the booking-time price snapshot; null if it is incomplete. */
export function snapshotLines(
  snapshot: unknown,
  accommodationRate: VatRate,
): { lines: ReceiptLine[]; total: number } | null {
  const quote = record(snapshot);
  if (!quote) return null;
  const nights = Number(quote.nights);
  const subtotal = wholeKronor(quote.subtotal);
  const cleaning = quote.cleaningFee == null ? 0 : wholeKronor(quote.cleaningFee);
  if (!Number.isInteger(nights) || nights < 1 || subtotal === null || cleaning === null)
    return null;
  const lines: ReceiptLine[] = [
    { kind: "accommodation", nights, amount: subtotal, vatRate: accommodationRate },
  ];
  if (quote.discount != null) {
    // Off the accommodation price, so it carries the accommodation VAT rate.
    const discount = record(quote.discount);
    const code = text(discount?.code);
    const amount = wholeKronor(discount?.amount);
    if (!code || amount === null || amount > subtotal) return null;
    if (amount > 0)
      lines.push({ kind: "discount", code, amount: -amount, vatRate: accommodationRate });
  }
  if (cleaning > 0) lines.push({ kind: "cleaning", amount: cleaning, vatRate: accommodationRate });
  const addons = quote.addons == null ? [] : quote.addons;
  if (!Array.isArray(addons)) return null;
  for (const item of addons) {
    const addon = record(item);
    const name = text(addon?.name);
    const quantity = Number(addon?.quantity);
    const amount = wholeKronor(addon?.lineTotal);
    if (!addon || !name || !Number.isInteger(quantity) || quantity < 1 || amount === null)
      return null;
    lines.push({
      kind: "addon",
      name,
      quantity,
      amount,
      vatRate: isVatRate(addon.vatRate) ? addon.vatRate : DEFAULT_ADDON_VAT_RATE,
    });
  }
  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  const grandTotal = quote.grandTotal == null ? null : wholeKronor(quote.grandTotal);
  if (grandTotal !== null && grandTotal !== total) return null;
  return { lines, total };
}

/** A stored partial amount, or the whole payment. */
function refundedKronor(partial: number | null | undefined, paid: number): number {
  return typeof partial === "number" &&
    Number.isSafeInteger(partial) &&
    partial > 0 &&
    partial < paid
    ? partial
    : paid;
}

export function buildReceipt(input: {
  booking: ReceiptBooking;
  unitName: string | null;
  property: ReceiptProperty;
}): Receipt | null {
  const { booking, property } = input;
  const method = booking.payment_method;
  if (method !== "stripe" && method !== "swish") return null;
  const status = booking.payment_status;
  if (status !== "paid" && status !== "refund_pending" && status !== "refunded") return null;
  const number = text(booking.payment_ref);
  const paidAt = text(booking.payment_paid_at) ?? text(booking.created_at);
  const amount = wholeKronor(booking.payment_amount);
  if (!number || !paidAt || amount === null || amount === 0) return null;
  const seller = receiptSeller(property);
  if (!seller) return null;
  const rate = isVatRate(property.accommodation_vat_rate) ? property.accommodation_vat_rate : 12;
  const content = snapshotLines(booking.quote_snapshot, rate);
  // The snapshot must account for exactly what was paid, or no receipt is issued.
  if (!content || content.total !== amount) return null;
  return {
    number,
    paidAt,
    method,
    seller,
    buyerName: text(booking.guest_name),
    unitName: input.unitName,
    checkin: booking.checkin_date,
    checkout: booking.checkout_date,
    lines: content.lines,
    vat: vatGroups(content.lines),
    total: content.total,
    refund:
      status === "paid"
        ? null
        : {
            status: status === "refunded" ? "refunded" : "pending",
            at: text(booking.payment_refunded_at),
            amount: refundedKronor(booking.payment_refund_amount, amount),
          },
  };
}
