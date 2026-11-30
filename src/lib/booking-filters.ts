// StayBoost: filter- och exporthjälpare för bokningsadmin.
// Ren TypeScript — enkel att enhetstesta utan Supabase.

import type { Booking } from "./supabase";
import { propertyDay } from "./property-dates";

export type BookingFilters = {
  search: string; // fritext mot namn/e-post/telefon/bokningsnummer/boende
  unitId: string; // "alla" eller unit-id
  status: "all" | "confirmed" | "cancelled";
  source: "all" | Booking["source"];
  payment: "all" | Booking["payment_status"];
  from: string; // YYYY-MM-DD eller ""
  to: string; // YYYY-MM-DD eller ""
};

export const emptyFilters: BookingFilters = {
  search: "",
  unitId: "alla",
  status: "all",
  source: "all",
  payment: "all",
  from: "",
  to: "",
};

/** Bokningar som matchar samtliga aktiva filter. Tomma filter ignoreras. */
export function filterBookings(bookings: Booking[], f: BookingFilters): Booking[] {
  const q = f.search.trim().toLowerCase();
  return bookings.filter((b) => {
    if (f.unitId !== "alla" && b.unit_id !== f.unitId) return false;
    if (f.status !== "all" && b.status !== f.status) return false;
    if (f.source !== "all" && b.source !== f.source) return false;
    if (f.payment !== "all" && b.payment_status !== f.payment) return false;
    if (f.from && b.checkout_date < f.from) return false;
    if (f.to && b.checkin_date > f.to) return false;
    if (q) {
      // The booking number as the glamping site and the operations feed show
      // it: SB- plus the first ten hex digits of the id, or the Sirvoy number.
      const feedRef = `sb-${b.id.replace(/-/g, "").slice(0, 10)}`;
      const hay =
        `${b.guest_name ?? ""} ${b.guest_email ?? ""} ${b.guest_phone ?? ""} ${b.payment_ref ?? ""} ${b.id} ${feedRef} ${b.external_id ?? ""} ${b.unit?.name ?? ""}`.toLowerCase();
      // Phone numbers match however they are written: 070-123 45 67 finds +46701234567.
      const digits = q.replace(/\D/g, "");
      const phone = (b.guest_phone ?? "").replace(/\D/g, "");
      const phoneMatch =
        digits.length >= 4 &&
        (phone.includes(digits) ||
          phone.replace(/^46/, "0").includes(digits) ||
          phone.includes(digits.replace(/^0/, "46")));
      if (!hay.includes(q) && !phoneMatch) return false;
    }
    return true;
  });
}

/** RFC 4180-kompatibel CSV-cell. */
export function csvCell(v: unknown): string {
  const raw = v == null ? "" : String(v);
  // Guest-controlled strings must remain text when Excel opens the export.
  // Numeric values retain their numeric representation, including negative amounts.
  const s = typeof v === "string" && /^[\s\uFEFF]*[=+@-]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Bygger CSV med semikolon (Excel-vänligt i sv-SE). */
export function bookingsToCsv(bookings: Booking[]): string {
  const header = [
    "Namn",
    "E-post",
    "Telefon",
    "Boende",
    "Incheckning",
    "Utcheckning",
    "Gäster",
    "Status",
    "Källa",
    "Betalstatus",
    "Belopp",
    "Betalref",
    "Skapad",
  ];
  const rows = bookings.map((b) => [
    b.guest_name ?? "",
    b.guest_email ?? "",
    b.guest_phone ?? "",
    b.unit?.name ?? "",
    b.checkin_date,
    b.checkout_date,
    b.guests ?? "",
    b.status,
    b.source,
    b.payment_status,
    b.payment_amount ?? "",
    b.payment_ref ?? "",
    b.created_at,
  ]);
  return [header, ...rows].map((r) => r.map(csvCell).join(";")).join("\n");
}

/** Filnamn med ISO-datum för nedladdning. */
export const csvFilename = (prefix = "bokningar") => `${prefix}-${propertyDay()}.csv`;
