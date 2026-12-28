import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide, Faq } from "@/components/BookingGuide";
import {
  PRICES_CHECKED_AT,
  SIRVOY_FREE,
  SIRVOY_PRICING_URL,
} from "@/content/booking-system-prices";
import { bookingGuideHead } from "@/lib/booking-guide-head";
import { ALL_MONTH, BOOKING_MONTH, BOOKING_YEAR, SIRVOY_CHECKED_DATE } from "@/lib/guide-prices";

export const Route = createFileRoute("/gratis-bokningssystem-boende")({
  head: () =>
    bookingGuideHead(
      "/gratis-bokningssystem-boende",
      "Gratis bokningssystem för boenden: prova 30 dagar",
      `StayBoost är gratis i 30 dagar utan kort, inte gratis för alltid. Därefter från ${BOOKING_MONTH} kr/mån exkl. moms. Se vad som händer sedan och när en gratisplan räcker.`,
    ),
  component: FreeGuide,
});

function FreeGuide() {
  return (
    <BookingGuide
      title="Gratis bokningssystem för boenden? Så fungerar det"
      intro={`StayBoost är gratis i 30 dagar, inte för alltid. Under provtiden använder du hela bokningssystemet utan att lämna kort. Därefter kostar det från ${BOOKING_MONTH} kr i månaden exkl. moms. Vill du ha ett system som kostar 0 kronor varje månad finns Sirvoy Free för en enhet.`}
      href="/app/login?mode=up"
      action="Starta 30 gratis dagar"
    >
      <section>
        <h2>Så fungerar provperioden</h2>
        <ul>
          <li>
            Den börjar när du registrerar dig och lägger upp din anläggning. Du behöver bara e-post
            och lösenord.
          </li>
          <li>Du lämnar inget betalkort. Därför kan ingenting dras när de 30 dagarna har gått.</li>
          <li>
            Du kan lägga upp boenden, priser och bilder, koppla betalning och öppna bokningssidan
            för gäster.
          </li>
          <li>Vi mejlar dig när sju dagar återstår och igen sista dygnet.</li>
        </ul>
        <p className="mt-4">
          Vill du bara titta först? <a href="/produkten">Produktdemon</a> visar exempeldata och
          kräver inget konto.
        </p>
      </section>
      <section className="border-l-2 border-forest bg-card p-5 sm:p-7">
        <h2>Det här händer efter 30 dagar</h2>
        <p>
          Har du inte valt ett abonnemang pausas bokningssidan. Gäster kan då inte göra nya
          bokningar. Dina uppgifter och de bokningar som redan finns ligger kvar. När du väljer ett
          abonnemang öppnar sidan igen direkt.
        </p>
        <p>
          Väljer du abonnemang under provtiden förlorar du inga gratisdagar. Första betalningen dras
          när provtiden är slut.
        </p>
      </section>
      <section>
        <h2>Gratisplan och provperiod är två olika saker</h2>
        <dl className="divide-y divide-line border-y border-line">
          <div className="py-4">
            <dt className="font-semibold">Provperiod</dt>
            <dd>
              Hela systemet under en begränsad tid. Sedan betalar du eller slutar. Så gör StayBoost.
            </dd>
          </div>
          <div className="py-4">
            <dt className="font-semibold">Gratisplan</dt>
            <dd>
              Gratis utan slutdatum, men med en gräns. Hos Sirvoy är gränsen en enhet: Free kostar{" "}
              {SIRVOY_FREE.monthly[1]} kr och går inte att välja för tre eller tio enheter.
            </dd>
          </div>
        </dl>
        <p className="mt-4">
          Uppgiften om Sirvoy läste vi av den{" "}
          <time dateTime={PRICES_CHECKED_AT}>{SIRVOY_CHECKED_DATE}</time> på{" "}
          <a href={SIRVOY_PRICING_URL}>Sirvoys prissida</a>. Vi gör StayBoost och har inget
          samarbete med Sirvoy. Vi har inte provat vad Free innehåller, så läs villkoren hos dem.
        </p>
      </section>
      <section>
        <h2>När räcker en gratisplan?</h2>
        <ul>
          <li>Du hyr ut en enda stuga, ett rum eller ett tält.</li>
          <li>Du har så få bokningar att du hinner svara var och en själv.</li>
          <li>Du klarar dig med det som gratisplanen innehåller.</li>
        </ul>
        <p className="mt-4">
          Den räcker inte när du har flera enheter. Då jämför du betalda abonnemang. I{" "}
          <a href="/vad-kostar-bokningssystem-stugor">prisguiden</a> står StayBoost och Sirvoy
          bredvid varandra för 1, 3 och 10 enheter, och{" "}
          <a href="/alternativ-till-sirvoy">jämförelsen med Sirvoy</a> visar vad som skiljer i
          funktioner.
        </p>
      </section>
      <section>
        <h2>Vad kostar StayBoost efter provtiden?</h2>
        <p>
          Bokningssystem kostar {BOOKING_MONTH} kr i månaden eller {BOOKING_YEAR} kr om året. Allt i
          ett, med tillval och gästsida, kostar {ALL_MONTH} kr i månaden. Priserna är exklusive moms
          och gäller hela anläggningen. Det finns ingen startavgift och ingen bindningstid.
          StayBoost tar ingen{" "}
          <a href="/bokningssystem-utan-provision">provision på boendebokningen</a>, men
          betalleverantören tar en avgift per kortköp.
        </p>
      </section>
      <section>
        <h2>När StayBoost inte passar</h2>
        <p>
          Om kravet är att systemet ska vara gratis år efter år är StayBoost fel val. Detsamma
          gäller om du behöver en kanalhanterare, en platskarta eller rumstyper med flera likadana
          rum. Läs mer i guiderna för <a href="/bokningssystem-camping">camping</a> och{" "}
          <a href="/bokningssystem-sma-hotell">små hotell</a>.
        </p>
      </section>
      <section>
        <h2>Vanliga frågor</h2>
        <Faq q="Dras pengar automatiskt när provtiden är slut?">
          Nej. Du har inte lämnat något kort. Betalning sker bara om du själv väljer ett abonnemang.
        </Faq>
        <Faq q="Försvinner mina bokningar om jag inte betalar?">
          Nej. Bokningssidan pausas för nya bokningar, men uppgifter och bokningar finns kvar.
        </Faq>
        <Faq q="Kan jag ta emot riktiga bokningar under provtiden?">
          Ja, när du har lagt upp boendet, kopplat betalning och öppnat bokningssidan.
        </Faq>
        <Faq q="Kan jag säga upp abonnemanget när jag vill?">
          Ja, till nästa period. En period som redan är betald betalas inte tillbaka.
        </Faq>
      </section>
    </BookingGuide>
  );
}
