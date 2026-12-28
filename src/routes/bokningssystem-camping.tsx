import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide, Faq } from "@/components/BookingGuide";
import { bookingGuideHead } from "@/lib/booking-guide-head";
import { ALL_MONTH, BOOKING_MONTH, BOOKING_YEAR } from "@/lib/guide-prices";

export const Route = createFileRoute("/bokningssystem-camping")({
  head: () =>
    bookingGuideHead(
      "/bokningssystem-camping",
      "Bokningssystem för camping",
      `Bokningssystem för camping med direktbokning på egen sida. Från ${BOOKING_MONTH} kr/mån exkl. moms. Prova gratis i 30 dagar utan kort.`,
    ),
  component: CampingGuide,
});

function CampingGuide() {
  return (
    <BookingGuide
      title="Bokningssystem för små campingar och campingstugor"
      intro={`StayBoost fungerar som bokningssystem för en liten camping där du hyr ut campingstugor, tält eller ett mindre antal platser. Varje stuga och plats läggs upp för sig, och gästen bokar och betalar på din egen sida. Det kostar från ${BOOKING_MONTH} kr i månaden exkl. moms, och du provar gratis i 30 dagar utan kort. För en stor camping med platskarta, bom och elmätning räcker StayBoost inte.`}
      href="/produkten/boka"
      action="Se bokningen som gästen ser den"
    >
      <section>
        <h2>Det här kan du göra på en liten camping</h2>
        <ul>
          <li>
            <strong>Lägga upp stugor och platser som egna enheter.</strong> Varje enhet får namn,
            bilder, beskrivning, pris per natt och ett högsta antal gäster. En ställplats eller
            tältplats går att lägga upp på samma sätt som en stuga.
          </li>
          <li>
            <strong>Ta olika betalt.</strong> Eget pris per enhet, påslag för fredags- och
            lördagsnätter och ett annat pris under en period, som midsommarveckan.
          </li>
          <li>
            <strong>Stänga för säsongen.</strong> Stäng hela campingen eller bara stugorna som
            saknar vintervatten.
          </li>
          <li>
            <strong>Ställa egna frågor i bokningen.</strong> Till exempel registreringsnummer eller
            fordonets längd. Svaret syns på bokningen men styr inte vilken plats som erbjuds.
          </li>
          <li>
            <strong>Sälja tillval till fast pris.</strong> El, ved eller slutstädning per natt eller
            per bokning. Tillval ingår i abonnemanget Allt i ett.
          </li>
          <li>
            <strong>Se dagens ankomster och avresor</strong> och vad som ska städas.
          </li>
        </ul>
      </section>
      <section>
        <h2>Prova med en stuga och en plats</h2>
        <p>
          Lägg upp en campingstuga för fyra personer och en ställplats för högst sex. Gör sedan fyra
          saker från gästens sida.
        </p>
        <ol className="mt-4">
          <li>
            Sök två nätter i juli för fem personer. Bara ställplatsen ska gå att boka. Stugan rymmer
            fyra.
          </li>
          <li>
            Stäng stugan en vecka för underhåll och sök samma vecka för två personer. Platsen ska
            vara ledig, stugan inte.
          </li>
          <li>
            Lägg till frågan ”Registreringsnummer” i formuläret. Boka och kontrollera att svaret
            står på bokningen.
          </li>
          <li>
            Boka en fredag till söndag och jämför med söndag till tisdag. Stämmer helgpåslaget på
            fredags- och lördagsnatten?
          </li>
        </ol>
      </section>
      <section className="border-l-2 border-forest bg-card p-5 sm:p-7">
        <h2>Det här saknas för en stor camping</h2>
        <ul>
          <li>
            <strong>Platskarta.</strong> Gästen kan inte peka ut en plats på en karta. Hon väljer
            mellan enheterna efter namn och beskrivning.
          </li>
          <li>
            <strong>Bom och skyltavläsning.</strong> Det finns ingen koppling till bomsystem.
          </li>
          <li>
            <strong>Elmätning.</strong> El kan säljas till fast pris, inte efter förbrukning.
          </li>
          <li>
            <strong>Många likadana platser.</strong> Det går inte att lägga upp ”40 platser med el”
            som en rad. Varje plats blir en egen enhet. Tio platser går bra. Hundra blir
            ohanterligt.
          </li>
          <li>
            <strong>Säsongsplatser.</strong> Årskontrakt och löpande fakturering av säsongsgäster
            finns inte. Priset räknas per natt.
          </li>
          <li>
            <strong>Kassa och butik.</strong> StayBoost är inget kassasystem.
          </li>
        </ul>
      </section>
      <section>
        <h2>Pris</h2>
        <p>
          Bokningssystem kostar {BOOKING_MONTH} kr i månaden eller {BOOKING_YEAR} kr om året. Allt i
          ett, med tillval och gästsida, kostar {ALL_MONTH} kr i månaden. Priserna är exklusive
          moms. Antalet stugor och platser påverkar inte priset. Kortavgiften till Stripe
          tillkommer.
        </p>
        <p>
          Har du mest stugor? <a href="/bokningssystem-stuguthyrning">Läs om veckobyten</a> och se{" "}
          <a href="/vad-kostar-bokningssystem-stugor">vad ett bokningssystem kostar för stugor</a>.
        </p>
      </section>
      <section>
        <h2>När StayBoost passar, och när det inte gör det</h2>
        <p>
          Det passar en gårdscamping, en naturcamping eller en anläggning där campingstugorna är
          huvudsaken och platserna är få. Det passar också om du blandar stugor med{" "}
          <a href="/bokningssystem-glamping">glampingtält</a>.
        </p>
        <p>
          Det passar inte när gästerna väntar sig att välja plats på karta, när infarten styrs av
          bom eller när huvuddelen av intäkten kommer från säsongsplatser. Välj då ett system som är
          byggt för campingar. Det passar inte heller om du säljer mest genom förmedlare och behöver
          en kanalhanterare.
        </p>
      </section>
      <section>
        <h2>Vanliga frågor</h2>
        <Faq q="Kan jag ta emot bokningar av ställplatser?">
          Ja, om du lägger upp varje plats som en egen enhet. Det fungerar för ett mindre antal
          platser.
        </Faq>
        <Faq q="Kan gästen välja plats på en karta?">Nej. Det finns ingen platskarta.</Faq>
        <Faq q="Kan jag ta betalt för el?">
          Ja, som tillval till fast pris per natt eller per bokning. Det finns ingen mätning av
          förbrukning.
        </Faq>
        <Faq q="Kan jag prova utan att betala?">
          Ja, i 30 dagar utan kort.{" "}
          <a href="/gratis-bokningssystem-boende">
            Så fungerar provperioden och vad som händer sedan
          </a>
          .
        </Faq>
      </section>
    </BookingGuide>
  );
}
