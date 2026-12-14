import { Check } from "lucide-react";
import { StayCard } from "./StayCard";
import type { Lang } from "@/lib/boka-i18n";
import { bookingExtraStrings } from "@/lib/booking-extra-i18n";
import { flowStrings, type FlowStrings } from "@/lib/booking-flow-i18n";
import type { EngineUnit } from "@/lib/booking-offer";
import type { StaySuggestion } from "@/lib/booking-search";
import { BOOKING_COLORS as C, formatKr, formatRange } from "@/lib/booking-theme";
import type { OfferIssue, StayOffer } from "@/lib/stay-planner";
import {
  unitAmenityLabel,
  unitDisplayImages,
} from "../../../supabase/functions/_shared/unit-content";

function issueText(issue: OfferIssue, f: FlowStrings): string {
  switch (issue.kind) {
    case "booked":
      return f.issueBooked;
    case "closed":
      return f.issueClosed;
    case "no_arrival":
      return f.issueNoArrival;
    case "no_departure":
      return f.issueNoDeparture;
    case "min_stay":
      return f.issueMinStay(issue.minStay);
    case "capacity":
      return f.issueCapacity(issue.maxGuests);
    case "party":
      return f.issueParty;
    case "pricing":
      return f.issuePricing;
    case "too_long":
      return f.issueTooLong(issue.maxNights);
    default:
      return f.issueWindow;
  }
}

/** Dates do not help an accommodation the party does not fit in. */
const datesCanHelp = (issue: OfferIssue) => !["capacity", "party", "pricing"].includes(issue.kind);

/** The accommodations for the chosen dates: free ones first, then why the rest are not. */
export function StayOptions({
  offers,
  nights,
  guestsText,
  chosenId,
  lang,
  locale,
  onChoose,
  onAlternative,
}: {
  offers: StayOffer<EngineUnit>[];
  nights: number;
  guestsText: string;
  chosenId: string | null;
  lang: Lang;
  locale: string;
  onChoose: (unitId: string) => void;
  onAlternative: (stay: StaySuggestion) => void;
}) {
  const f = flowStrings(lang);
  const x = bookingExtraStrings(lang);
  const available = offers.filter(
    (offer): offer is Extract<StayOffer<EngineUnit>, { available: true }> => offer.available,
  );
  const unavailable = offers.filter(
    (offer): offer is Extract<StayOffer<EngineUnit>, { available: false }> => !offer.available,
  );

  // Only surface amenities explicitly listed for every available option.
  const shared =
    available.length > 1
      ? (available[0].unit.amenities ?? [])
          .filter((a) => available.every((o) => o.unit.amenities?.includes(a)))
          .slice(0, 4)
      : [];
  const commonTitle = {
    sv: "På alla boenden",
    en: "At every stay",
    de: "In allen Unterkünften",
    da: "På alle overnatningssteder",
    no: "På alle overnattingssteder",
  }[lang];
  return (
    <div className="@container">
      {available.length === 0 ? (
        <p
          className="rounded-2xl px-4 py-3 text-[14px] font-medium"
          style={{ background: "#FFF4E8", color: "#7A4A22" }}
        >
          {f.noStayForParty(guestsText)}
        </p>
      ) : null}
      {shared.length > 0 && (
        <div className="sb-tent-common">
          <strong>{commonTitle}</strong>
          {shared.map((a) => (
            <span key={a}>
              <Check size={15} aria-hidden="true" />
              {unitAmenityLabel(a, lang)}
            </span>
          ))}
        </div>
      )}
      <div className="sb-tent-list">
        {available.map(({ unit, quote }) => (
          <StayCard
            key={unit.id}
            unit={unit}
            lang={lang}
            shared={shared}
            selected={unit.id === chosenId}
            price={formatKr(quote.total, locale)}
            caption={x.nights(nights) + " · " + guestsText}
            included={quote.cleaningFee > 0 ? f.includesCleaning : undefined}
            onChoose={() => onChoose(unit.id)}
          />
        ))}
      </div>

      {unavailable.length > 0 ? (
        <div className="mt-7">
          <h3
            className="font-sans text-[12px] font-bold uppercase tracking-[0.14em]"
            style={{ color: C.muted }}
          >
            {f.notAvailable}
          </h3>
          <div className="mt-3 space-y-2.5">
            {unavailable.map(({ unit, issue, alternative }) => {
              const cover = unitDisplayImages(unit)[0];
              return (
                <article
                  key={unit.id}
                  className="flex gap-3 rounded-[20px] border p-3"
                  style={{ borderColor: C.line, background: C.paper }}
                >
                  {cover && (
                    <img
                      src={cover.url}
                      alt=""
                      loading="lazy"
                      className="h-16 w-16 shrink-0 rounded-xl object-cover opacity-75 grayscale-[40%]"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-bold">{unit.name}</p>
                    <p className="text-[13px]" style={{ color: C.muted }}>
                      {issueText(issue, f)}
                    </p>
                    {alternative ? (
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                        <span className="text-[13px] font-semibold">
                          {f.freeOn(
                            alternative.nights === nights
                              ? formatRange(alternative.checkin, alternative.checkout, locale)
                              : `${formatRange(alternative.checkin, alternative.checkout, locale)} (${x.nights(alternative.nights)})`,
                            formatKr(alternative.total, locale),
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => onAlternative(alternative)}
                          className="min-h-10 rounded-full border bg-white px-4 text-[13px] font-bold"
                          style={{ borderColor: C.forest, color: C.forest }}
                          aria-label={`${f.chooseThoseDates}: ${unit.name}`}
                        >
                          {f.chooseThoseDates}
                        </button>
                      </div>
                    ) : datesCanHelp(issue) ? (
                      <p className="mt-1 text-[12px]" style={{ color: C.muted }}>
                        {f.noNearby}
                      </p>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
