import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide } from "@/components/BookingGuide";
import { bookingGuideHead } from "@/lib/booking-guide-head";

export const Route = createFileRoute("/bokningssystem-stuguthyrning")({
  head: () =>
    bookingGuideHead(
      "/bokningssystem-stuguthyrning",
      "Bokningssystem för stuguthyrning och veckobyten",
      "Testa lördagsbyten, egna veckor och kortare vistelser innan du öppnar stugorna för bokning. Följ ett exempel med två stugor och olika villkor.",
    ),
  component: CottageGuide,
});

function CottageGuide() {
  return (
    <BookingGuide
      title="Bokningssystem för stuguthyrning vecka för vecka"
      intro="En ledig vecka kan ändå bli omöjlig att sälja om den går att boka från fel veckodag. Börja med att skriva ner vilka vistelser du vill ta emot i varje stuga. Prova dem sedan från gästens sida."
      href="/vad-kostar-bokningssystem-stugor"
      action="Jämför priset för 1, 3 och 10 stugor"
    >
      <section>
        <h2>Två stugor, samma lördag</h2>
        <p>
          I det här exemplet hyrs Sjöstugan ut från lördag till lördag. Gästen får hyra Torpet från
          valfri dag i minst två nätter. Här är tre sökningar som visar om systemet klarar
          skillnaden när båda stugorna är lediga.
        </p>
        <dl className="mt-4 divide-y divide-line border-y border-line">
          <div className="py-4">
            <dt className="font-semibold">Lördag till nästa lördag, sju nätter</dt>
            <dd>Båda stugorna passar. En ny gäst kan ta över på avresedagen efter städningen.</dd>
          </div>
          <div className="py-4">
            <dt className="font-semibold">Fredag till nästa fredag, sju nätter</dt>
            <dd>
              Bara Torpet passar. En gräns på sju nätter räcker inte för att styra bytesdagen i
              Sjöstugan.
            </dd>
          </div>
          <div className="py-4">
            <dt className="font-semibold">Fredag till söndag, två nätter</dt>
            <dd>
              Torpet passar fortfarande. Kontrollera att veckopriset för Sjöstugan inte dyker upp i
              helgens totalpris.
            </dd>
          </div>
        </dl>
      </section>
      <section>
        <h2>Spärra ägarens vecka i rätt stuga</h2>
        <p>
          Markera en vecka för eget bruk i Sjöstugans testkalender. Gör om den första sökningen.
          Torpet ska fortfarande gå att välja och Sjöstugan ska vara ledig igen veckan därpå om inga
          andra bokningar finns.
        </p>
        <p>
          Om stugorna också finns på andra bokningssidor behöver du kontrollera varje kalender för
          sig. <a href="/produkten/kanaler">Så fungerar en kalenderkoppling med iCal</a>.
        </p>
      </section>
      <section>
        <h2>Vad behöver du få visat före ett byte?</h2>
        <p>
          StayBoost har en egen bokningssida och ett formulär för din hemsida. Har du fasta
          bytesdagar under delar av året? Be oss{" "}
          <a href="/#boka-samtal">gå igenom dina tre sökningar</a> innan du väljer system. Då kan du
          avgöra vilka regler som går att ställa in och vad du behöver hantera manuellt.
        </p>
        <p>
          Har du redan bokningar för nästa sommar?{" "}
          <a href="/alternativ-till-sirvoy">
            Se hur du stämmer av framtida vistelser vid ett systembyte
          </a>
          .
        </p>
      </section>
    </BookingGuide>
  );
}
