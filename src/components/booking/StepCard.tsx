import { Check } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { BOOKING_COLORS as C } from "@/lib/booking-theme";

/**
 * One step of the booking. The step in progress is open; finished steps fold
 * to a line with what was chosen and a way back; later steps show what is next.
 */
export function StepCard({
  id,
  number,
  title,
  progress,
  state,
  summary,
  editLabel,
  editAria,
  onEdit,
  headingRef,
  children,
}: {
  id: string;
  number: number;
  title: string;
  /** "Steg 1 av 4", read before the title by screen readers. */
  progress?: string;
  state: "active" | "done" | "upcoming";
  summary?: ReactNode;
  editLabel?: string;
  editAria?: string;
  onEdit?: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
}) {
  if (state === "done")
    return (
      <section
        id={id}
        className="sb-step sb-step--done rounded-[22px] border bg-white px-4 py-3 sm:px-6"
        aria-labelledby={`${id}-heading`}
        style={{ borderColor: C.line }}
      >
        <div className="flex items-center gap-3">
          <span
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white"
            style={{ background: C.forest }}
            aria-hidden="true"
          >
            <Check size={15} strokeWidth={3} />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              id={`${id}-heading`}
              className="font-sans text-[13px] font-bold"
              style={{ color: C.muted }}
            >
              {progress ? <span className="sr-only">{progress}: </span> : null}
              {title}
            </h2>
            <div className="wrap-anywhere text-[14px] font-semibold leading-snug">
              {/* "3 nätter" and "2 vuxna" stay on one line. */}
              {typeof summary === "string" ? summary.replace(/(\d) /g, "$1\u00a0") : summary}
            </div>
          </div>
          {onEdit ? (
            <button
              type="button"
              onClick={onEdit}
              aria-label={editAria}
              className="min-h-11 shrink-0 rounded-full px-3 text-[13px] font-bold underline underline-offset-4"
              style={{ color: C.forest }}
            >
              {editLabel}
            </button>
          ) : null}
        </div>
      </section>
    );

  if (state === "upcoming")
    return (
      <section
        id={id}
        className="sb-step sb-step--upcoming rounded-[22px] border border-dashed px-4 py-3.5 sm:px-6"
        style={{ borderColor: C.line }}
      >
        <div className="flex items-center gap-3" style={{ color: C.muted }}>
          <span
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full border text-[12px] font-bold"
            style={{ borderColor: C.line }}
            aria-hidden="true"
          >
            {number}
          </span>
          <h2 className="font-sans text-[14px] font-bold">
            {progress ? <span className="sr-only">{progress}: </span> : null}
            {title}
          </h2>
        </div>
      </section>
    );

  return (
    <section
      id={id}
      className="sb-step sb-step--active rounded-[28px] border bg-white p-4 shadow-[0_18px_50px_rgba(23,35,29,0.06)] sm:p-7"
      aria-labelledby={`${id}-heading`}
      style={{ borderColor: C.line }}
    >
      <div className="flex items-center gap-3">
        <span
          className="sb-step-marker grid h-8 w-8 shrink-0 place-items-center rounded-full text-[12px] font-bold text-white"
          style={{ background: C.forest }}
          aria-hidden="true"
        >
          {number}
        </span>
        <h2
          ref={headingRef}
          id={`${id}-heading`}
          tabIndex={-1}
          className="sb-step-title font-[Fraunces] text-[22px] font-semibold leading-tight outline-none sm:text-[26px]"
        >
          {progress ? <span className="sr-only">{progress}: </span> : null}
          {title}
        </h2>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
