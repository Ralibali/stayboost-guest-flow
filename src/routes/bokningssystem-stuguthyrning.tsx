import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide, Faq } from "@/components/BookingGuide";
import { SIRVOY_FREE } from "@/content/booking-system-prices";
import { bookingGuideHead } from "@/lib/booking-guide-head";
import { BOOKING_MONTH, BOOKING_YEAR } from "@/lib/guide-prices";

export const Route = createFileRoute("/bokningssystem-stuguthyrning")({
  head: () =>
    bookingGuideHead(
      "/bokningssystem-stuguthyrning",
      "Bokningssystem för stuguthyrning och veckobyten",
      `Bokningssystem för stuguthyrning med egna priser, minsta antal nätter och spärrade veckor per stuga. Från ${BOOKING_MONTH} kr/mån exkl. moms. 30 dagar gratis utan kort.`,
    ),
  component: CottageGuide,
});

function CottageGuide() {
  return (
    <BookingGuide
      title="Bokningssystem för stuguthyrning vecka för vecka"
      intro={`StayBoost är ett bokningssystem för dig som hyr ut en eller några stugor och vill att gästen bokar på din egen sida. Du sätter pris, minsta antal nätter och stängda veckor för varje stuga. Det kostar från ${BOOKING_MONTH} kr i månaden exkl. moms, lika mycket för en stuga som för tio. Du provar gratis i 30 dagar utan kort.`}
      href="/vad-kostar-bokningssystem-stugor"
      action="Jämför priset för 1, 3 och 10 stugor"
    >
      <section>
        <h2>Det här bestämmer du för varje stuga</h2>
        <ul>
          <li>
            <strong>Pris per natt</strong>, städavgift och ett påslag för fredags- och
            lördagsnätter. Under Priser &amp; datum sätter du ett annat pris för en period, som
            högsäsong eller höstlov.
          </li>
          <li>
            <strong>Minsta antal nätter.</strong> Ett grundvärde per stuga och ett högre för valda
            veckor.
          </li>
          <li>
            <strong>Datum utan ankomst eller avresa.</strong> Du väljer en period där ingen får
            checka in, eller ingen får checka ut.
          </li>
          <li>
            <strong>Stängda datum per stuga.</strong> Ägarens vecka i en stuga stänger inte de
            andra.
          </li>
          <li>
            <strong>Egna bokningar.</strong> Ringer en stamgäst lägger du in vistelsen för hand, så
            att nätterna blir upptagna även på bokningssidan.
          </li>
          <li>
            <strong>Rabattkoder</strong> och underlag till bokföringen som SIE-fil eller CSV.
          </li>
        </ul>
      </section>
      <section>
        <h2>Fast bytesdag: det här saknas</h2>
        <p>
          Det finns ingen inställning som säger ”bara lördag till lördag”. Vill du ha lördagsbyte
          kombinerar du två regler: minst sju nätter, och ingen ankomst söndag till fredag. Regeln
          för ankomst gäller ett datumintervall, så du lägger upp en för varje vecka.
        </p>
        <p>
          För fyra sommarveckor i en stuga går det fort. För tjugo stugor och hela året blir det
          mycket handarbete. Då passar ett system med fast veckodag bättre.
        </p>
      </section>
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
          <a href="/#boka-samtal">gå igenom dina tre sökningar</a> innan du väljer system. Då ser du
          hur många regler du behöver lägga upp och vad du får sköta för hand.
        </p>
        <p>
          Har du redan bokningar för nästa sommar?{" "}
          <a href="/alternativ-till-sirvoy">
            Se hur du stämmer av framtida vistelser vid ett systembyte
          </a>
          .
        </p>
      </section>
      <section>
        <h2>Pris för en, tre eller tio stugor</h2>
        <p>
          {BOOKING_MONTH} kr i månaden eller {BOOKING_YEAR} kr om året, exklusive moms. Priset
          ändras inte när du lägger till en stuga. Har du en enda stuga är Sirvoy Free billigare:
          den planen kostar {SIRVOY_FREE.monthly[1]} kr.{" "}
          <a href="/vad-kostar-bokningssystem-stugor">
            Prisguiden visar båda systemen för 1, 3 och 10 stugor
          </a>
          .
        </p>
      </section>
      <section>
        <h2>När StayBoost inte passar</h2>
        <ul>
          <li>
            <strong>En stuga och få bokningar.</strong> Då räcker ofta en gratisplan.{" "}
            <a href="/gratis-bokningssystem-boende">Läs när ett gratis bokningssystem räcker</a>.
          </li>
          <li>
            <strong>Många stugor med fast bytesdag året om.</strong> Se avsnittet om bytesdag ovan.
          </li>
          <li>
            <strong>Uthyrning per månad med kontrakt.</strong> Priset räknas per natt. Månadshyra
            och hyresavtal finns inte.
          </li>
          <li>
            <strong>De flesta bokningarna kommer från förmedlare.</strong> StayBoost har ingen
            kanalhanterare.
          </li>
        </ul>
      </section>
      <section>
        <h2>Vanliga frågor</h2>
        <Faq q="Kan gästen bara boka lördag till lördag?">
          Inte med en enda inställning. Du kombinerar minst sju nätter med spärrad ankomst övriga
          dagar, vecka för vecka.
        </Faq>
        <Faq q="Kan jag lägga in en bokning som kom per telefon?">
          Ja. Du skapar bokningen själv i bokningslistan och väljer stuga och datum.
        </Faq>
        <Faq q="Fungerar det ihop med Airbnb och Booking.com?">
          Ja, genom kalenderkoppling. Varje stuga har en egen länk för export, och du läser in den
          andra sidans kalender. Uppdateringen sker inte direkt.
        </Faq>
        <Faq q="Tar StayBoost provision på hyran?">
          Nej. <a href="/bokningssystem-utan-provision">Se vilka avgifter som finns kvar</a>.
        </Faq>
      </section>
    </BookingGuide>
  );
}
