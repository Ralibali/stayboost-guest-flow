import { ArrowDown } from "lucide-react";
import { UnitDetails } from "@/components/UnitDetails";
import type { Lang } from "@/lib/boka-i18n";
import type { EngineUnit } from "@/lib/booking-offer";
import { bookingExtraStrings } from "@/lib/booking-extra-i18n";
import { flowStrings } from "@/lib/booking-flow-i18n";
import {
  unitDisplayImages,
  unitAmenityLabel,
} from "../../../supabase/functions/_shared/unit-content";
import "./property-showcase.css";

const words = {
  sv: ["Våra boenden", "Se datum och pris", "Alla boenden"],
  en: ["Our accommodation", "Check dates and price", "All accommodation"],
  de: ["Unsere Unterkünfte", "Daten und Preis prüfen", "Alle Unterkünfte"],
  da: ["Vores overnatningssteder", "Se datoer og pris", "Alle overnatningssteder"],
  no: ["Våre overnattingssteder", "Se datoer og pris", "Alle overnattingssteder"],
};

export function PropertyShowcase({
  units,
  lang,
  preference,
  onSearch,
}: {
  units: EngineUnit[];
  lang: Lang;
  preference: string | null;
  onSearch: (preference: string | null, jump: boolean) => void;
}) {
  const unit =
    units.find((item) => item.id === preference) ??
    units.find((item) => unitDisplayImages(item).length) ??
    units[0];
  if (!unit) return null;
  const [title, dates, all] = words[lang];
  const x = bookingExtraStrings(lang);
  const f = flowStrings(lang);
  const hasImages = unitDisplayImages(unit).length > 0;
  return (
    <section className="sb-showcase" aria-label={title}>
      <div className="sb-showcase-nav">
        <h2>{title}</h2>
        {units.length > 1 && (
          <label>
            <span className="sr-only">{f.stepStay}</span>
            <select value={unit.id} onChange={(e) => onSearch(e.target.value, false)}>
              {units.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <article className={hasImages ? "sb-showcase-lead with-gallery" : "sb-showcase-lead"}>
        <UnitDetails key={unit.id} unit={unit} lang={lang}>
          {(details) => (
            <div className="sb-showcase-text">
              <div aria-live="polite">
                <h3>{unit.name}</h3>
                <p className="sb-showcase-facts">
                  {[
                    x.sleeps(unit.maxGuests),
                    unit.bedDescription,
                    unit.sizeSqm ? x.size(unit.sizeSqm) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {unit.description && <p className="sb-showcase-summary">{unit.description}</p>}
                {unit.amenities.length > 0 && (
                  <p>
                    {unit.amenities
                      .slice(0, 4)
                      .map((a) => unitAmenityLabel(a, lang))
                      .join(" · ")}
                  </p>
                )}
              </div>
              {details}
              <div className="sb-showcase-actions">
                <button
                  type="button"
                  className="sb-tent-select"
                  onClick={() => onSearch(unit.id, true)}
                  aria-label={dates + " · " + unit.name}
                >
                  {dates} <ArrowDown size={16} aria-hidden="true" />
                </button>
                {units.length > 1 && (
                  <button type="button" onClick={() => onSearch(null, true)}>
                    {all}
                  </button>
                )}
              </div>
            </div>
          )}
        </UnitDetails>
      </article>
    </section>
  );
}
