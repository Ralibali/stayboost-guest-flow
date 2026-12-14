import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { calculateDirectBookingScenario } from "@/lib/direct-booking-scenario";
import { amountForPlan } from "../../../supabase/functions/_shared/saas-stripe";

const kr = (value: number) => value.toLocaleString("sv-SE", { maximumFractionDigits: 0 });

export function RevenueCalculator() {
  const [bookings, setBookings] = useState(8);
  const [bookingValue, setBookingValue] = useState(2500);
  const [commissionPercent, setCommissionPercent] = useState(15);
  const result = calculateDirectBookingScenario({
    bookings,
    bookingValue,
    commissionPercent,
    monthlyFee: amountForPlan("booking", "month") / 100,
  });
  return (
    <section className="sales-section sales-calculator" aria-labelledby="calculator-heading">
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
                min="0"
                max="100"
                step="1"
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
                min="500"
                max="15000"
                step="100"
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
                min="0"
                max="30"
                step="1"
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
              {kr(bookings === 0 ? 0 : result.differenceBeforeOtherCosts)} <span>kr</span>
            </strong>
            <p>
              {bookings === 0
                ? "Undviken provision. Med abonnemang blir nettot −" +
                  kr(result.monthlyFee) +
                  " kr."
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
            <a href="#pris">
              Se vad som ingår <ArrowRight size={17} aria-hidden="true" />
            </a>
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
