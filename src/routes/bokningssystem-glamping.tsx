import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide } from "@/components/BookingGuide";
import { bookingGuideHead } from "@/lib/booking-guide-head";

export const Route = createFileRoute("/bokningssystem-glamping")({
  head: () =>
    bookingGuideHead(
      "/bokningssystem-glamping",
      "Bokningssystem för glamping med säsongsöppna tält",
      "Testa sista natten för säsongen, olika antal bäddar och sen utcheckning. Se hur bokningen ser ut för gästen i StayBoosts demo för glamping.",
    ),
  component: GlampingGuide,
});

function GlampingGuide() {
  return (
    <BookingGuide
      title="Bokningssystem för glamping med olika tält"
      intro="Kan en familj på fyra se vilka tält de får plats i och vad helgen kostar? I StayBoosts demo kan du byta antal gäster och jämföra tält för samma datum. Priserna är exempel och ingen riktig bokning görs."
      href="/produkten/boka"
      action="Jämför tält i gästdemon"
    >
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
          Tillval ingår i Allt i ett. <a href="/#pris">Se skillnaderna mellan abonnemangen</a>. Hyr
          ni även ut stugor?{" "}
          <a href="/bokningssystem-stuguthyrning">Prova ett veckobyte med två stugor</a>.
        </p>
      </section>
    </BookingGuide>
  );
}
