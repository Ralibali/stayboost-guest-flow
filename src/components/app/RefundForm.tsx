import { RotateCcw } from "lucide-react";
import { useState } from "react";
import type { Booking } from "@/lib/supabase";

const fmtKr = (n: number) => `${Math.round(n).toLocaleString("sv-SE")} kr`;

/** Full or partial refund; the server fixes the amount before any money moves. */
export function RefundForm({
  booking,
  method,
  busy,
  onSubmit,
  onClose,
}: {
  booking: Booking;
  method: "stripe" | "swish";
  busy: boolean;
  onSubmit: (amount: number | null) => void;
  onClose: () => void;
}) {
  const full = booking.payment_amount ?? 0;
  const [amount, setAmount] = useState(full);
  // Partial amounts need the refund-amount column; until then only full refunds.
  const partialAllowed = Object.hasOwn(booking, "payment_refund_amount");
  const valid = Number.isInteger(amount) && amount >= 1 && amount <= full;
  return (
    <div className="w-full rounded-xl border border-black/[0.09] bg-white p-3.5 text-[12px]">
      <p className="font-bold">
        {method === "stripe" ? "Återbetala via Stripe" : "Starta Swish-återbetalning"} till{" "}
        {booking.guest_name ?? "gästen"}
      </p>
      {partialAllowed && (
        <label className="mt-2 flex flex-wrap items-center gap-2">
          Belopp
          <input
            type="number"
            min={1}
            max={full}
            value={Number.isFinite(amount) ? amount : ""}
            onChange={(event) => setAmount(event.target.valueAsNumber)}
            className="inp !w-28"
            aria-label="Belopp att återbetala"
          />
          kr av {fmtKr(full)}
        </label>
      )}
      <p className="mt-2 text-[11px] text-[color:var(--ink)]/55">
        {method === "stripe"
          ? "Pengarna skickas tillbaka automatiskt till gästens kort. En bokning kan återbetalas en gång."
          : "Status blir ”återbetalning krävs” tills du har swishat tillbaka beloppet och bekräftat det."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          disabled={!valid || busy}
          onClick={() => onSubmit(amount === full ? null : amount)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-red-700 px-3.5 py-2 text-[11px] font-bold text-white hover:bg-red-800 disabled:opacity-50"
        >
          <RotateCcw size={13} /> {method === "stripe" ? "Återbetala" : "Starta återbetalning av"}{" "}
          {valid ? fmtKr(amount) : ""}
        </button>
        <button
          disabled={busy}
          onClick={onClose}
          className="rounded-xl border border-black/[0.09] bg-white px-3.5 py-2 text-[11px] font-bold text-[color:var(--ink)]/65"
        >
          Avbryt
        </button>
      </div>
    </div>
  );
}
