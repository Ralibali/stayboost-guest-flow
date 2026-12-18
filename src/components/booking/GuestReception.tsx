import { ConciergeBell } from "lucide-react";
import { BookingContact } from "@/components/BookingContact";
import { getStrings, LOCALES, type Lang } from "@/lib/boka-i18n";
import { bookingExtraStrings } from "@/lib/booking-extra-i18n";
import { flowStrings } from "@/lib/booking-flow-i18n";
import type { BookingContactInfo } from "@/lib/booking-offer";
import { BOOKING_COLORS as C, capitalizeFirst, formatKr, formatRange } from "@/lib/booking-theme";
import { lowestTotal, type StayOffer } from "@/lib/stay-planner";

const words = {
  sv: {
    title: "Frågor om vistelsen",
    times: "När kan vi komma och åka?",
    cost: "Vad kostar vistelsen?",
    lowest: "Lägsta boendepris före tillval och rabatter",
    extras: "Vilka tillval finns?",
    select: "Välj datum och boende för att se vilka tillval som finns för er vistelse.",
  },
  en: {
    title: "Questions about your stay",
    times: "When can we check in and out?",
    cost: "How much is the stay?",
    lowest: "Lowest accommodation price before extras and discounts",
    extras: "Which extras are available?",
    select: "Choose dates and accommodation to see the extras available for your stay.",
  },
  de: {
    title: "Fragen zum Aufenthalt",
    times: "Wann können wir ein- und auschecken?",
    cost: "Was kostet der Aufenthalt?",
    lowest: "Günstigster Unterkunftspreis vor Extras und Rabatten",
    extras: "Welche Extras gibt es?",
    select: "Wählen Sie Reisedaten und Unterkunft, um die verfügbaren Extras zu sehen.",
  },
  da: {
    title: "Spørgsmål om opholdet",
    times: "Hvornår kan vi tjekke ind og ud?",
    cost: "Hvad koster opholdet?",
    lowest: "Laveste pris for opholdet før tilvalg og rabatter",
    extras: "Hvilke tilvalg er der?",
    select: "Vælg datoer og overnatningssted for at se tilvalg til jeres ophold.",
  },
  no: {
    title: "Spørsmål om oppholdet",
    times: "Når kan vi sjekke inn og ut?",
    cost: "Hva koster oppholdet?",
    lowest: "Laveste overnattingspris før tillegg og rabatter",
    extras: "Hvilke tillegg finnes?",
    select: "Velg datoer og overnattingssted for å se tilgjengelige tillegg for oppholdet.",
  },
};

type Props = {
  lang: Lang;
  slug: string;
  contact: BookingContactInfo;
  checkinTime: string;
  checkoutTime: string;
  termsUrl?: string;
  guests: string;
  checkin: string | null;
  checkout: string | null;
  pricesKnown: boolean;
  offers: StayOffer[];
  selected: { id: string; total: number; extras: string[] } | null;
};

/** Read-only answers from the same public planner and selection as checkout.
 * No generated prices, private guest data or messages sent on open. */
export function GuestReception({
  lang,
  slug,
  contact,
  checkinTime,
  checkoutTime,
  termsUrl,
  guests,
  checkin,
  checkout,
  pricesKnown,
  offers,
  selected,
}: Props) {
  const w = words[lang];
  const t = getStrings(lang);
  const f = flowStrings(lang);
  const locale = LOCALES[lang];
  const available = offers.filter((o) => o.available);
  const current = available.find((o) => o.unit.id === selected?.id);
  const minimum = lowestTotal(available);
  const lowest = available.find((o) => o.quote.total === minimum);
  const chosen = current && selected && pricesKnown && checkin && checkout ? selected : null;
  const price = !pricesKnown ? (
    f.agesForPrices
  ) : !checkin ? (
    f.pickCheckin
  ) : !checkout ? (
    f.pickCheckout
  ) : !lowest ? (
    f.noStayForParty(guests)
  ) : (
    <>
      {formatRange(checkin, checkout, locale)} · {guests}
      <br />
      {chosen && current ? (
        <strong>
          {current.unit.name} · {f.toPay} {formatKr(chosen.total, locale)}
        </strong>
      ) : (
        <>
          {w.lowest}
          <br />
          <strong>
            {lowest.unit.name} · {formatKr(lowest.quote.total, locale)}
          </strong>
        </>
      )}
    </>
  );

  return (
    <details
      className="mb-5 break-words rounded-2xl border px-4 text-sm sm:px-5"
      style={{ background: C.paper, borderColor: C.line }}
    >
      <summary className="cursor-pointer py-3.5 font-bold" style={{ color: C.forest }}>
        <ConciergeBell size={18} aria-hidden="true" className="mr-2 inline-block" />
        {w.title}
      </summary>
      <div className="grid gap-4 pb-4 leading-relaxed sm:grid-cols-3">
        <div>
          <h2 className="mb-1 text-sm font-bold">{w.times}</h2>
          <p>
            {t.checkinFrom(checkinTime)}
            <br />
            {t.checkoutAt(checkoutTime)}
          </p>
          {termsUrl && (
            <a
              className="inline-block py-2 underline"
              href={termsUrl}
              rel="noreferrer"
              target="_blank"
            >
              {capitalizeFirst(bookingExtraStrings(lang).terms)}
            </a>
          )}
        </div>
        <div>
          <h2 className="mb-1 text-sm font-bold">{w.cost}</h2>
          <p aria-live="polite">{price}</p>
        </div>
        <div>
          <h2 className="mb-1 text-sm font-bold">{w.extras}</h2>
          <p>{chosen ? chosen.extras.join(" · ") || f.noExtras : w.select}</p>
        </div>
      </div>
      {(contact.acceptsInquiries || contact.contactEmail || contact.contactPhone) && (
        <div className="border-t pb-4" style={{ borderColor: C.line }}>
          <BookingContact contact={contact} slug={slug} lang={lang} />
        </div>
      )}
    </details>
  );
}
