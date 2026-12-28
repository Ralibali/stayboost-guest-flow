import { createFileRoute } from "@tanstack/react-router";
import { BookingGuide, Faq } from "@/components/BookingGuide";
import {
  PRICES_CHECKED_AT,
  SIRVOY_FREE,
  SIRVOY_PRICING_URL,
  SIRVOY_PRO,
  SIRVOY_STARTER,
  STAYBOOST_ALL,
  STAYBOOST_BOOKING,
  UNIT_COUNTS,
} from "@/content/booking-system-prices";
import { bookingGuideHead } from "@/lib/booking-guide-head";
import { BOOKING_MONTH, SIRVOY_CHECKED_DATE, SMS_PRICE_KR } from "@/lib/guide-prices";

export const Route = createFileRoute("/alternativ-till-sirvoy")({
  head: () =>
    bookingGuideHead(
      "/alternativ-till-sirvoy",
      "Alternativ till Sirvoy för mindre boenden",
      `StayBoost är ett alternativ till Sirvoy när gästerna mest bokar direkt. Från ${BOOKING_MONTH} kr/mån exkl. moms, 30 dagar gratis utan kort. Se också när Sirvoy är billigare.`,
    ),
  component: SirvoyGuide,
});

const ROWS: { label: string; stayboost: string; sirvoy: string }[] = [
  ...UNIT_COUNTS.map((units) => ({
    label: `Pris per månad, ${units} ${units === 1 ? "enhet" : "enheter"}`,
    stayboost: `${STAYBOOST_BOOKING.monthly[units]} kr`,
    sirvoy: [SIRVOY_FREE, SIRVOY_STARTER, SIRVOY_PRO]
      .filter((plan) => plan.monthly[units] !== null)
      .map((plan) => `${plan.plan} ${plan.monthly[units]} kr`)
      .join(", "),
  })),
  { label: "Bokning på egen hemsida", stayboost: "Ingår", sirvoy: "Finns" },
  { label: "Kalenderkoppling med iCal", stayboost: "Ingår", sirvoy: "I Pro" },
  { label: "Kanalhanterare", stayboost: "Finns inte", sirvoy: "I Pro" },
  {
    label: "Tillval, som frukost",
    stayboost: `I Allt i ett, ${STAYBOOST_ALL.monthly[3]} kr`,
    sirvoy: "Från Starter",
  },
  {
    label: "Sms till gästen",
    stayboost: `${SMS_PRICE_KR} kr styck, ingår i Allt i ett`,
    sirvoy: "Lägre styckpris",
  },
];

