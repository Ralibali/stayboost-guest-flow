import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link, useHydrated, useLocation } from "@tanstack/react-router";
import { ANALYTICS_CTAS, ANALYTICS_SURFACES, trackCtaClicked } from "@/lib/analytics";
import {
  demoScenarioResult,
  readDemoScenario,
  scenarioRanges,
  type DemoScenario,
} from "@/lib/demo-scenario";

const kr = (value: number) => value.toLocaleString("sv-SE", { maximumFractionDigits: 0 });

export function RevenueCalculator() {
  const ready = useHydrated();
  const saved = useLocation({ select: (location) => location.state.hostScenario });
  const initial = ready ? readDemoScenario(saved) : null;
  return <Calculator key={JSON.stringify(initial)} initial={initial} ready={ready} />;
}

function Calculator({ initial, ready }: { initial: DemoScenario | null; ready: boolean }) {
  const [bookings, setBookings] = useState(initial?.bookings ?? 8);
  const [bookingValue, setBookingValue] = useState(initial?.bookingValue ?? 2500);
  const [commissionPercent, setCommissionPercent] = useState(initial?.commissionPercent ?? 15);
  const scenario = { bookings, bookingValue, commissionPercent };
  const result = demoScenarioResult(scenario);
  return (
    <section
      id="kalkyl"
      className="sales-section sales-calculator"
      aria-labelledby="calculator-heading"
    >
      <div className="sales-container">
        <div className="sales-section-heading">
          <p className="sales-kicker">Räkna med dina egna siffror</p>
          <h2 id="calculator-heading">
            Vad kan egna
            <br />
            bokningar betyda?
          </h2>
          <p>
            Flyttar du bokningar från en kanal med provision till din egen hemsida förändras
            kostnaden. Prova ditt eget scenario.
          </p>
        </div>
        <div className="sales-calculator-grid">
          <div className="sales-calculator-controls">
            <label className="sales-range-field" htmlFor="calc-bookings">
              <span>
                Bokningar som flyttas till din hemsida per månad <strong>{bookings} st</strong>
              </span>
              <input
                id="calc-bookings"
                type="range"
                {...scenarioRanges.bookings}
                disabled={!ready}
                value={bookings}
                onChange={(event) => setBookings(Number(event.target.value))}
              />
              <small>0–100 bokningar</small>
            </label>
            <label className="sales-range-field" htmlFor="calc-value">
              <span>
                Värde per bokning, exkl. moms <strong>{kr(bookingValue)} kr</strong>
              </span>
              <input
                id="calc-value"
                type="range"
                {...scenarioRanges.bookingValue}
                disabled={!ready}
                value={bookingValue}
                onChange={(event) => setBookingValue(Number(event.target.value))}
                aria-valuetext={`${kr(bookingValue)} kronor exklusive moms`}
              />
              <small>500–15 000 kr</small>
            </label>
            <label className="sales-range-field" htmlFor="calc-commission">
              <span>
                Provision till bokningskanalen <strong>{commissionPercent} %</strong>
              </span>
              <input
                id="calc-commission"
                type="range"
                {...scenarioRanges.commissionPercent}
                disabled={!ready}
                value={commissionPercent}
                onChange={(event) => setCommissionPercent(Number(event.target.value))}
                aria-valuetext={`${commissionPercent} procent`}
              />
              <small>Ange din faktiska provision</small>
            </label>
          </div>
          <div className="sales-calculator-result" aria-live="polite" aria-atomic="true">
            <p>I ditt räkneexempel, per månad</p>
            <strong>
              {kr(result.differenceBeforeOtherCosts)} <span>kr</span>
            </strong>
            <p>
              {bookings === 0
                ? "Utan flyttade bokningar blir skillnaden hela abonnemangskostnaden."
                : "Skillnad före övriga kostnader"}
            </p>
            <dl>
              <div>
                <dt>Undviken kanalprovision</dt>
                <dd>{kr(result.avoidedCommission)} kr</dd>
              </div>
              <div>
                <dt>StayBoost Bokningssystem</dt>
                <dd>−{kr(result.monthlyFee)} kr</dd>
              </div>
            </dl>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1">
              <Link
                to="/produkten/boka"
                state={{ hostScenario: scenario }}
                className="sales-button sales-button-small sales-button-lime"
                onClick={() =>
                  trackCtaClicked({
                    surface: ANALYTICS_SURFACES.LANDING,
                    cta: ANALYTICS_CTAS.DEMO,
                    location: "revenue_calculator",
                  })
                }
              >
                {ready ? "Prova demon med min kalkyl" : "Prova bokningsdemon"}
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <a className="inline-flex min-h-11 items-center text-sm underline" href="#pris">
                Se vad som ingår
              </a>
            </div>
            <p className="mt-2">
              {ready ? "Din kalkyl följer med. Gästen ser demopriser. " : ""}Inget bokas eller
              debiteras.
            </p>
          </div>
        </div>
        <p className="sales-calculator-disclaimer">
          Ett räkneexempel, ingen prognos eller garanti. Det förutsätter att angivet antal bokningar
          flyttas till din egen hemsida. Alla belopp är exklusive moms. Valfria sms, betalavgifter,
          marknadsföring och andra kostnader ingår inte. Använd samma beräkningsgrund som i ditt
          kanalavtal.
        </p>
      </div>
    </section>
  );
}
