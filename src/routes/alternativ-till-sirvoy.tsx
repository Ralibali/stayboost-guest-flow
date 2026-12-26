import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide } from "@/components/BookingGuide";
import { bookingGuideHead } from "@/lib/booking-guide-head";

export const Route = createFileRoute("/alternativ-till-sirvoy")({
  head: () =>
    bookingGuideHead(
      "/alternativ-till-sirvoy",
      "Alternativ till Sirvoy för mindre boenden",
      "Behöver du en kanalhanterare eller främst direktbokning? Se när StayBoost passar och stäm av framtida bokningar, betalningar och meddelanden före ett byte.",
    ),
  component: SirvoyGuide,
});

function SirvoyGuide() {
  return (
    <BookingGuide
      title="När är StayBoost ett alternativ till Sirvoy?"
      intro="Om de flesta gäster bokar hos dig direkt kan du börja med att prova StayBoosts bokningsformulär. Är du beroende av Sirvoys kanalhanterare behöver du först bestämma hur de externa bokningarna ska hanteras. StayBoost har ingen egen kanalhanterare."
      href="/produkten/boka"
      action="Prova direktbokning med exempeldata"
    >
      <section>
        <h2>Vilket arbete gör Sirvoy åt dig i dag?</h2>
        <p>
          Gå igenom de tio senaste bokningarna. Anteckna var varje gäst bokade, vem som tog betalt
          och var du senast ändrade en vistelse. Lämna namn och andra gästuppgifter utanför
          sammanställningen.
        </p>
        <p>
          Om du ofta ändrar pris och tillgänglighet för flera kanaler på ett ställe är den
          funktionen viktig att behålla. En <a href="/produkten/kanaler">iCal-koppling</a> delar
          kalenderinformation med fördröjning. Den ersätter inte en kanalhanterare. När bokningarna
          i stället kommer via telefon och egen hemsida kan du prioritera hur lätt det är att se
          bokningsläget och kontrollera en ändring.
        </p>
      </section>
      <section>
        <h2>Prova flytten med en ändrad vistelse</h2>
        <p>
          I StayBoosts import från Sirvoy kopplar du rum till rätt boende och granskar bokningarna
          före import. Räkna både bokningar och upptagna nätter. En rad per bokning kan se rätt ut
          även om en natt hamnat fel.
        </p>
        <div className="mt-5 bg-card p-5 sm:p-7">
          <h3 className="text-xl">Exempel från en provkalender</h3>
          <p className="mt-3">
            Stuga 1 är bokad fredag till söndag. Gästen i stuga 2 har kortat sin vistelse från tre
            nätter till en, lördag till söndag. En tredje vistelse är avbokad.
          </p>
          <p>
            Du ska hitta <strong>två aktiva bokningar och tre upptagna stugnätter</strong>. På
            fredagen är stuga 2 ledig. På lördagen är båda upptagna. Söndag är avresedag.
          </p>
        </div>
      </section>
      <section>
        <h2>Bestäm vem som gör vad på bytesdagen</h2>
        <ul>
          <li>Utse en person som fångar nya bokningar och ändringar efter den sista exporten.</li>
          <li>
            Stäm av förskott, kvarvarande belopp och eventuella återbetalningar mot den som tog
            betalt.
          </li>
          <li>
            Kontrollera vilket system som skickar nästa gästmeddelande. Undvik dubbla bekräftelser.
          </li>
          <li>
            Behåll tillgången till det gamla systemet tills avvikelserna är utredda. Öppna bara en
            försäljningsväg för samma provnätter.
          </li>
        </ul>
        <p className="mt-5">
          Vi utvecklar StayBoost. I vår{" "}
          <a href="/vad-kostar-bokningssystem-stugor">prisjämförelse med Sirvoy</a> ser du hur
          antalet stugor och behovet av kalenderkoppling påverkar valet. För hotell finns ett
          separat <a href="/bokningssystem-sma-hotell">prov för receptionens skiftbyte</a>.
        </p>
      </section>
    </BookingGuide>
  );
}
