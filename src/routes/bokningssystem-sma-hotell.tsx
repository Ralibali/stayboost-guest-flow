import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide, Faq } from "@/components/BookingGuide";
import { bookingGuideHead } from "@/lib/booking-guide-head";
import { ALL_MONTH, ALL_YEAR, BOOKING_MONTH } from "@/lib/guide-prices";

export const Route = createFileRoute("/bokningssystem-sma-hotell")({
  head: () =>
    bookingGuideHead(
      "/bokningssystem-sma-hotell",
      "Bokningssystem för små hotell med få i receptionen",
      `Bokningssystem för små hotell, pensionat och B&B: bokning på egen hemsida och dagens ankomster på en skärm. Från ${BOOKING_MONTH} kr/mån exkl. moms. 30 dagar gratis.`,
    ),
  component: HotelGuide,
});

function HotelGuide() {
  return (
    <BookingGuide
      title="Bokningssystem för små hotell med få i receptionen"
      intro={`StayBoost är ett bokningssystem för hotell, pensionat och B&B med ett fåtal rum, där samma person svarar i telefon och tar emot gäster. Gästen bokar på er hemsida och ni ser dagens ankomster, avresor och städning på en skärm. Det kostar från ${BOOKING_MONTH} kr i månaden exkl. moms. Ni provar gratis i 30 dagar utan kort.`}
      href="/produkten/dagsoversikt"
      action="Öppna dagsöversikten i demon"
    >
      <section>
        <h2>Det här hjälper den som står ensam i receptionen</h2>
        <ul>
          <li>
            <strong>Dagens gäster.</strong> En vy visar vilka som kommer, vilka som reser och vilka
            som bor kvar.
          </li>
          <li>
            <strong>Ankomstanmälan.</strong> På ankomstdagen kan gästen anmäla sin ankomst från sin
            personliga länk. Ni bekräftar incheckningen.
          </li>
          <li>
            <strong>Städlista.</strong> Städuppgifterna följer bokningarnas utcheckning. Ni ser vad
            som ska städas inför varje vistelse.
          </li>
          <li>
            <strong>Besked till gästen.</strong> Mallar för e-post och sms, till exempel bekräftelse
            och information före ankomst.
          </li>
          <li>
            <strong>Avbokning.</strong> Ni bestämmer villkoren. Gästen kan avboka själv inom dem.
          </li>
          <li>
            <strong>Bokföring.</strong> Underlag för vald period som SIE-fil eller CSV, med den
            momssats ni har angett för logi.
          </li>
        </ul>
      </section>
      <section>
        <h2>Följ rum 4 under ett skift</h2>
        <p>
          Föreställ dig ett hotell med åtta rum och en person i receptionen. Välj ett boende med
          avresa i StayBoosts demo. Den visar exempeldata, så använd klockslagen här som övning när
          du följer avresor, städning och ankomster.
        </p>
        <ol className="mt-5 space-y-4 border-l-2 border-line pl-5 marker:text-forest">
          <li>
            <strong>10.00 · Avresa.</strong> Gästerna i rum 4 har lämnat nyckeln. Vem ser att rummet
            kan städas?
          </li>
          <li>
            <strong>11.30 · Telefonsamtal.</strong> Nästa gäst vill komma klockan 12. Kontrollera
            städstatus innan du lovar en tid.
          </li>
          <li>
            <strong>12.00 · Skiftbyte.</strong> Rummet är klart men gästen har ännu inte fått
            besked. Låt nästa kollega ta över med en tydlig uppgift och en tid att ringa tillbaka.
          </li>
        </ol>
        <p className="mt-5">
          <a href="/blogg/skiftbyte-litet-boende-overlamningsmall">Hämta en mall för skiftbytet</a>{" "}
          och prova om en kollega kan fortsätta utan att fråga vem som gjort vad.
        </p>
      </section>
      <section>
        <h2>Säljer ni rum 4 eller ett av flera dubbelrum?</h2>
        <p>
          I StayBoost är varje rum en egen enhet med eget namn, egna bilder och eget pris. Det
          passar när rummen skiljer sig åt. Gästen väljer just det rum som visas.
        </p>
        <p>
          Har ni fyra likvärdiga dubbelrum lägger ni upp fyra rum. Det går inte att sälja
          ”dubbelrum, fyra stycken” och fördela rummen i efterhand. Vill ni arbeta så behöver ni ett
          system med rumstyper. Be den leverantören visa vad som händer när ett rum tas ur bruk.
        </p>
      </section>
      <section>
        <h2>När räcker direktbokning?</h2>
        <p>
          StayBoost låter gästen boka på hotellets hemsida. Säljer ni ofta det sista rummet
          samtidigt via flera kanaler kan ni behöva en kanalhanterare. StayBoost har iCal, där en
          ändring kan dröja innan den syns i en annan kalender.
        </p>
        <p>
          <a href="/produkten/kanaler">Kontrollera hur kalendern uppdateras</a> eller{" "}
          <a href="/alternativ-till-sirvoy">jämför behoven inför ett byte från Sirvoy</a>.
        </p>
      </section>
      <section>
        <h2>Pris för ett litet hotell</h2>
        <p>
          De flesta hotell vill sälja frukost i bokningen. Då är det Allt i ett som gäller:{" "}
          {ALL_MONTH} kr i månaden eller {ALL_YEAR} kr om året, exklusive moms. Där ingår tillval,
          gästsida och sms. Behöver ni bara bokningen kostar Bokningssystem {BOOKING_MONTH} kr i
          månaden. Priset är detsamma för fem rum som för femton.
        </p>
        <p>
          Kortavgiften till Stripe tillkommer. StayBoost tar ingen{" "}
          <a href="/bokningssystem-utan-provision">provision på rumsbokningen</a>.
        </p>
      </section>
      <section>
        <h2>När StayBoost inte passar</h2>
        <ul>
          <li>
            <strong>Ni fyller huset via Booking.com, Expedia och fler.</strong> Utan kanalhanterare
            riskerar ni dubbelbokning av sista rummet.
          </li>
          <li>
            <strong>Ni säljer rumstyper med antal.</strong> Se avsnittet om dubbelrum ovan.
          </li>
          <li>
            <strong>Ni vill ha kassa, restaurangnotor eller bordsbokning i samma system.</strong>{" "}
            Det finns inte.
          </li>
          <li>
            <strong>Ni har nyckelkort eller kodlås som ska styras från bokningen.</strong> En
            portkod kan visas för gästen, men den skriver ni in själva. Det finns ingen koppling
            till lås.
          </li>
        </ul>
      </section>
      <section>
        <h2>Vanliga frågor</h2>
        <Faq q="Måste gästen ladda ner en app?">
          Nej. Bokning, ankomstanmälan och gästinformation öppnas i webbläsaren via en länk.
        </Faq>
        <Faq q="Kan gästen lägga till frukost när hon bokar?">
          Ja, i Allt i ett. Ni bestämmer pris, beskrivning och vilka rum tillvalet gäller.
        </Faq>
        <Faq q="Kan vi ha kvar rummen på Booking.com?">
          Ja, med kalenderkoppling. Den delar upptagna datum, inte priser, och uppdateras med
          fördröjning.
        </Faq>
        <Faq q="Finns bokningen på fler språk?">
          Ja. Svenska, engelska, tyska, danska och norska.
        </Faq>
      </section>
    </BookingGuide>
  );
}
