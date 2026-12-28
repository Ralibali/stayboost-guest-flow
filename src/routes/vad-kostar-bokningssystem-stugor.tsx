import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { EditorialLayout } from "@/components/EditorialLayout";
import { SmsCostExample } from "@/components/SmsCostExample";
import {
  PLAN_PRICES,
  PRICES_CHECKED_AT,
  SIRVOY_PRICING_URL,
  SIRVOY_PRO,
  SIRVOY_STARTER,
  STAYBOOST_ALL,
  STAYBOOST_BOOKING,
  UNIT_COUNTS,
  priceRange,
  type PlanPrice,
} from "@/content/booking-system-prices";
import { ANALYTICS_CTAS, trackCtaClicked } from "@/lib/analytics";
import { canonicalUrl } from "@/lib/site-url";

const SMS_PRICE_KR = 2;
const PATH = "/vad-kostar-bokningssystem-stugor";
const CHECKED_DATE = new Intl.DateTimeFormat("sv-SE", {
  dateStyle: "long",
  timeZone: "UTC",
}).format(new Date(PRICES_CHECKED_AT));
const HEADING = "Vad kostar ett bokningssystem för stugor?";
const TITLE = `${HEADING} | StayBoost`;
const RANGE = priceRange(3);
const DESCRIPTION = `Tre stugor kostar ${RANGE.lowest}–${RANGE.highest} kr i månaden hos StayBoost och Sirvoy. Jämför priset för 1, 3 och 10 stugor och se vad kalenderkoppling kostar.`;

export const Route = createFileRoute("/vad-kostar-bokningssystem-stugor")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: HEADING },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: canonicalUrl(PATH) },
      { property: "og:type", content: "article" },
      { name: "twitter:title", content: HEADING },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    links: [{ rel: "canonical", href: canonicalUrl(PATH) }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "StayBoost", item: canonicalUrl("/") },
            { "@type": "ListItem", position: 2, name: HEADING, item: canonicalUrl(PATH) },
          ],
        }).replaceAll("<", "\\u003c"),
      },
    ],
  }),
  component: PriceGuide,
});

// Priset för tre stugor i den billigaste planen som täcker behovet.
const NEEDS: { need: string; stayboost: PlanPrice | null; sirvoy: PlanPrice }[] = [
  { need: "Bokning på din hemsida", stayboost: STAYBOOST_BOOKING, sirvoy: SIRVOY_STARTER },
  { need: "… och kalenderkoppling (iCal)", stayboost: STAYBOOST_BOOKING, sirvoy: SIRVOY_PRO },
  { need: "… och tillval, som frukost", stayboost: STAYBOOST_ALL, sirvoy: SIRVOY_STARTER },
  { need: "… och kanalhanterare", stayboost: null, sirvoy: SIRVOY_PRO },
];

