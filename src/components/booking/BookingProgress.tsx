import { Check } from "lucide-react";
import type { FormStep } from "../../../supabase/functions/_shared/booking-form";

/** Completed steps can be reopened; later steps wait for a valid selection. */
export function BookingProgress({
  steps,
  current,
  label,
  busy,
  onChange,
}: {
  steps: { id: FormStep; title: string }[];
  current: FormStep;
  label: string;
  busy: boolean;
  onChange: (step: FormStep) => void;
}) {
  const active = steps.findIndex((step) => step.id === current);
  return (
    <nav className="sb-booking-progress" aria-label={label}>
      <ol>
        {steps.map((step, index) => {
          const done = index < active;
          const selected = index === active;
          return (
            <li key={step.id}>
              <button
                type="button"
                className={`sb-booking-progress-step${selected ? " is-current" : ""}${done ? " is-complete" : ""}`}
                aria-current={selected ? "step" : undefined}
                aria-controls={`step-${step.id}`}
                disabled={busy || index > active}
                onClick={() => onChange(step.id)}
              >
                <span className="sb-booking-progress-number" aria-hidden="true">
                  {done ? <Check size={14} strokeWidth={2.5} /> : index + 1}
                </span>
                <span>{step.title}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
