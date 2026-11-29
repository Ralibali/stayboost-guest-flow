import { csvCell } from "./booking-filters";
import { propertyDay } from "./property-dates";
import type { Booking } from "./supabase";
import { isVatRate, type VatRate } from "../../supabase/functions/_shared/addon-content";
import {
  includedVat,
  snapshotLines,
  vatGroups,
  type ReceiptVatGroup,
} from "../../supabase/functions/_shared/receipt";

// Payments and refunds for one period, with VAT per rate, for the owner's
// bookkeeping. A payment is dated by when it was received and a refund by when
// it was completed. VAT comes from the booking-time price snapshot and is only
// shown when that snapshot accounts for exactly the amount paid.

export type BookkeepingBooking = Pick<
  Booking,
  | "id"
  | "guest_name"
  | "checkin_date"
  | "checkout_date"
  | "payment_method"
  | "payment_status"
  | "payment_amount"
  | "payment_ref"
  | "payment_paid_at"
  | "payment_refunded_at"
  | "quote_snapshot"
> & { payment_refund_amount?: number | null; unit?: { name: string } | null };

export type BookkeepingRow = {
  date: string;
  type: "payment" | "refund";
  reference: string;
  guest: string;
  unit: string;
  checkin: string;
  checkout: string;
  method: "Kort" | "Swish";
  amount: number;
  vat: Record<VatRate, { vat: number; net: number }> | null;
  note: string;
};

const RATES: VatRate[] = [25, 12, 0];

const round2 = (value: number) => Math.round(value * 100) / 100;

function vatByRate(groups: ReceiptVatGroup[]): BookkeepingRow["vat"] {
  return Object.fromEntries(
    RATES.map((r) => {
      const group = groups.find((item) => item.rate === r);
      return [r, { vat: group?.vat ?? 0, net: group?.net ?? 0 }];
    }),
  ) as BookkeepingRow["vat"];
}

/**
 * A partial refund is spread over the VAT rates in proportion to what was
 * paid at each rate, to the öre, with any rounding öre on the largest group.
 */
export function scaledVatGroups(
  groups: ReceiptVatGroup[],
  amount: number,
  total: number,
): ReceiptVatGroup[] {
  if (!groups.length || total <= 0) return [];
  const ore = groups.map((group) => Math.round((group.gross * amount * 100) / total));
  const rest = Math.round(amount * 100) - ore.reduce((sum, value) => sum + value, 0);
  if (rest) {
    const largest = groups.reduce(
      (best, group, index) => (group.gross > groups[best].gross ? index : best),
      0,
    );
    ore[largest] += rest;
  }
  return groups.map((group, index) => {
    const gross = ore[index] / 100;
    const vat = includedVat(gross, group.rate);
    return { rate: group.rate, gross, vat, net: round2(gross - vat) };
  });
}

function inRange(instant: string | null, from: string, to: string) {
  if (!instant) return false;
  const time = Date.parse(instant);
  return Number.isFinite(time) && time >= Date.parse(from) && time < Date.parse(to);
}

