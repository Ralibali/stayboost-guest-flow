import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { bookkeepingCsv, bookkeepingRows, type BookkeepingBooking } from "@/lib/bookkeeping-export";
import { accounts, defaultAccounts, bookkeepingSie, type Accounts } from "@/lib/bookkeeping-sie";
import { fetchAllRows } from "@/lib/operator-bookings";
import { propertyDay, propertyMidnight, propertyMonth } from "@/lib/property-dates";
import { supabase, type Property } from "@/lib/supabase";

// Every column, so the export also works before newer columns (such as a
// partial refund amount) exist in the database.
const COLUMNS = "*, unit:units(name)";

/** Monthly payments and refunds with VAT per rate, as a CSV for the bookkeeping. */
export function BookkeepingExport({ property }: { property: Property }) {
  return <MonthlyExport key={property.id} property={property} />;
}

function MonthlyExport({ property }: { property: Property }) {
  const [mapping, setMapping] = useState<Accounts>({ ...defaultAccounts });
  const months = useMemo(() => Array.from({ length: 13 }, (_, index) => propertyMonth(-index)), []);
  // The previous month is the one that is normally being booked.
  const [index, setIndex] = useState(1);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = async (format: "csv" | "si") => {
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
      const blob =
        format === "si"
          ? new Blob([bookkeepingSie(rows, property.name, mapping, propertyDay(new Date()))], {
              type: "application/octet-stream",
            })
          : new Blob(["\uFEFF" + bookkeepingCsv(rows)], {
              type: "text/csv;charset=utf-8",
            });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bokforing-${month.monthStart.slice(0, 7)}.${format}`;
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
        moms per sats. Välj SIE 4i för import i Fortnox eller CSV för att granska underlaget. Stäm
        av kortfordringar mot Stripes avgifter och utbetalningar separat.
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
          onClick={() => download("csv")}
          disabled={busy}
          className="btn-primary inline-flex items-center gap-2 !rounded-xl !px-4 !py-2.5 text-[13px] disabled:opacity-50"
        >
          <Download size={14} /> {busy ? "Skapar fil…" : "Ladda ner CSV"}
        </button>
        <button
          onClick={() => download("si")}
          disabled={busy}
          className="btn-primary !rounded-xl !px-4 !py-2.5 text-[13px]"
        >
          Ladda ner SIE för Fortnox
        </button>
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer">Konton för SIE-exporten</summary>
        <p className="my-2">
          Kontrollera förslagen mot företagets kontoplan före import. Importera varje period en
          gång.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(accounts) as (keyof Accounts)[]).map((key) => (
            <label key={key}>
              {accounts[key][0]}
              <input
                className="inp"
                inputMode="numeric"
                maxLength={4}
                value={mapping[key]}
                onChange={(event) => setMapping({ ...mapping, [key]: event.target.value })}
              />
            </label>
          ))}
        </div>
      </details>
      {result && <p className="mt-3 text-[13px] text-[color:var(--ink)]/60">{result}</p>}
      {error && (
        <p role="alert" className="mt-3 text-[13px] text-red-700">
          Kunde inte skapa exporten: {error}
        </p>
      )}
    </section>
  );
}
