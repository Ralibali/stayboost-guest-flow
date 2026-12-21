import { Link, useHydrated, useLocation } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { demoScenarioResult, readDemoScenario } from "@/lib/demo-scenario";

const kr = (value: number) => value.toLocaleString("sv-SE") + " kr";

/** The owner's example sits outside BookingFlow, never in the guest's cart or receipt. */
export function DemoScenarioPanel() {
  const ready = useHydrated();
  const saved = useLocation({ select: (location) => location.state.hostScenario });
  const scenario = ready ? readDemoScenario(saved) : null;
  if (!scenario) return null;
  const { bookings, bookingValue, commissionPercent } = scenario;
  const {
    avoidedCommission,
    monthlyFee,
    differenceBeforeOtherCosts,
    perBooking,
    bookingsToCoverFee,
  } = demoScenarioResult(scenario);
  return (
    <details className="group mb-5 rounded-2xl border border-[color:var(--line)] bg-white text-sm text-[color:var(--ink)]">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 focus-visible:outline-2 sm:px-5">
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <span>
            <strong className="block">Din kalkyl som värd</strong>
            <span className="text-xs">
              {bookings} {bookings === 1 ? "bokning" : "bokningar"} × {kr(bookingValue)} ·{" "}
              {commissionPercent} % provision
            </span>
          </span>
          <span>
            <strong className="block tabular-nums">{kr(differenceBeforeOtherCosts)}/mån</strong>
            <span className="text-xs">Exkl. moms, före övriga kostnader</span>
          </span>
        </span>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
      </summary>
      <div className="space-y-2 border-t border-[color:var(--line)] px-4 py-3 leading-relaxed sm:px-5">
        <p>
          Om du flyttar {bookings} {bookings === 1 ? "bokning" : "bokningar"} per månad till din
          hemsida undviker du {kr(avoidedCommission)} i provision. Abonnemanget kostar{" "}
          {kr(monthlyFee)} per månad.
        </p>
        <p>
          {bookingsToCoverFee === null
            ? "Vid 0 % provision sparar du inget på kanalavgifter."
            : `Med ${kr(perBooking)} i undviken provision per bokning krävs ${bookingsToCoverFee} ${bookingsToCoverFee === 1 ? "flyttad bokning" : "flyttade bokningar"} per månad för att täcka abonnemanget.`}
        </p>
        <p className="text-xs">
          Räkneexempel exkl. moms. Betalavgifter, sms och marknadsföring ingår inte. Gästens
          demopriser nedan beror på datum, boende och tillval.
        </p>
        <Link
          to="/"
          hash="kalkyl"
          state={{ hostScenario: scenario }}
          className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
        >
          Ändra min kalkyl
        </Link>
      </div>
    </details>
  );
}
