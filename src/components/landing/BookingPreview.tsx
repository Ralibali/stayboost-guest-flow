import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, LockKeyhole } from "lucide-react";
import { ANALYTICS_CTAS, ANALYTICS_SURFACES, trackCtaClicked } from "@/lib/analytics";

import { BOOKING_UNITS } from "@/lib/booking-data";
import { ADDONS } from "@/lib/demo-data";

const EXTRAS = ADDONS.filter(
  (addon) => addon.id === "sen-utcheckning" || addon.id === "fika",
);

/** Local, labelled example. Never submits a booking or payment. */
export function BookingPreview() {
  const [unit, setUnit] = useState(BOOKING_UNITS[0]);
  const [nights, setNights] = useState(2);
  const [extras, setExtras] = useState<string[]>([]);
  const total =
    nights * unit.basePrice +
    EXTRAS.reduce((sum, extra) => sum + (extras.includes(extra.id) ? extra.price : 0), 0);
  return (
    <div className="sales-booking-preview" aria-label="Interaktivt bokningsexempel">
      <div className="sales-preview-browser">
        <span>
          <LockKeyhole size={12} aria-hidden="true" /> Bergs Slussar Glamping
        </span>
        <span className="sales-example-label">Exempelpriser</span>
      </div>
      <div className="sales-preview-photo">
        <img src={unit.photo} alt={unit.name} width="640" height="400" fetchPriority="high" />
        <div>
          <strong>{unit.name}</strong>
        </div>
      </div>
      <div className="sales-unit-picker" role="group" aria-label="Prova ett annat tält">
        {BOOKING_UNITS.map((tent) => (
          <button
            type="button"
            key={tent.id}
            aria-pressed={unit.id === tent.id}
            onClick={() => setUnit(tent)}
          >
            <img src={tent.photo} alt="" width="44" height="36" loading="lazy" />
            {tent.name}
          </button>
        ))}
      </div>
      <div className="sales-preview-body">
        <div className="sales-preview-stay">
          <div>
            <span>Upp till {unit.capacity} gäster</span>
            <strong>
              {unit.basePrice.toLocaleString("sv-SE")} kr <small>/ natt</small>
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
        <details className="sales-extra-toggle">
          <summary>Prova tillval{extras.length > 0 ? " (" + extras.length + ")" : ""}</summary>
          <fieldset className="sales-preview-extras">
            <legend className="sr-only">Välj tillval</legend>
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
                  <strong>{extra.name}</strong>
                  <small>{extra.description}</small>
                </span>
                <b>+{extra.price} kr</b>
              </label>
            ))}
          </fieldset>
        </details>
        <div className="sales-preview-total" aria-live="polite" aria-atomic="true">
          <span>
            Totalt i exemplet<small>Slutstädning ingår</small>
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
          Prova med egna datum <ArrowRight size={17} aria-hidden="true" />
        </Link>
        <p className="sales-preview-note">
          Exempel med grundpris. I demon styr valda datum priset.
        </p>
      </div>
    </div>
  );
}
