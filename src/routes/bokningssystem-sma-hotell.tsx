import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide } from "@/components/BookingGuide";
import { bookingGuideHead } from "@/lib/booking-guide-head";

export const Route = createFileRoute("/bokningssystem-sma-hotell")({
  head: () =>
    bookingGuideHead(
      "/bokningssystem-sma-hotell",
      "Bokningssystem för små hotell med få i receptionen",
      "Följ ett rum från avresa via städning till nästa ankomst. Se dagsöversikten och avgör om hotellet också behöver en kanalhanterare.",
    ),
  component: HotelGuide,
});

function HotelGuide() {
  return (
    <BookingGuide
      title="Hur väljer ett litet hotell bokningssystem?"
      intro="Börja med den timme då receptionen har som mest att göra. När en gäst vill checka in tidigt behöver den som svarar se vem som är på väg, vilket rum som blir ledigt och om det är städat."
      href="/produkten/dagsoversikt"
      action="Öppna dagsöversikten i demon"
    >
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
          Om varje rum är unikt behöver bilden, bäddarna och bokningen höra ihop. Säljer ni i
          stället fyra likvärdiga dubbelrum under ett gemensamt namn, be leverantören visa hur
          kapaciteten påverkas när ett rum tas ur bruk och hur en gäst flyttas till ett annat.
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
    </BookingGuide>
  );
}
