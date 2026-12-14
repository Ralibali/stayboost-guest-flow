import { useState, useSyncExternalStore } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, MapPin } from "lucide-react";
import { ANALYTICS_CTAS, ANALYTICS_SURFACES, trackCtaClicked } from "@/lib/analytics";

import { BOOKING_UNITS } from "@/lib/booking-data";
import { previewExtras } from "@/lib/demo-preview";

// The landing page ships as static HTML. Do not offer controls before React
// can apply them. The real demo link remains usable even without JavaScript.
const subscribe = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

/** Local, labelled example. Never submits a booking or payment. */
export function BookingPreview() {
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady);
  const availableExtras = previewExtras.filter((extra) => extra.active);
  const [unit, setUnit] = useState(BOOKING_UNITS[0]);
  const [nights, setNights] = useState(2);
  const [extras, setExtras] = useState<string[]>([]);
  const total =
    nights * unit.basePrice +
    availableExtras.reduce((sum, extra) => sum + (extras.includes(extra.id) ? extra.price : 0), 0);
  const nightsText = nights === 1 ? "1 natt" : nights + " nätter";

  return (
    <section
      id="bokningsexempel"
      className="sales-booking-preview"
      aria-label="Interaktivt bokningsexempel för Bergs Slussar Glamping"
    >
      <div className="preview-bar">
        <span className="preview-url">
          <MapPin size={14} aria-hidden="true" /> Bergs Slussar Glamping
        </span>
        <span className="preview-tag" role="status">
          {ready ? "Bokningsexempel" : "Laddar val…"}
        </span>
      </div>
      <div className="preview-photo-wrap">
        <img src={unit.photo} alt={unit.name} width="640" height="400" fetchPriority="high" />
        <span className="preview-badge">{unit.name}</span>
        <span className="preview-cap-badge">Upp till {unit.capacity} gäster</span>
      </div>
      <div className="preview-body">
        <div className="mini-section">
          <div className="mini-label-row">
            <span className="mini-label">1. Välj tält</span>
            <span className="mini-sub">{unit.bedDescription}</span>
          </div>
          <div className="mini-tent-grid" role="group" aria-label="Välj tält">
            {BOOKING_UNITS.map((tent) => (
              <button
                key={tent.id}
                type="button"
                disabled={!ready}
                className="mini-tent-btn"
                aria-pressed={unit.id === tent.id}
                onClick={() => setUnit(tent)}
              >
                <span className="mini-tent-name">{tent.name}</span>
                <span className="mini-tent-meta">
                  {tent.basePrice.toLocaleString("sv-SE")} kr/natt
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="mini-section">
          <div className="mini-label-row">
            <span className="mini-label">2. Antal nätter</span>
            <span className="mini-sub">Slutstädning ingår</span>
          </div>
          <div className="mini-nights-grid" role="group" aria-label="Antal nätter">
            {[1, 2, 3].map((count) => (
              <button
                key={count}
                type="button"
                className="mini-night-btn"
                disabled={!ready}
                aria-pressed={nights === count}
                onClick={() => setNights(count)}
              >
                {count} {count === 1 ? "natt" : "nätter"}
              </button>
            ))}
          </div>
        </div>
        {availableExtras.length > 0 && (
          <div className="mini-section">
            <div className="mini-label-row">
              <span className="mini-label">3. Tillval</span>
              <span className="mini-sub">Valfritt</span>
            </div>
            <div className="mini-addons-row" role="group" aria-label="Tillval">
              {availableExtras.map((extra) => {
                const chosen = extras.includes(extra.id);
                return (
                  <button
                    key={extra.id}
                    type="button"
                    className="mini-addon-btn"
                    aria-pressed={chosen}
                    disabled={!ready}
                    onClick={() =>
                      setExtras((current) =>
                        current.includes(extra.id)
                          ? current.filter((id) => id !== extra.id)
                          : [...current, extra.id],
                      )
                    }
                  >
                    <span>{extra.name}</span>
                    <span className="mini-addon-price">+{extra.price} kr</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="preview-summary-box">
          <div className="preview-price-row" aria-live="polite" aria-atomic="true">
            <div>
              <span className="preview-price-label">Exempelpris</span>
              <p className="preview-price-detail">
                {unit.name} · {nightsText}
                {extras.length > 0 ? " · " + extras.length + " tillval" : ""}
              </p>
            </div>
            <strong className="preview-price-amount">{total.toLocaleString("sv-SE")} kr</strong>
          </div>
          <Link
            to="/produkten/boka"
            search={{
              tent: unit.id,
              nights,
              ...(extras.length ? { extras: extras.join(",") } : {}),
            }}
            className="sales-preview-cta"
            onClick={() =>
              trackCtaClicked({
                surface: ANALYTICS_SURFACES.LANDING,
                cta: ANALYTICS_CTAS.DEMO,
                location: "hero_booking_preview",
              })
            }
          >
            Prova med egna datum i demon <ArrowRight size={17} aria-hidden="true" />
          </Link>
          <div className="preview-disclaimer">
            <span className="preview-disclaimer-note">
              <Check size={15} aria-hidden="true" /> Dina val följer med till demon
            </span>
            <span>Inget bokas eller debiteras</span>
          </div>
        </div>
      </div>
    </section>
  );
}
