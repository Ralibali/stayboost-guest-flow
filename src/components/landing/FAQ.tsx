import { Plus } from "lucide-react";
import { amountForPlan } from "../../../supabase/functions/_shared/saas-stripe";

const price = (plan: "booking" | "all", interval: "month" | "year") =>
  (amountForPlan(plan, interval) / 100).toLocaleString("sv-SE");

const ITEMS = [
  {
    open: true,
    q: "Kan gästen boka direkt på min egen hemsida?",
    a: "Ja. Du kan bädda in StayBoosts bokningsformulär på din hemsida. Gästen väljer datum, boende och tillval i flödet. Vid kortbetalning öppnas Stripe Checkout och gästen kommer sedan tillbaka till bokningen. Prova gärna två nätter med och utan sen utcheckning i demon och jämför totalpriset. Demon använder exempeldata. Kontrollera dina egna priser och lediga datum innan du öppnar för bokningar.",
    links: [
      { href: "/produkten/boka", label: "Prova bokningen som gäst" },
      {
        href: "/blogg/testa-bokningsflode-fore-direktbokning",
        label: "Checklista inför första direktbokningen",
      },
    ],
  },
  {
    open: true,
    q: "Vilken bokningsmotor passar en liten glamping med tre tält?",
    a: `För direktbokning på din egen hemsida räcker StayBoosts abonnemang Bokningssystem. Lägg upp varje tält med eget pris och lediga datum. Bädda in formuläret och prova att välja samma helg för två olika tält. Kontrollera att rätt pris visas för varje tält. Vid nyteckning kostar abonnemanget ${price("booking", "month")} kr/mån för alla tre tälten på samma anläggning. Sms är frivilligt och kostar 2 kr per levererat sms. Priserna är exklusive moms. Betalavgifter tillkommer.`,
    links: [
      { href: "/app/login?mode=up", label: "Prova gratis i 30 dagar utan kort" },
      {
        href: "#case-study",
        label: "Se resultat från vår egen anläggning, Bergs Slussar Glamping",
      },
    ],
  },
  {
    q: "Vad kostar StayBoost per månad eller år?",
    a: `För nya avtal kostar Bokningssystem ${price("booking", "month")} kr per månad eller ${price("booking", "year")} kr per år. Allt i ett kostar ${price("all", "month")} kr per månad eller ${price("all", "year")} kr per år. Priserna är exklusive moms. Du väljer månads- eller årsbetalning. Betalleverantörens avgifter tillkommer. Äldre abonnemang behåller sitt avtalade pris.`,
    links: [
      {
        href: "/vad-kostar-bokningssystem-stugor",
        label: "Jämför priset med Sirvoy för 1, 3 och 10 stugor",
      },
    ],
  },
  {
    q: "Kan jag anpassa bokningsformuläret?",
    a: "Ja. Du kan ändra logotyp, färg, rubriker och knapptext, välja vilka gästuppgifter som är obligatoriska, frivilliga eller dolda och lägga till egna frågor. Adress är obligatorisk som standard men kan ändras av dig i inställningarna.",
  },
  {
    q: "Hur fungerar de 30 gratis dagarna?",
    a: "Du startar provperioden genom att registrera dig och lägga upp din anläggning. Inget betalkort behövs vid registreringen. När du är redo väljer du abonnemang i inställningarna. Produktdemon visar exempeldata. Den går att prova direkt utan konto.",
  },
  {
    q: "Vad händer när provperioden tar slut?",
    a: "Om du inte har valt ett abonnemang pausas bokningssidan för nya bokningar efter provperioden. Dina uppgifter och befintliga bokningar finns kvar. Väljer du ett abonnemang under provperioden sker den första betalningen när provperioden är slut. Du kan säga upp abonnemanget till nästa faktureringsperiod; en redan betald period återbetalas inte.",
  },
  {
    q: "Kan jag behålla mitt nuvarande bokningssystem?",
    a: "Ja. Boka en genomgång med oss om du vill använda merförsäljningen tillsammans med din nuvarande bokningslösning. Vi går igenom upplägg och aktivering. Kalenderkopplingar via iCal kan föra över tillgänglighet, men uppdateras inte i realtid. StayBoost är inte en kanalhanterare för Booking.com eller Airbnb. Kontrollera kalenderkopplingarna och importerade bokningar innan du byter system.",
    links: [{ href: "/produkten/kanaler", label: "Så fungerar en kalenderkoppling med iCal" }],
  },
  {
    q: "Tillkommer avgifter utöver månadspriset?",
    a: "Priserna är exklusive moms. Med Bokningssystem väljer du själv om du vill skicka sms till gästerna. Efter aktivering kostar varje levererat sms 2 kr. Avgiften tas upp på nästa ordinarie abonnemangsfaktura. I Allt i ett ingår sms och StayBoost tar ingen avgift per tillvalsköp. Betalleverantörens avgifter tillkommer. Separat merförsäljning kostar 2 procent per tillvalsköp utan fast månadsavgift. Boka en genomgång för att aktivera det upplägget.",
  },
  {
    q: "Hur får jag betalt för en bokning?",
    a: "Du ansluter Stripe för att ta emot kortbetalningar. Betalningen går till det Stripe-konto som är kopplat till anläggningen. Utbetalning och betalavgift hanteras enligt ditt avtal med Stripe. Konfigurera och kontrollera betalningen innan bokningssidan öppnas.",
  },
  {
    q: "Behöver gästerna skapa konto eller ladda ner en app?",
    a: "Nej. Bokningen sker i webbläsaren. Gästen får tillgång till boknings- och vistelseinformation via en personlig länk och behöver inte installera en app.",
  },
  {
    q: "Vilka tillval kan jag erbjuda?",
    a: "Du lägger upp tillvalen som passar ditt boende, till exempel sen utcheckning, fikapåse eller husdjur. Du styr pris, beskrivning, vilka boenden tillvalet gäller för och när det får köpas. Gästen ser vad som valts och hur totalpriset påverkas.",
  },
  {
    q: "Kan jag få ut underlag till bokföringen?",
    a: "Ja. I admin kan du välja period och exportera bokföringsunderlag, bland annat i SIE-format och CSV. Kontrollera konton och momsinställningar med den som sköter din bokföring innan underlaget importeras.",
  },
  {
    q: "Kan jag få hjälp innan jag bestämmer mig?",
    a: "Ja. Prova produktdemon eller boka en kostnadsfri genomgång på 20 minuter. Vi går igenom din verksamhet, bokningsflödet och vad som behöver vara klart innan du börjar ta emot gäster genom StayBoost.",
  },
];

export function FAQ() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: ITEMS.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
  return (
    <section id="faq" className="sales-section sales-faq" aria-labelledby="faq-heading">
      <div className="sales-container">
        <div className="sales-section-heading">
          <p className="sales-kicker">Bra att veta</p>
          <h2 id="faq-heading">
            Frågorna före
            <br />
            första bokningen.
          </h2>
        </div>
        <div className="sales-faq-list">
          {ITEMS.map((item) => (
            <details key={item.q} open={item.open}>
              <summary>
                {item.q}
                <Plus size={20} aria-hidden="true" />
              </summary>
              <p>
                {item.a}
                {item.links && (
                  <span className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                    {item.links.map(({ href, label }) => (
                      <a key={href} href={href} className="underline underline-offset-4">
                        {label}
                      </a>
                    ))}
                  </span>
                )}
              </p>
            </details>
          ))}
        </div>
        <p className="mt-6 text-sm">
          <a href="#pris" className="underline underline-offset-4">
            Jämför planerna och vad som ingår
          </a>
          {" · "}
          <a href="/villkor" className="underline underline-offset-4">
            Läs abonnemangsvillkoren
          </a>
        </p>
      </div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
    </section>
  );
}
