import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { bookkeepingCsv, bookkeepingRows, type BookkeepingBooking } from "@/lib/bookkeeping-export";
import { fetchAllRows } from "@/lib/operator-bookings";
import { propertyMidnight, propertyMonth } from "@/lib/property-dates";
import { supabase, type Property } from "@/lib/supabase";

const COLUMNS =
  "id, guest_name, checkin_date, checkout_date, payment_method, payment_status, payment_amount, payment_ref, payment_paid_at, payment_refunded_at, quote_snapshot, unit:units(name)";

/** Monthly payments and refunds with VAT per rate, as a CSV for the bookkeeping. */
export function BookkeepingExport({ property }: { property: Property }) {
  const months = useMemo(() => Array.from({ length: 13 }, (_, index) => propertyMonth(-index)), []);
  // The previous month is the one that is normally being booked.
  const [index, setIndex] = useState(1);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    if (!supabase || busy) return;
    const client = supabase;
    const month = months[index];
    const from = propertyMidnight(month.monthStart);
    const to = propertyMidnight(month.nextMonth);
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const query = (column: "payment_paid_at" | "payment_refunded_at") =>
        fetchAllRows<BookkeepingBooking>((start, end) =>
          client
            .from("bookings")
            .select(COLUMNS, { count: "exact" })
            .eq("property_id", property.id)
            .gte(column, from)
            .lt(column, to)
            .order("id")
            .range(start, end)
            .returns<BookkeepingBooking[]>(),
        );
      const [paid, refunded] = await Promise.all([
        query("payment_paid_at"),
        query("payment_refunded_at"),
      ]);
      const bookings = [...new Map([...paid, ...refunded].map((row) => [row.id, row])).values()];
      const rows = bookkeepingRows(bookings, { from, to }, property.accommodation_vat_rate);
      const blob = new Blob(["﻿" + bookkeepingCsv(rows)], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bokforing-${month.monthStart.slice(0, 7)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      const unmatched = rows.filter((row) => !row.vat).length;
      setResult(
        rows.length
          ? `${rows.length} rader för ${month.label}.${unmatched ? ` ${unmatched} saknar momsunderlag och är markerade i filen.` : ""}`
          : `Inga betalningar eller återbetalningar i ${month.label}.`,
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Exporten kunde inte skapas.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-[24px] border border-black/[0.07] bg-white p-5 sm:p-6">
      <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[color:var(--ink)]/35">
        Bokföring
      </p>
      <h2 className="mt-1 font-[Fraunces] text-[21px] font-semibold">Export till bokföringen</h2>
      <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-[color:var(--ink)]/55">
        Kort- och Swishbetalningar per betalningsdag och återbetalningar per återbetalningsdag, med
        moms per sats. Filen öppnas i Excel och kan läsas in i de flesta bokföringsprogram.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select
          value={index}
          onChange={(event) => setIndex(Number(event.target.value))}
          className="inp !w-auto"
          aria-label="Månad"
        >
          {months.map((month, position) => (
            <option key={month.monthStart} value={position}>
              {month.label}
            </option>
          ))}
        </select>
        <button
          onClick={download}
          disabled={busy}
          className="btn-primary inline-flex items-center gap-2 !rounded-xl !px-4 !py-2.5 text-[13px] disabled:opacity-50"
        >
          <Download size={14} /> {busy ? "Skapar fil…" : "Ladda ner CSV"}
        </button>
      </div>
      {result && <p className="mt-3 text-[13px] text-[color:var(--ink)]/60">{result}</p>}
      {error && (
        <p role="alert" className="mt-3 text-[13px] text-red-700">
          Kunde inte skapa exporten: {error}
        </p>
      )}
    </section>
  );
}
