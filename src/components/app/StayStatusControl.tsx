import { Check, Loader2, LogIn, LogOut } from "lucide-react";
import { useRef, useState } from "react";
import { STAY_STATUS, type StayStatus } from "@/lib/booking-admin";
import { nextStayStep, setStayStatus } from "@/lib/booking-details";
import { supabase, type Booking } from "@/lib/supabase";

const ORDER: StayStatus[] = ["expected", "checked_in", "checked_out", "no_show"];

/**
 * Confirm each change of arrival status: a large button for the step that fits today
 * (check in on arrival, check out when staying) and all four states beside it
 * for corrections. Cancelled bookings cannot change.
 */
export function StayStatusControl({
  booking,
  today,
  compact = false,
  onChanged,
  onError,
}: {
  booking: Booking;
  today: string;
  /** Only the big button, for rows in a list. */
  compact?: boolean;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const [busy, setBusy] = useState<StayStatus | null>(null);
  const lock = useRef(false);
  const current = booking.stay_status ?? "expected";
  const step = nextStayStep(booking, today);
  const cancelled = booking.status !== "confirmed";

  const set = async (status: StayStatus) => {
    if (lock.current || status === current || cancelled || !supabase) return;
    if (
      !window.confirm(
        "Ändra ankomststatus från " + STAY_STATUS[current] + " till " + STAY_STATUS[status] + "?",
      )
    )
      return;
    lock.current = true;
    setBusy(status);
    onError(null);
    try {
      const failure = await setStayStatus(supabase, booking, status);
      if (failure) onError(failure);
      else onChanged();
    } catch {
      onError("Ingen kontakt med servern. Läs in bokningen igen innan du försöker på nytt.");
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };

  const primary = step ? (
    <button
      type="button"
      onClick={() => set(step.status)}
      disabled={busy !== null}
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-forest px-4 text-[13px] font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
    >
      {busy === step.status ? (
        <Loader2 size={15} className="animate-spin" />
      ) : step.status === "checked_in" ? (
        <LogIn size={15} />
      ) : (
        <LogOut size={15} />
      )}
      {step.label}
    </button>
  ) : null;

  if (compact) return primary;

  return (
    <div className="space-y-2.5">
      {primary}
      <div
        role="radiogroup"
        aria-label="Ankomststatus"
        className="grid grid-cols-2 gap-1 rounded-xl bg-[#eef1ec] p-1 sm:grid-cols-4"
      >
        {ORDER.map((status) => {
          const active = status === current;
          return (
            <button
              key={status}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={cancelled || busy !== null}
              onClick={() => set(status)}
              className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-[12px] font-bold transition disabled:cursor-not-allowed ${
                active
                  ? "bg-white text-[#173c2b] shadow-sm"
                  : "text-[color:var(--ink)]/50 hover:text-[color:var(--ink)]/80"
              } ${cancelled ? "opacity-50" : ""}`}
            >
              {busy === status ? (
                <Loader2 size={12} className="animate-spin" />
              ) : active ? (
                <Check size={12} strokeWidth={3} />
              ) : null}
              {STAY_STATUS[status]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
