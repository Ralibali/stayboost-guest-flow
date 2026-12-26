import { useId, useState } from "react";
import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";

const kronor = new Intl.NumberFormat("sv-SE");

export function SmsCostExample({ smsPrice }: { smsPrice: number }) {
  const [volume, setVolume] = useState("150");
  const hint = useId();
  const result = useId();
  const count = Number(volume);
  const valid = /^\d+$/.test(volume) && count <= 1_000_000;
  const monthlySms = count * smsPrice;
  const periods = [
    {
      label: "Per månad vid månadsbetalning",
      booking: amountForPlan("booking", "month") / 100 + monthlySms,
      all: amountForPlan("all", "month") / 100,
    },
    {
      label: "Per år vid årsbetalning",
      booking: amountForPlan("booking", "year") / 100 + monthlySms * 12,
      all: amountForPlan("all", "year") / 100,
    },
  ];

  return (
    <div className="mt-6 border-l-2 border-forest bg-card p-5 text-sm leading-6">
      <h3 className="mb-2 text-lg font-semibold leading-tight">Vad kostar StayBoost med sms?</h3>
      <p className="mb-4" id={hint}>
        I Bokningssystem är sms valfritt. Efter aktivering kostar varje levererat sms {smsPrice} kr.
        I Allt i ett ingår sms.
      </p>
      <label className="block font-semibold">
        Levererade sms per månad
        <input
          className="mt-1 block min-h-11 w-full rounded-md border border-forest bg-white px-3 text-base"
          type="text"
          inputMode="numeric"
          value={volume}
          onChange={(event) => setVolume(event.currentTarget.value)}
          aria-invalid={!valid}
          aria-describedby={valid ? hint : result}
        />
      </label>
      <div id={result} role="status" aria-atomic="true" className="mt-4">
        {valid ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {periods.map((period) => (
              <div key={period.label}>
                <p className="mb-1 font-semibold">{period.label}</p>
                <dl className="tabular-nums">
                  <div className="flex flex-wrap justify-between gap-x-2">
                    <dt>Bokningssystem</dt>
                    <dd>{kronor.format(period.booking)} kr</dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-x-2">
                    <dt>Allt i ett</dt>
                    <dd>{kronor.format(period.all)} kr</dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        ) : (
          <p>Ange ett heltal mellan 0 och 1 000 000 sms.</p>
        )}
      </div>
      <p className="mt-4 border-t border-line pt-3">
        Exemplet gäller nya avtal och samma antal sms varje månad. Bara abonnemang och sms ingår i
        beräkningen. Alla belopp är exklusive moms. Betalavgifter tillkommer.
      </p>
    </div>
  );
}
