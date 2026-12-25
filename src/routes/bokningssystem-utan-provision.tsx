import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide } from "@/components/BookingGuide";
import { bookingGuideHead } from "@/lib/booking-guide-head";

export const Route = createFileRoute("/bokningssystem-utan-provision")({
  head: () =>
    bookingGuideHead(
      "/bokningssystem-utan-provision",
      "Bokningssystem utan provision på direktbokningar",
      "Se vad du betalar för en direktbokning. Räkna på förmedlingsprovision, betalavgifter och abonnemang med ett säsongsexempel och dina egna siffror.",
    ),
  component: CommissionGuide,
});

function CommissionGuide() {
  return (
    <BookingGuide
      title="Vad kostar ett bokningssystem utan provision?"
      intro="StayBoost tar ingen provision på själva boendebokningen via din egen hemsida. Du betalar för abonnemanget och betalleverantören tar betalt enligt ditt avtal. För en säsongsöppen verksamhet är det värt att räkna på hela året."
      href="/#calculator-heading"
      action="Räkna med dina egna bokningar"
    >
      <section>
        <h2>Vilka bokningar ska du räkna med?</h2>
        <p>
          Föreställ dig att tre gäster bokar på din webbplats. En hade annars använt en förmedlare,
          en brukar ringa dig och en hittade boendet för första gången. Bara den första ersätter en
          bokning som du redan räknat med att betala provision på.
        </p>
        <p>
          Telefonbokningen kan spara tid och den nya gästen kan ge en extra intäkt. Redovisa dem var
          för sig när du bedömer utfallet. Bokningar som görs hos en förmedlare följer fortsatt
          avtalet med den förmedlaren.
        </p>
      </section>
      <section>
        <h2>Ett räkneexempel för fyra öppna månader</h2>
        <p>
          Anta att två bokningar per öppen månad går direkt till dig i stället för via en
          förmedlare. Varje vistelse har ett provisionsunderlag på 2 000 kronor och den tänkta
          provisionen är 12 procent. Alla belopp i exemplet räknas på samma momsgrund.
        </p>
        <dl className="my-5 space-y-3 bg-card p-5 tabular-nums sm:p-7">
          <div className="flex flex-wrap justify-between gap-x-4">
            <dt>Undviken provision per vistelse</dt>
            <dd className="font-semibold">240 kr</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4">
            <dt>Åtta vistelser under säsongen</dt>
            <dd className="font-semibold">1 920 kr</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 border-t border-line pt-3">
            <dt>Utslaget på årets tolv månader</dt>
            <dd className="font-semibold">160 kr/mån</dd>
          </div>
        </dl>
        <p>
          De 1 920 kronorna är utrymmet för kostnader, före abonnemang och andra avgifter. Jämför
          med <a href="/#pris">vad du skulle betala för din avtalsperiod</a>. I kalkylatorn på
          startsidan räknar du på en månad i taget.
        </p>
      </section>
      <section>
        <h2>Gå igenom avgifterna på en avräkning</h2>
        <ul>
          <li>
            Jämför kortavgiften vid direktbokning med vad betalningen redan kostar i den andra
            kanalen. Räkna bara mellanskillnaden.
          </li>
          <li>Ta med eventuell rabatt på det egna priset och kostnader för annonser eller sms.</li>
          <li>
            Håll avgifter för separata tillvalsköp utanför själva rumspriset. Villkoren för
            merförsäljning beror på vilket upplägg du har.
          </li>
        </ul>
        <p className="mt-5">
          När du vet vilka månader som bär kostnaden kan du{" "}
          <a href="/bokningssystem-glamping">testa sista natten för säsongen</a> eller{" "}
          <a href="/bokningssystem-stuguthyrning">planera veckobytet i stugorna</a>.
        </p>
      </section>
    </BookingGuide>
  );
}
