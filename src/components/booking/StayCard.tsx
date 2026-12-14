import { BedDouble, Check, Users, ArrowRight } from "lucide-react";
import { UnitDetails, type StayContent } from "@/components/UnitDetails";
import { bookingExtraStrings } from "@/lib/booking-extra-i18n";
import { flowStrings } from "@/lib/booking-flow-i18n";
import type { Lang } from "@/lib/boka-i18n";
import type { EngineUnit } from "@/lib/booking-offer";
import {
  unitDisplayImages,
  unitAmenityLabel,
} from "../../../supabase/functions/_shared/unit-content";
import "./stay-card.css";

type Stay = StayContent & Pick<EngineUnit, "maxGuests" | "bedDescription" | "sizeSqm">;
export function StayCard({
  unit,
  lang,
  price,
  caption,
  included,
  selected,
  shared = [],
  onChoose,
}: {
  unit: Stay;
  lang: Lang;
  price: string;
  caption: string;
  included?: string;
  selected: boolean;
  shared?: string[];
  onChoose: () => void;
}) {
  const x = bookingExtraStrings(lang);
  const f = flowStrings(lang);
  const specs = unit.amenities?.filter((a) => !shared.includes(a)).slice(0, 3) ?? [];
  const hasMedia = unitDisplayImages(unit).length > 0;
  return (
    <article
      className={"sb-tent-card" + (selected ? " is-selected" : "") + (hasMedia ? " has-media" : "")}
    >
      <UnitDetails unit={unit} lang={lang} action={{ label: f.choose, price, select: onChoose }}>
        {(details) => (
          <div className="sb-tent-body">
            <div>
              <div className="sb-tent-top">
                <h3>{unit.name}</h3>
                <span>
                  <Users size={15} aria-hidden="true" />
                  {x.sleeps(unit.maxGuests)}
                </span>
              </div>
              {unit.description && <p className="sb-tent-copy">{unit.description}</p>}
            </div>
            <div className="sb-tent-specs">
              {unit.bedDescription || unit.sizeSqm ? (
                <div>
                  {unit.bedDescription && (
                    <span>
                      <BedDouble size={17} aria-hidden="true" />
                      {unit.bedDescription}
                    </span>
                  )}
                  {unit.sizeSqm ? <span>{x.size(unit.sizeSqm)}</span> : null}
                </div>
              ) : null}
              {specs.length > 0 && (
                <div>
                  {specs.map((a) => (
                    <span key={a}>
                      <Check size={14} aria-hidden="true" />
                      {unitAmenityLabel(a, lang)}
                    </span>
                  ))}
                </div>
              )}
              {details}
            </div>
            <div className="sb-tent-footer">
              <div>
                <strong>{price}</strong>
                <small>{caption}</small>
                {included && <small>{included}</small>}
              </div>
              <button
                type="button"
                className="sb-tent-select"
                aria-label={f.choose + ": " + unit.name}
                onClick={onChoose}
              >
                {selected ? (
                  <>
                    <Check size={16} aria-hidden="true" />
                    {f.chosen}
                  </>
                ) : (
                  <>
                    {f.choose}
                    <ArrowRight size={16} aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </UnitDetails>
    </article>
  );
}