function SirvoyGuide() {
  return (
    <BookingGuide
      title="Alternativ till Sirvoy för mindre boenden"
      intro={`StayBoost är ett alternativ till Sirvoy för mindre boenden där de flesta gäster bokar direkt hos dig. Bokningssystemet kostar ${BOOKING_MONTH} kr i månaden exkl. moms oavsett antal rum, och du provar gratis i 30 dagar utan kort. Är du beroende av Sirvoys kanalhanterare ska du stanna kvar. StayBoost har ingen egen kanalhanterare.`}
      href="/produkten/boka"
      action="Prova direktbokning med exempeldata"
    >
      <section>
        <h2>StayBoost och Sirvoy sida vid sida</h2>
        <p>
          Vi gör StayBoost. Vi har inget samarbete med Sirvoy och får ingen ersättning därifrån.
          Sirvoys priser läste vi av den{" "}
          <time dateTime={PRICES_CHECKED_AT}>{SIRVOY_CHECKED_DATE}</time> på{" "}
          <a href={SIRVOY_PRICING_URL}>Sirvoys prissida</a>, i kronor med månadsbetalning.
          Kontrollera dem där innan du bestämmer dig.
        </p>
        <table className="mt-5 w-full text-left text-sm leading-6">
          <thead>
            <tr className="border-b-2 border-ink">
              <th scope="col" className="w-[36%] py-3 pr-3 font-semibold">
                Jämförelse
              </th>
              <th scope="col" className="px-3 py-3 font-semibold">
                StayBoost
              </th>
              <th scope="col" className="py-3 pl-3 font-semibold">
                Sirvoy
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.label} className="border-b border-line align-top">
                <th scope="row" className="py-3 pr-3 font-normal">
                  {row.label}
                </th>
                <td className="bg-card px-3 py-3">{row.stayboost}</td>
                <td className="py-3 pl-3">{row.sirvoy}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-sm leading-6">
          StayBoosts priser är exklusive moms och gäller abonnemanget Bokningssystem. Styckpriset
          för Sirvoys sms och fler räkneexempel finns i{" "}
          <a href="/vad-kostar-bokningssystem-stugor">prisguiden för 1, 3 och 10 stugor</a>.
        </p>
      </section>
      <section>
        <h2>När Sirvoy är bättre eller billigare</h2>
        <ul>
          <li>
            <strong>Du har en enda enhet.</strong> Sirvoy Free kostar {SIRVOY_FREE.monthly[1]} kr.
            StayBoost har ingen gratisplan.{" "}
            <a href="/gratis-bokningssystem-boende">Så skiljer sig gratisplan från provperiod</a>.
          </li>
          <li>
            <strong>Du klarar dig utan kalenderkoppling.</strong> Sirvoy Starter kostar{" "}
            {SIRVOY_STARTER.monthly[1]} kr för en enhet och {SIRVOY_STARTER.monthly[3]} kr för tre.
            Det är mindre än StayBoosts {BOOKING_MONTH} kr.
          </li>
          <li>
            <strong>Du skickar många sms.</strong> Sirvoys pris per sms är lägre än StayBoosts{" "}
            {SMS_PRICE_KR} kr.
          </li>
          <li>
            <strong>Du säljer genom flera kanaler.</strong> Kanalhanteraren finns i Sirvoy Pro.
            StayBoost har bara kalenderkoppling.
          </li>
        </ul>
        <p className="mt-4">
          StayBoost blir billigare när du har flera enheter och vill ha kalenderkoppling. Den ingår
          i {BOOKING_MONTH} kr, medan Sirvoy Pro kostar {SIRVOY_PRO.monthly[3]} kr för tre enheter
          och {SIRVOY_PRO.monthly[10]} kr för tio.
        </p>
      </section>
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
          I StayBoosts import från Sirvoy läser du in Sirvoys två CSV-exporter, kopplar rum till
          rätt boende och granskar bokningarna före import. Inga meddelanden skickas till gästerna
          när du importerar. Räkna både bokningar och upptagna nätter. En rad per bokning kan se
          rätt ut även om en natt hamnat fel.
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
          För hotell finns ett separat{" "}
          <a href="/bokningssystem-sma-hotell">prov för receptionens skiftbyte</a>.
        </p>
      </section>
      <section>
        <h2>Vanliga frågor</h2>
        <Faq q="Kan jag flytta mina bokningar från Sirvoy?">
          Ja. Du exporterar bokningarna från Sirvoy som CSV och läser in dem i StayBoost. Avbokade
          vistelser följer inte med.
        </Faq>
        <Faq q="Följer priser och regler med i flytten?">
          Importen flyttar vistelser. Priser, minsta antal nätter och stängda datum lägger du upp på
          nytt i StayBoost. Jämför sedan en provsökning i båda systemen.
        </Faq>
        <Faq q="Kan jag köra båda systemen en tid?">
          Ja. Behåll Sirvoy tills du har kontrollerat lediga nätter, betalning och bekräftelse. Låt
          bara ett av systemen sälja samma nätter.
        </Faq>
        <Faq q="Har StayBoost en gratisplan som Sirvoy Free?">
          Nej. Du provar gratis i 30 dagar. Sedan väljer du ett abonnemang eller slutar.
        </Faq>
      </section>
    </BookingGuide>
  );
}