function PriceGuide() {
  return (
    <EditorialLayout>
      <article className="text-base leading-8">
        <h1 className="mb-5 text-3xl font-semibold leading-tight sm:text-4xl">{HEADING}</h1>
        <p className="mb-8 text-sm">
          Priser avlästa <time dateTime={PRICES_CHECKED_AT}>{CHECKED_DATE}</time> · AI-assisterad
          text
        </p>
        <p className="mb-8 text-lg">
          För tre stugor ligger priset mellan {RANGE.lowest} och {RANGE.highest} kronor i månaden
          hos StayBoost och Sirvoy. Det som skiljer mest är om du vill koppla kalendern till
          Booking.com eller Airbnb. Vi gör StayBoost, så vi visar också när Sirvoy är billigare.
        </p>

        <Section heading="Pris för tre stugor, efter vad du behöver">
          <table className="w-full text-left text-sm leading-6">
            <thead>
              <tr className="border-b-2 border-[color:var(--ink)]">
                <th scope="col" className="w-[42%] py-3 pr-3 font-semibold">
                  Du behöver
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
              {NEEDS.map(({ need, stayboost, sirvoy }) => (
                <tr key={need} className="border-b border-[color:var(--line)] align-top">
                  <th scope="row" className="py-3 pr-3 font-normal">
                    {need}
                  </th>
                  <td className="bg-[color:var(--card)] px-3 py-3">
                    {stayboost ? (
                      <PlanCell plan={stayboost} />
                    ) : (
                      <strong className="font-semibold">Finns inte</strong>
                    )}
                  </td>
                  <td className="py-3 pl-3">
                    <PlanCell plan={sirvoy} />
                  </td>
                </tr>
              ))}
              <tr className="border-b border-[color:var(--line)] align-top">
                <th scope="row" className="py-3 pr-3 font-normal">
                  Sms till gästen, per styck
                </th>
                <td className="bg-[color:var(--card)] px-3 py-3">
                  <strong className="block font-semibold">{SMS_PRICE_KR} kr</strong>
                  Ingår i Allt i ett
                </td>
                <td className="py-3 pl-3">
                  <strong className="block font-semibold">0,79 kr</strong>
                  0,70 kr i Pro
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-4 text-sm leading-6">
            Pris per månad vid månadsbetalning. StayBoosts priser är exklusive moms. På{" "}
            <TextLink href={SIRVOY_PRICING_URL}>Sirvoys prissida</TextLink> hittade vi ingen uppgift
            om moms. Betalleverantörens avgifter tillkommer hos båda.
          </p>
          <div className="mt-6 border-l-2 border-forest bg-card p-5">
            <p className="mb-3 leading-7">
              Hur ser gästen totalpriset? Välj två nätter och lägg till sen utcheckning. Demon visar
              tält med exempelpriser. Inget bokas eller debiteras.
            </p>
            <a className="btn-primary" href="/produkten/boka">
              Prova bokningen som gäst
            </a>
          </div>
        </Section>

        <Section heading="Så ändras priset med antalet stugor">
          <p className="mb-5">
            StayBoost har samma pris oavsett hur många stugor du lägger in. Sirvoys pris följer
            antalet enheter.
          </p>
          <table className="w-full text-left text-sm leading-6 tabular-nums">
            <thead>
              <tr className="border-b-2 border-[color:var(--ink)]">
                <th scope="col" className="w-[40%] py-3 pr-3 font-semibold">
                  Kronor per månad
                </th>
                {UNIT_COUNTS.map((units) => (
                  <th key={units} scope="col" className="px-2 py-3 text-right font-semibold">
                    {units} {units === 1 ? "stuga" : "stugor"}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PLAN_PRICES.map((plan) => (
                <tr
                  key={`${plan.vendor} ${plan.plan}`}
                  className={`border-b border-[color:var(--line)] ${
                    plan.vendor === "StayBoost" ? "bg-[color:var(--card)]" : ""
                  }`}
                >
                  <th scope="row" className="py-3 pl-2 pr-3 font-normal">
                    {plan.vendor} {plan.plan}
                  </th>
                  {UNIT_COUNTS.map((units) => (
                    <td key={units} className="px-2 py-3 text-right">
                      {plan.monthly[units] ?? <span aria-label="Går inte att köpa">–</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <SmsCostExample smsPrice={SMS_PRICE_KR} />
        </Section>

        <Section heading="Välj så här">
          <ul className="list-disc space-y-4 pl-6">
            <li>
              <strong className="font-semibold">En stuga och bara egna bokningar.</strong> Sirvoy
              Free kostar ingenting för en enhet.
            </li>
            <li>
              <strong className="font-semibold">
                Flera stugor som också ligger på Booking.com eller Airbnb.
              </strong>{" "}
              Kalenderkopplingen ingår i StayBoost Bokningssystem. Hos Sirvoy finns den i Pro.
            </li>
            <li>
              <strong className="font-semibold">Många bokningar från flera kanaler.</strong> Välj en
              kanalhanterare, till exempel i Sirvoy Pro. StayBoost är inte en kanalhanterare. En
              kalenderkoppling uppdateras med fördröjning, så två gäster kan hinna boka samma natt.{" "}
              <TextLink href="/produkten/kanaler">Läs hur iCal fungerar</TextLink>.
            </li>
          </ul>
          <p className="mt-5">
            Vi har inte jämfört support, språk eller rapporter. Prova båda innan du väljer. Har du
            campingstugor eller några få platser?{" "}
            <TextLink href="/bokningssystem-camping">
              Läs vad StayBoost klarar för en liten camping
            </TextLink>
            .
          </p>
        </Section>

        <Section heading="Vad får systemet kosta?">
          <p>
            Jämför med provisionen du betalar i dag. Säg att du får fem bokningar i månaden på 2 500
            kronor genom en kanal som tar 15 procent. Då går 1 875 kronor till kanalen. Bokar två av
            gästerna på din egen sida i stället slipper du 750 kronor, före kortavgifter. Siffrorna
            är ett påhittat exempel.{" "}
            <TextLink href="/#calculator-heading">Räkna med dina egna</TextLink>. Se även{" "}
            <TextLink href="/bokningssystem-utan-provision">
              vilka avgifter som finns kvar vid direktbokning
            </TextLink>
            .
          </p>
        </Section>

        <Section heading="Byta från Sirvoy till StayBoost">
          <p className="mb-5">
            Exportera Booking content och Basic info från Sirvoy och läs in filerna i StayBoost. Du
            kopplar varje rum till rätt stuga och granskar bokningarna innan du importerar dem.
            Avbokade vistelser följer inte med. Gästerna får inga nya meddelanden förrän du slår på
            dem.
          </p>
          <p>
            Behåll Sirvoy tills du har kontrollerat lediga nätter, betalning och bekräftelse.{" "}
            <TextLink href="/alternativ-till-sirvoy">Bedöm om ett byte passar ditt boende</TextLink>{" "}
            och följ{" "}
            <TextLink href="/blogg/testa-bokningsflode-fore-direktbokning">
              checklistan för bokningsflödet
            </TextLink>
            .
          </p>
        </Section>

        <Section heading="Vanliga frågor">
          <Question question="Finns det gratis bokningssystem för stugor?">
            Ja. Sirvoy Free kostar 0 kronor för en enhet. StayBoost har ingen gratisplan, men du
            provar gratis i 30 dagar.{" "}
            <TextLink href="/gratis-bokningssystem-boende">
              Se skillnaden mellan gratisplan och provperiod
            </TextLink>
            .
          </Question>
          <Question question="Tar systemen provision på bokningen?">
            Nej. Varken StayBoost eller Sirvoy tar provision på bokningar från din egen hemsida.
            Booking.com och Airbnb tar betalt enligt sina egna avtal.
          </Question>
          <Question question="Behöver jag lämna kortuppgifter för att prova?">
            Nej. StayBoost är gratis i 30 dagar och Sirvoy i 14 dagar, båda utan kort.
          </Question>
        </Section>

        <a
          className="btn-primary mt-10 inline-block"
          href="/app/login?mode=up"
          onClick={() =>
            trackCtaClicked({
              surface: "prisguide",
              cta: ANALYTICS_CTAS.PROVA_GRATIS,
              location: "price_guide",
            })
          }
        >
          Prova StayBoost gratis i 30 dagar
        </a>
      </article>
    </EditorialLayout>
  );
}

function PlanCell({ plan }: { plan: PlanPrice }) {
  return (
    <>
      <strong className="block font-semibold">{plan.monthly[3]} kr</strong>
      {plan.plan}
    </>
  );
}

function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-2xl font-semibold leading-tight">{heading}</h2>
      {children}
    </section>
  );
}

function Question({ question, children }: { question: string; children: ReactNode }) {
  return (
    <div className="mt-6">
      <h3 className="text-lg font-semibold leading-tight">{question}</h3>
      <p className="mt-2">{children}</p>
    </div>
  );
}

function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="underline underline-offset-4" href={href}>
      {children}
    </a>
  );
}