export function bookkeepingRows(
  bookings: BookkeepingBooking[],
  period: { from: string; to: string },
  accommodationRate: number | null | undefined,
): BookkeepingRow[] {
  const rate: VatRate = isVatRate(accommodationRate) ? accommodationRate : 12;
  const rows: BookkeepingRow[] = [];
  for (const booking of bookings) {
    if (booking.payment_method !== "stripe" && booking.payment_method !== "swish") continue;
    const amount = booking.payment_amount;
    if (!Number.isSafeInteger(amount) || !amount) continue;
    const content = snapshotLines(booking.quote_snapshot, rate);
    const matches = content?.total === amount;
    const groups = matches ? vatGroups(content!.lines) : null;
    const vat = groups ? vatByRate(groups) : null;
    const partial =
      Number.isSafeInteger(booking.payment_refund_amount) &&
      booking.payment_refund_amount! > 0 &&
      booking.payment_refund_amount! < amount!;
    const refundAmount = partial ? booking.payment_refund_amount! : amount!;
    const base = {
      reference: booking.payment_ref ?? booking.id,
      guest: booking.guest_name ?? "",
      unit: booking.unit?.name ?? "",
      checkin: booking.checkin_date,
      checkout: booking.checkout_date,
      method: booking.payment_method === "stripe" ? ("Kort" as const) : ("Swish" as const),
      note: matches
        ? ""
        : "Momsunderlag saknas: bokningen har ändrats eller saknar prisunderlag. Kontrollera.",
    };
    const paid = ["paid", "refund_pending", "refunded"].includes(booking.payment_status);
    if (paid && inRange(booking.payment_paid_at, period.from, period.to))
      rows.push({
        ...base,
        date: propertyDay(new Date(booking.payment_paid_at!)),
        type: "payment",
        amount: amount!,
        vat,
      });
    if (
      booking.payment_status === "refunded" &&
      inRange(booking.payment_refunded_at, period.from, period.to)
    ) {
      const refunded = groups
        ? vatByRate(partial ? scaledVatGroups(groups, refundAmount, amount!) : groups)
        : null;
      rows.push({
        ...base,
        date: propertyDay(new Date(booking.payment_refunded_at!)),
        type: "refund",
        amount: -refundAmount,
        vat: refunded
          ? (Object.fromEntries(
              RATES.map((r) => [r, { vat: -refunded[r].vat, net: -refunded[r].net }]),
            ) as BookkeepingRow["vat"])
          : null,
        note:
          partial && refunded
            ? `Delåterbetalning av ${amount!.toLocaleString("sv-SE")} kr; momsen är fördelad i proportion till betalningen.`
            : base.note,
      });
    }
  }
  return rows.sort(
    (a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference),
  );
}

// Amounts are written with a decimal comma for Swedish spreadsheets. They are
// numbers, so they bypass the text-injection guard that would quote "-12,00".
class Amount {
  readonly value: number;
  constructor(value: number) {
    // -0 from a negated zero would print as "-0,00".
    this.value = value || 0;
  }
  toString() {
    return this.value
      .toLocaleString("sv-SE", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
        useGrouping: false,
      })
      .replace("\u2212", "-");
  }
}
const decimal = (value: number) => new Amount(value);
const cell = (value: unknown) => (value instanceof Amount ? String(value) : csvCell(value));

export function bookkeepingCsv(rows: BookkeepingRow[]): string {
  const header = [
    "Datum",
    "Typ",
    "Kvittonr",
    "Gäst",
    "Boende",
    "Ankomst",
    "Avresa",
    "Betalsätt",
    "Belopp inkl. moms",
    "Moms 25 %",
    "Moms 12 %",
    "Underlag 25 %",
    "Underlag 12 %",
    "Underlag 0 %",
    "Anmärkning",
  ];
  const lines = rows.map((row) => [
    row.date,
    row.type === "payment" ? "Betalning" : "Återbetalning",
    row.reference,
    row.guest,
    row.unit,
    row.checkin,
    row.checkout,
    row.method,
    decimal(row.amount),
    row.vat ? decimal(row.vat[25].vat) : "",
    row.vat ? decimal(row.vat[12].vat) : "",
    row.vat ? decimal(row.vat[25].net) : "",
    row.vat ? decimal(row.vat[12].net) : "",
    row.vat ? decimal(row.vat[0].net) : "",
    row.note,
  ]);
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const sum = (pick: (row: BookkeepingRow) => number) =>
    decimal(rows.reduce((acc, row) => acc + (row.vat ? pick(row) : 0), 0));
  const summary = [
    "Summa",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    decimal(total),
    sum((row) => row.vat![25].vat),
    sum((row) => row.vat![12].vat),
    sum((row) => row.vat![25].net),
    sum((row) => row.vat![12].net),
    sum((row) => row.vat![0].net),
    rows.some((row) => !row.vat) ? "Rader utan momsunderlag ingår inte i momssummorna." : "",
  ];
  return [header, ...lines, summary].map((line) => line.map(cell).join(";")).join("\n");
}
