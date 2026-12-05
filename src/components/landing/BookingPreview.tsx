import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, LockKeyhole } from "lucide-react";
import { ANALYTICS_CTAS, ANALYTICS_SURFACES, trackCtaClicked } from "@/lib/analytics";

const EXTRAS = [
  { id: "late", label: "En lugnare morgon", detail: "Sen utcheckning", price: 300 },
  { id: "fika", label: "Fika för två", detail: "Redo när ni kommer", price: 180 },
] as const;

/** Local, labelled example. Never submits a booking or payment. */
export function BookingPreview() {
  const [nights, setNights] = useState(2);
  const [extras, setExtras] = useState<string[]>([]);
  const total =
    nights * 1200 +
    EXTRAS.reduce((sum, extra) => sum + (extras.includes(extra.id) ? extra.price : 0), 0);
  return (
    <div className="sales-booking-preview" aria-label="Interaktivt bokningsexempel">
      <div className="sales-preview-browser">
        <span>
          <LockKeyhole size={12} aria-hidden="true" /> Din egen hemsida
        </span>
        <span className="sales-example-label">Exempeldata</span>
      </div>
      <div className="sales-preview-photo">
        <img
          src="/hero-glamping.jpg"
          alt="Utsikt från ett glampingtält över vattnet i kvällsljus"
          width="1920"
          height="1280"
          fetchPriority="high"
        />
        <div>
          <span>En helg vid vattnet</span>
          <strong>Här börjar vistelsen.</strong>
        </div>
      </div>
      <div className="sales-preview-body">
        <div className="sales-preview-stay">
          <div>
            <span>Glampingtält · 2 gäster</span>
            <strong>
              1 200 kr <small>/ natt</small>
            </strong>
          </div>
          <label>
            <span className="sr-only">Antal nätter i bokningsexemplet</span>
            <select value={nights} onChange={(event) => setNights(Number(event.target.value))}>
              {[1, 2, 3].map((value) => (
                <option key={value} value={value}>
                  {value} {value === 1 ? "natt" : "nätter"}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="sales-preview-extras">
          <legend>Gör vistelsen lite mer din</legend>
          {EXTRAS.map((extra) => (
            <label key={extra.id} className={extras.includes(extra.id) ? "is-selected" : ""}>
              <input
                type="checkbox"
                checked={extras.includes(extra.id)}
                onChange={(event) =>
                  setExtras((current) =>
                    event.target.checked
                      ? [...current, extra.id]
                      : current.filter((id) => id !== extra.id),
                  )
                }
              />
              <span className="sales-preview-check" aria-hidden="true">
                {extras.includes(extra.id) && <Check size={13} />}
              </span>
              <span>
                <strong>{extra.label}</strong>
                <small>{extra.detail}</small>
              </span>
              <b>+{extra.price} kr</b>
            </label>
          ))}
        </fieldset>
        <div className="sales-preview-total" aria-live="polite" aria-atomic="true">
          <span>
            Totalt i exemplet<small>Boende och valda tillval</small>
          </span>
          <strong>{total.toLocaleString("sv-SE")} kr</strong>
        </div>
        <Link
          to="/produkten/boka"
          className="sales-preview-cta"
          onClick={() =>
            trackCtaClicked({
              surface: ANALYTICS_SURFACES.LANDING,
              cta: ANALYTICS_CTAS.DEMO,
              location: "hero_booking_preview",
            })
          }
        >
          Prova hela bokningen <ArrowRight size={17} aria-hidden="true" />
        </Link>
        <p className="sales-preview-note">
          Testa utan konto. Ingen riktig bokning eller betalning.
        </p>
      </div>
    </div>
  );
}
