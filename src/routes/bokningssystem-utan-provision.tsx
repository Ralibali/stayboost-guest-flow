import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide, Faq } from "@/components/BookingGuide";
import { bookingGuideHead } from "@/lib/booking-guide-head";
import { ALL_MONTH, ALL_YEAR, BOOKING_MONTH, BOOKING_YEAR, SMS_PRICE_KR } from "@/lib/guide-prices";

export const Route = createFileRoute("/bokningssystem-utan-provision")({
  head: () =>
    bookingGuideHead(
      "/bokningssystem-utan-provision",
      "Bokningssystem utan provision på direktbokningar",
      `Bokningssystem utan provision på bokningar via din egen sida. Fast pris från ${BOOKING_MONTH} kr/mån exkl. moms. Se vilka avgifter som finns kvar. 30 dagar gratis utan kort.`,
    ),
  component: CommissionGuide,
});

function CommissionGuide() {
  return (
    <BookingGuide
      title="Bokningssystem utan provision på direktbokningar"
      intro={`StayBoost tar ingen provision när en gäst bokar boendet på din egen sida. Du betalar ett fast abonnemang från ${BOOKING_MONTH} kr i månaden exkl. moms och provar gratis i 30 dagar utan kort. Betalleverantören tar sin avgift för kortköpet. Bokningar som görs hos en förmedlare följer fortfarande förmedlarens avtal.`}
      href="/#calculator-heading"
      action="Räkna med dina egna bokningar"
    >
      <section>
        <h2>Vad som är utan provision, och vad som kostar</h2>
        <dl className="divide-y divide-line border-y border-line">
          <div className="py-4">
            <dt className="font-semibold">Boendebokning via din egen sida</dt>
            <dd>
              Ingen provision till StayBoost. Det gäller bokningssidan och formuläret på din
              hemsida, i båda abonnemangen.
            </dd>
          </div>
          <div className="py-4">
            <dt className="font-semibold">Abonnemang</dt>
            <dd>
              Bokningssystem {BOOKING_MONTH} kr i månaden eller {BOOKING_YEAR} kr om året. Allt i
              ett {ALL_MONTH} kr i månaden eller {ALL_YEAR} kr om året. Exklusive moms, utan
              startavgift.
            </dd>
          </div>
          <div className="py-4">
            <dt className="font-semibold">Betalleverantör</dt>
            <dd>
              Stripe tar en avgift för varje kortbetalning enligt ditt avtal med Stripe. Den går
              inte till StayBoost och vi bestämmer inte över den.
            </dd>
          </div>
          <div className="py-4">
            <dt className="font-semibold">Tillvalsköp</dt>
            <dd>
              I Allt i ett tar StayBoost ingen avgift per köp. Avgiften på 2 procent per tillvalsköp
              finns bara i den separata merförsäljningen, som saknar fast månadsavgift och är till
              för dig som behåller ett annat bokningssystem.
            </dd>
          </div>
          <div className="py-4">
            <dt className="font-semibold">Sms</dt>
            <dd>
              Frivilligt i Bokningssystem: {SMS_PRICE_KR} kr per levererat sms. I Allt i ett ingår
              sms.
            </dd>
          </div>
        </dl>
      </section>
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
          med <a href="/#pris">vad du skulle betala för din avtalsperiod</a>. Bokningssystem kostar{" "}
          {BOOKING_YEAR} kr för ett år. I kalkylatorn på startsidan räknar du på en månad i taget.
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
      <section>
        <h2>När StayBoost inte passar</h2>
        <ul>
          <li>
            <strong>Nästan ingen bokar direkt hos dig i dag.</strong> Ett fast abonnemang lönar sig
            först när gäster faktiskt hittar till din egen sida. Bokningssystemet skaffar inga
            gäster åt dig.
          </li>
          <li>
            <strong>Du vill betala bara när du får en bokning.</strong> StayBoost har fast pris för
            boendebokningar. En förmedlare eller en{" "}
            <a href="/gratis-bokningssystem-boende">gratisplan för en enhet</a> kan passa bättre.
          </li>
          <li>
            <strong>Du säljer genom många kanaler samtidigt.</strong> StayBoost har ingen
            kanalhanterare. <a href="/alternativ-till-sirvoy">Jämför med Sirvoy</a>.
          </li>
        </ul>
      </section>
      <section>
        <h2>Vanliga frågor</h2>
        <Faq q="Tar StayBoost provision på tillval?">
          Inte i Allt i ett. I den separata merförsäljningen, utan månadsavgift, är avgiften 2
          procent per tillvalsköp.
        </Faq>
        <Faq q="Slipper jag kortavgiften?">
          Nej. Stripe tar betalt för varje kortköp. Avgiften står i ditt avtal med Stripe.
        </Faq>
        <Faq q="Måste jag lämna Booking.com eller Airbnb?">
          Nej. Du kan ha kvar boendet där och koppla kalendrarna med iCal. Bokningar därifrån kostar
          samma provision som förut.
        </Faq>
        <Faq q="Finns det någon startavgift eller bindningstid?">
          Nej. Du säger upp abonnemanget till nästa period. En redan betald period betalas inte
          tillbaka.
        </Faq>
      </section>
    </BookingGuide>
  );
}
