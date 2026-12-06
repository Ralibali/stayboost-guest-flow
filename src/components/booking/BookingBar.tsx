import { Loader2 } from "lucide-react";
import { BOOKING_COLORS as C } from "@/lib/booking-theme";

export type BookingBarState = {
  /** What has been chosen, e.g. "12–15 juni · 3 nätter". */
  label: string;
  /** The total, or the lowest total before an accommodation is chosen. */
  total: string;
  /** The next step, e.g. "Visa lediga boenden" or "Till betalning". */
  action: string;
};

/**
 * The total and the next step at the bottom of a phone screen, so the guest
 * never has to scroll to find either. Hidden while the step's own button is
 * in view, and on wide screens where the summary sits beside the steps.
 */
export function BookingBar({
  bar,
  visible,
  busy,
  onAction,
}: {
  bar: BookingBarState | null;
  visible: boolean;
  busy?: boolean;
  onAction: () => void;
}) {
  const shown = Boolean(bar) && visible;
  return (
    <div
      inert={!shown}
      aria-hidden={!shown}
      className={`sb-mobile-bar fixed inset-x-0 bottom-0 z-40 border-t px-4 pt-3 shadow-[0_-12px_32px_rgba(23,35,29,0.08)] backdrop-blur-xl transition-transform duration-200 lg:hidden ${
        shown ? "translate-y-0" : "translate-y-full"
      }`}
      style={{
        borderColor: C.line,
        background: "rgba(255,255,255,0.96)",
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 12px)",
      }}
    >
      {bar ? (
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold" style={{ color: C.muted }}>
              {bar.label}
            </p>
            <p className="truncate font-[Fraunces] text-[20px] font-semibold leading-tight">
              {bar.total}
            </p>
          </div>
          <button
            type="button"
            onClick={onAction}
            disabled={busy}
            className="sb-primary-action flex min-h-12 max-w-[65%] items-center break-words gap-2 rounded-full px-5 text-[15px] font-bold text-white transition hover:opacity-90 disabled:opacity-50"
            style={{ background: C.forest }}
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : null}
            {bar.action}
          </button>
        </div>
      ) : null}
    </div>
  );
}
