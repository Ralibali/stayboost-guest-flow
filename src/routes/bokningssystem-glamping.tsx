import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide, Faq } from "@/components/BookingGuide";
import { bookingGuideHead } from "@/lib/booking-guide-head";
import { ALL_MONTH, BOOKING_MONTH, BOOKING_YEAR, SMS_PRICE_KR } from "@/lib/guide-prices";

export const Route = createFileRoute("/bokningssystem-glamping")({
  head: () =>
    bookingGuideHead(
      "/bokningssystem-glamping",
      "Bokningssystem för glamping med säsongsöppna tält",
      `Bokningssystem för glamping där varje tält har egna bäddar, priser och datum. Från ${BOOKING_MONTH} kr/mån exkl. moms. Prova gratis i 30 dagar utan kort.`,
    ),
  component: GlampingGuide,
});

function GlampingGuide() {
  return (
    <BookingGuide
      title="Bokningssystem för glamping med olika tält"
      intro={`StayBoost är ett bokningssystem för glamping där varje tält har egna bäddar, eget pris och egna datum. Gästen bokar och betalar på din egen sida. Det kostar från ${BOOKING_MONTH} kr i månaden exkl. moms, oavsett hur många tält du har, och du provar gratis i 30 dagar utan kort.`}
      href="/produkten/boka"
      action="Jämför tält i gästdemon"
    >
      <section>
        <h2>Det här ställer du in för varje tält</h2>
        <ul>
          <li>
            <strong>Bäddar och gästantal.</strong> Du anger hur många som får plats och beskriver
            bäddarna med egna ord. Ett sällskap på fyra kan inte boka ett tält för två.
          </li>
          <li>
            <strong>Pris.</strong> Pris per natt, städavgift och ett påslag i procent för fredags-
            och lördagsnätter. Du kan också sätta pris efter antal vuxna och ett eget barnpris.
          </li>
          <li>
            <strong>Minsta antal nätter.</strong> Ett grundvärde per tält och ett annat för en viss
            period, till exempel midsommarhelgen.
          </li>
          <li>
            <strong>Stängda datum.</strong> Stäng hela anläggningen när säsongen är slut, eller ett
            enda tält som ska lagas.
          </li>
          <li>
            <strong>Tillval.</strong> Frukost eller sen utcheckning läggs till i samma bokning. Du
            väljer vilka tält tillvalet gäller. Tillval ingår i abonnemanget Allt i ett.
          </li>
          <li>
            <strong>Språk.</strong> Gästen kan boka på svenska, engelska, tyska, danska eller
            norska.
          </li>
        </ul>
      </section>
      <section>
        <h2>Två gäster blir fyra</h2>
        <p>
          På vår egen glamping vid Bergs slussar har två tält fyra bäddar och ett tält två. Den
          skillnaden försvinner lätt om alla tre beskrivs som ett dubbelrum med plats för fler. Visa
          vad som faktiskt är bäddat och vad gästen behöver fälla ut.
        </p>
        <ol className="mt-4">
          <li>Välj en ledig helg och två vuxna. Anteckna vilka tält som går att välja.</li>
          <li>
            Behåll datumen och ändra till fyra personer. Ett tvåpersonstält ska inte gå att boka för
            hela sällskapet.
          </li>
          <li>
            Öppna ett större tält. Kan gästen avgöra om barnen får varsin säng eller delar en
            bäddsoffa?
          </li>
        </ol>
      </section>
      <section className="border-l-2 border-forest bg-card p-5 sm:p-7">
        <h2>Vilken natt stänger säsongen?</h2>
        <p>
          Anta att sista gästen ska åka hem den 30 september. Då ska natten 29–30 september gå att
          boka om tältet är ledigt. Den 30 september är en möjlig avresedag, men för sent för en ny
          övernattning.
        </p>
        <p>
          Prova också en sökning från 29 september till 1 oktober i en testkalender. Om den går
          igenom kan en gäst boka sig förbi stängningen. Upprepa testet för varje tält om ni plockar
          ner dem olika veckor.
        </p>
      </section>
      <section>
        <h2>Hinner ni städa efter sen utcheckning?</h2>
        <p>
          Om gästen lämnar tältet klockan 12 och nästa sällskap kommer klockan 14 har ni två timmar
          för städning, tvätt och bäddning. Prova helgen med och utan tillvalet i demon. Kontrollera
          att totalsumman ändras som väntat när du tar bort det igen.
        </p>
        <p>
          Hyr ni även ut stugor?{" "}
          <a href="/bokningssystem-stuguthyrning">Prova ett veckobyte med två stugor</a>. Har ni
          tältplatser eller campingstugor bredvid tälten?{" "}
          <a href="/bokningssystem-camping">Läs vad som fungerar för en liten camping</a>.
        </p>
      </section>
      <section>
        <h2>Vad kostar det för en glamping?</h2>
        <p>
          Bokningssystem kostar {BOOKING_MONTH} kr i månaden eller {BOOKING_YEAR} kr om året. Vill
          du sälja frukost och andra tillval väljer du Allt i ett för {ALL_MONTH} kr i månaden.
          Priserna är exklusive moms och gäller hela anläggningen. Tre tält kostar lika mycket som
          tio.
        </p>
        <p>
          Sms till gästen är frivilligt i Bokningssystem och kostar {SMS_PRICE_KR} kr per levererat
          sms. I Allt i ett ingår sms. Stripe tar en avgift för varje kortbetalning enligt ditt
          avtal med dem. <a href="/#pris">Se vad som ingår i varje abonnemang</a>.
        </p>
      </section>
      <section>
        <h2>När StayBoost inte passar</h2>
        <ul>
          <li>
            <strong>Du säljer mest via Booking.com eller Airbnb.</strong> StayBoost har ingen
            kanalhanterare. En <a href="/produkten/kanaler">kalenderkoppling med iCal</a> delar bara
            upptagna datum, och den gör det med fördröjning.
          </li>
          <li>
            <strong>Gästen ska välja tält på en karta.</strong> Det finns ingen platskarta. Gästen
            väljer mellan tälten efter namn, bilder och beskrivning.
          </li>
          <li>
            <strong>Du har tjugo likadana tält som säljs som en typ.</strong> Varje tält läggs upp
            för sig. Det går inte att ange ett antal av samma tält.
          </li>
          <li>
            <strong>Ankomst bara vissa veckodagar.</strong> Det finns ingen inställning för fast
            veckodag. Du kan spärra ankomst för valda datum, men det får du lägga upp period för
            period.
          </li>
        </ul>
      </section>
      <section>
        <h2>Vanliga frågor</h2>
        <Faq q="Kostar det mer när jag sätter upp fler tält?">
          Nej. Abonnemanget gäller anläggningen, inte antalet tält.
        </Faq>
        <Faq q="Hur betalar gästen?">
          Med kort i Stripe Checkout. Pengarna går till ditt eget Stripe-konto. Har du inte anslutit
          Stripe kan gästen i stället swisha till ditt nummer. Då markerar du själv när betalningen
          har kommit.
        </Faq>
        <Faq q="Kan tälten ligga kvar på Airbnb?">
          Ja, med kalenderkoppling. Räkna med att en bokning i den ena kalendern kan dröja innan den
          syns i den andra.
        </Faq>
        <Faq q="Vad gör jag när säsongen är slut?">
          Lägg in en stängd period under Priser &amp; datum. Då går nätterna inte att boka.
          Abonnemanget löper tills du säger upp det.{" "}
          <a href="/bokningssystem-utan-provision">Räkna på ett år med fyra öppna månader</a>.
        </Faq>
      </section>
    </BookingGuide>
  );
}
