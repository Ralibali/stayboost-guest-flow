import { BedDouble, Check, Users } from "lucide-react";
import { UnitDetails } from "@/components/UnitDetails";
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
      <div className="space-y-4">
        {available.map(({ unit, quote }) => {
          const cover = unitDisplayImages(unit)[0];
          const chosen = unit.id === chosenId;
          return (
            <article
              key={unit.id}
              className="overflow-hidden rounded-[24px] border bg-white transition"
              style={{
                borderColor: chosen ? C.forest : C.line,
                boxShadow: chosen ? `0 0 0 1px ${C.forest}` : undefined,
              }}
            >
              <div className="grid @xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                <div
                  className="relative aspect-[16/10] overflow-hidden @xl:aspect-auto @xl:min-h-[240px]"
                  style={{ background: C.page }}
                >
                  {cover ? (
                    <img
                      src={cover.url}
                      alt={cover.altText || unit.name}
                      loading="lazy"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : (
                    <div className="grid h-full place-items-center" style={{ color: C.muted }}>
                      <BedDouble size={28} />
                    </div>
                  )}
                  {chosen ? (
                    <span
                      className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-white"
                      style={{ background: C.forest }}
                    >
                      <Check size={12} strokeWidth={3} /> {f.chosen}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-col p-4 sm:p-5">
                  <h3 className="font-[Fraunces] text-[21px] font-semibold leading-snug">
                    {unit.name}
                  </h3>
                  <div
                    className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[12px] font-semibold"
                    style={{ color: C.muted }}
                  >
                    <span className="inline-flex items-center gap-1">
                      <Users size={13} /> {x.sleeps(unit.maxGuests)}
                    </span>
                    {unit.bedDescription ? (
                      <span className="inline-flex items-center gap-1">
                        <BedDouble size={13} /> {unit.bedDescription}
                      </span>
                    ) : null}
                    {unit.sizeSqm ? <span>{x.size(unit.sizeSqm)}</span> : null}
                  </div>
                  {unit.description ? (
                    <p
                      className="mt-2.5 line-clamp-3 text-[13px] leading-relaxed"
                      style={{ color: C.muted }}
                    >
                      {unit.description}
                    </p>
                  ) : null}
                  {unit.amenities?.length ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {unit.amenities.slice(0, 4).map((amenity) => (
                        <span
                          key={amenity}
                          className="rounded-full px-2.5 py-1 text-[12px] font-semibold"
                          style={{ background: C.page, color: C.muted }}
                        >
                          {unitAmenityLabel(amenity, lang)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div
                    className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t pt-4 @xl:mt-auto"
                    style={{ borderColor: C.line }}
                  >
                    <div>
                      <p className="text-[12px] font-semibold" style={{ color: C.muted }}>
                        {x.nights(nights)} · {guestsText}
                      </p>
                      <p className="font-[Fraunces] text-[26px] font-semibold leading-tight">
                        {formatKr(quote.total, locale)}
                      </p>
                      {quote.cleaningFee > 0 ? (
                        <p className="text-[12px]" style={{ color: C.muted }}>
                          {f.includesCleaning}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => onChoose(unit.id)}
                      className="min-h-12 min-w-[120px] rounded-full px-6 text-[15px] font-bold text-white transition hover:opacity-90"
                      style={{ background: C.forest }}
                      aria-label={`${f.choose}: ${unit.name}`}
                    >
                      {f.choose}
                    </button>
                  </div>
                </div>
              </div>
              <UnitDetails unit={unit} lang={lang} />
            </article>
          );
        })}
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
                  <div
                    className="h-16 w-16 shrink-0 overflow-hidden rounded-xl"
                    style={{ background: C.page }}
                  >
                    {cover ? (
                      <img
                        src={cover.url}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover opacity-75 grayscale-[40%]"
                      />
                    ) : null}
                  </div>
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
