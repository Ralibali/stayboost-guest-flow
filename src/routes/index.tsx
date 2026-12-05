import { useRef } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowDown, ArrowRight, Check, Menu } from "lucide-react";
import { BookingPreview } from "@/components/landing/BookingPreview";
import { ProductShowcase } from "@/components/landing/ProductShowcase";
import { FAQ } from "@/components/landing/FAQ";
import { StickyMobileCTA } from "@/components/landing/StickyMobileCTA";
import { SignupCta } from "@/components/landing/SignupCta";
import { CaseStudy } from "@/components/landing/CaseStudy";
import { BookFounder } from "@/components/landing/BookFounder";
import { RevenueCalculator } from "@/components/landing/RevenueCalculator";
import { ANALYTICS_CTAS, ANALYTICS_SURFACES, trackCtaClicked } from "@/lib/analytics";
import { canonicalUrl } from "@/lib/site-url";
import { getSoftwareApplicationSchema } from "@/lib/seo";
import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";
import "@/components/landing/sales.css";

const TITLE = "Bokningssystem för glamping, stugor & B&B | StayBoost";
const DESCRIPTION =
  "Ta emot direktbokningar på din hemsida, sälj tillval och samla gästinformation i StayBoost. Bokningssystem för små boenden. Prova gratis i 30 dagar utan kort.";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: canonicalUrl("/") },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "google-site-verification", content: "qQp-5rS0NEPk0bognvzXuH7kaRD1etXS99sMYZKbq_Y" },
    ],
    links: [{ rel: "canonical", href: canonicalUrl("/") }],
    scripts: [
      { type: "application/ld+json", children: JSON.stringify(getSoftwareApplicationSchema()) },
    ],
  }),
});

function Index() {
  return (
    <div className="sales-page">
      <a href="#main-content" className="sales-skip-link">
        Till innehållet
      </a>
      <div className="sales-announcement">Prova StayBoost i 30 dagar. Inget kort behövs.</div>
      <Header />
      <main id="main-content">
        <Hero />
        <ValueStrip />
        <ProductShowcase />
        <HowItWorks />
        <Pricing />
        <RevenueCalculator />
        <CaseStudy />
        <FAQ />
        <BookFounder />
        <section className="sales-final" aria-labelledby="final-heading">
          <div className="sales-container">
            <p className="sales-kicker">Nästa gäst kan boka direkt hos dig.</p>
            <h2 id="final-heading">
              Gör plats för fler
              <br className="hidden sm:block" /> egna bokningar.
            </h2>
            <SignupCta location="final" variant="dark" className="mt-8" />
          </div>
        </section>
      </main>
      <Footer />
      <StickyMobileCTA />
    </div>
  );
}

const NAV_ITEMS = [
  { href: "#produkten", label: "Bokningssystemet" },
  { href: "#pris", label: "Priser" },
  { href: "#sa-funkar-det", label: "Så fungerar det" },
  { href: "#faq", label: "Vanliga frågor" },
];

function Header() {
  const menu = useRef<HTMLDetailsElement>(null);
  const closeMenu = () => {
    if (menu.current) menu.current.open = false;
  };
  return (
    <header className="sales-header">
      <div className="sales-container flex min-h-20 items-center justify-between gap-4">
        <a href="#" className="sales-wordmark" aria-label="StayBoost, till toppen">
          StayBoost<span aria-hidden="true">.</span>
        </a>
        <nav className="hidden items-center gap-6 text-sm lg:flex" aria-label="Huvudmeny">
          {NAV_ITEMS.slice(0, 3).map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
          <Link
            to="/produkten"
            onClick={() =>
              trackCtaClicked({
                surface: ANALYTICS_SURFACES.LANDING,
                cta: ANALYTICS_CTAS.DEMO,
                location: "oversikt",
              })
            }
          >
            Prova demon
          </Link>
        </nav>
        <div className="flex items-center gap-3 sm:gap-5">
          <Link to="/app/login" className="hidden text-sm font-medium sm:inline-flex">
            Logga in
          </Link>
          <Link
            to="/app/login"
            search={{ mode: "up" }}
            className="sales-button sales-button-small"
            onClick={() =>
              trackCtaClicked({
                surface: ANALYTICS_SURFACES.LANDING,
                cta: ANALYTICS_CTAS.PROVA_GRATIS,
                location: "header",
              })
            }
          >
            Prova gratis <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <details
            ref={menu}
            className="sales-mobile-menu lg:hidden"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                closeMenu();
                menu.current?.querySelector("summary")?.focus();
              }
            }}
          >
            <summary aria-label="Öppna menyn">
              <Menu size={23} aria-hidden="true" />
            </summary>
            <nav aria-label="Mobilmeny" onClick={closeMenu}>
              {NAV_ITEMS.map((item) => (
                <a key={item.href} href={item.href}>
                  {item.label}
                </a>
              ))}
              <Link to="/produkten">Prova produktdemon</Link>
              <Link to="/blogg">Guider för boendeägare</Link>
              <Link to="/app/login">Logga in</Link>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section id="hero-form" className="sales-hero">
      <div className="sales-container sales-hero-grid">
        <div className="sales-hero-copy">
          <p className="sales-kicker">
            <span aria-hidden="true" /> För glamping, stugor och B&B
          </p>
          <h1>
            Ditt boende.
            <br />
            <em>Dina bokningar.</em>
          </h1>
          <p className="sales-hero-description">
            Låt gästen boka på din egen hemsida, välja det lilla extra och betala direkt. Ett
            bokningssystem som ger dig tid att vara värd.
          </p>
          <SignupCta location="hero" />
          <a href="#pris" className="sales-hero-price">
            Bokningssystem från {amountForPlan("booking", "month") / 100} kr/mån exkl. moms{" "}
            <ArrowDown size={14} aria-hidden="true" />
          </a>
        </div>
        <div className="sales-hero-stage">
          <BookingPreview />
        </div>
      </div>
      <div className="sales-container sales-hero-footnote">
        <p>
          Utvecklat utifrån vår egen vardag på <a href="#case-study">Bergs Slussar Glamping</a>.
        </p>
        <span>Små boenden. Hela gästresan.</span>
      </div>
    </section>
  );
}

function ValueStrip() {
  return (
    <div className="sales-value-strip">
      <ul className="sales-container">
        {[
          "Bokning på din hemsida",
          "Dina priser och villkor",
          "Tillval i samma flöde",
          "Ingen app för gästen",
        ].map((item) => (
          <li key={item}>
            <Check size={17} aria-hidden="true" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function HowItWorks() {
  const steps = [
    {
      title: "Lägg in ditt boende",
      body: "Välj boenden, priser och regler. Anpassa bilder, färger, gästuppgifter och bokningsvillkor efter din verksamhet.",
    },
    {
      title: "Gör bokningen till din",
      body: "Lägg bokningsformuläret på din hemsida. Koppla betalning och välj vilka tillval gästerna ska kunna köpa.",
    },
    {
      title: "Kontrollera och öppna",
      body: "Startguiden visar vad som återstår. Kontrollera tillgänglighet, betalning och gästinformation innan du tar emot bokningar.",
    },
  ];
  return (
    <section id="sa-funkar-det" className="sales-section sales-setup">
      <div className="sales-container">
        <div className="sales-section-heading">
          <p className="sales-kicker">Från konto till första bokning</p>
          <h2>
            Börja med ditt boende.
            <br />
            Bygg vidare i din takt.
          </h2>
        </div>
        <ol className="sales-steps">
          {steps.map((step, index) => (
            <li key={step.title}>
              <span className="sales-step-number" aria-hidden="true">
                0{index + 1}
              </span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
        <a href="#boka-samtal" className="sales-text-link">
          Vill du ha hjälp att flytta? Boka en genomgång <ArrowRight size={17} aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}

// Current live prices: 449 kr for booking, 499 kr for all-in-one. Read from
// billing so an approved price change cannot leave stale marketing cards.
const PLANS = [
  {
    key: "upsell",
    name: "Merförsäljning",
    description: "För dig som redan har ett bokningssystem.",
    price: null,
    unit: "per tillvalsköp",
    features: [
      "Gästsida med dina tillval",
      "Sms och e-post ingår",
      "Samlad överblick över beställningar",
      "Ingen fast månadsavgift",
    ],
  },
  {
    key: "booking",
    name: "Bokningssystem",
    description: "För dig som vill ta emot egna bokningar.",
    price: amountForPlan("booking", "month") / 100,
    unit: "kr/mån",
    features: [
      "Bokningsformulär på din hemsida",
      "Kalender, priser och kampanjkoder",
      "Gästuppgifter och digital incheckning",
      "Dagsöversikt och bokföringsexport",
    ],
  },
  {
    key: "all",
    name: "Allt i ett",
    description: "Bokning och merförsäljning, tillsammans.",
    price: amountForPlan("all", "month") / 100,
    unit: "kr/mån",
    features: [
      "Allt i Bokningssystem",
      "Allt i Merförsäljning",
      "Ingen StayBoost-avgift per tillvalsköp",
      "Sms och e-post ingår",
    ],
  },
] as const;

function Pricing() {
  return (
    <section id="pris" className="sales-section sales-pricing" aria-labelledby="pricing-heading">
      <div className="sales-container">
        <div className="sales-section-heading">
          <p className="sales-kicker">Tydligt från början</p>
          <h2 id="pricing-heading">
            Välj det som passar
            <br />
            din verksamhet.
          </h2>
          <p>Prova gratis i 30 dagar. Inget kort, ingen startavgift och ingen bindningstid.</p>
        </div>
        <div className="sales-price-grid">
          {PLANS.filter((plan) => plan.key !== "upsell").map((plan) => (
            <article
              key={plan.key}
              className={`sales-price-card ${plan.key === "all" ? "sales-price-card-featured" : ""}`}
              aria-labelledby={`plan-${plan.key}`}
            >
              <div className="sales-plan-label">
                {plan.key === "all"
                  ? "Bokning + merförsäljning"
                  : plan.key === "booking"
                    ? "Direktbokning"
                    : "Behåll ditt nuvarande system"}
              </div>
              <h3 id={`plan-${plan.key}`}>{plan.name}</h3>
              <p>{plan.description}</p>
              <div className="sales-plan-price">
                <strong>{plan.price === null ? "2 %" : plan.price}</strong>
                <span>{plan.unit}</span>
              </div>
              <p className="sales-plan-tax">
                {plan.price === null
                  ? "På tillval som gästen köper"
                  : "Exkl. moms · månadsvis betalning"}
              </p>
              <ul>
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <Check size={17} aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <Link
                to="/app/login"
                search={{ mode: "up" }}
                className={`sales-button ${plan.key === "all" ? "sales-button-lime" : "sales-button-outline"}`}
                onClick={() =>
                  trackCtaClicked({
                    surface: ANALYTICS_SURFACES.LANDING,
                    cta: ANALYTICS_CTAS.PROVA_GRATIS,
                    location: `pricing_${plan.key}`,
                  })
                }
              >
                Prova gratis i 30 dagar <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </article>
          ))}
        </div>
        <div className="sales-pricing-upsell">
          <div>
            <h3>Har du redan ett bokningssystem?</h3>
            <p>
              Börja med merförsäljning. Gästsida, tillval, sms och e-post utan fast månadsavgift.
            </p>
          </div>
          <div>
            <strong>2 %</strong>
            <span>per tillvalsköp</span>
          </div>
          <Link
            to="/app/login"
            search={{ mode: "up" }}
            className="sales-button sales-button-outline"
            onClick={() =>
              trackCtaClicked({
                surface: ANALYTICS_SURFACES.LANDING,
                cta: ANALYTICS_CTAS.PROVA_GRATIS,
                location: "pricing_upsell",
              })
            }
          >
            Prova merförsäljning <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <div className="sales-pricing-note">
          <p>
            Du väljer abonnemang när du är redo. Betalleverantörens avgifter tillkommer.
            Kalenderkopplingar via iCal ersätter inte en fullständig kanalhanterare.
          </p>
          <a href="#faq">
            Frågor om pris eller byte? <ArrowRight size={15} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="sales-footer">
      <div className="sales-container sales-footer-grid">
        <div>
          <a href="#" className="sales-wordmark">
            StayBoost<span aria-hidden="true">.</span>
          </a>
          <p>
            Bokning, tillval och gästinformation.
            <br />
            För dig som driver ett litet boende.
          </p>
          <a href="mailto:info@auroramedia.se">info@auroramedia.se</a>
        </div>
        <nav aria-label="Produkten">
          <h2>StayBoost</h2>
          <a href="#produkten">Bokningssystemet</a>
          <a href="#pris">Priser</a>
          <Link
            to="/produkten"
            onClick={() =>
              trackCtaClicked({
                surface: ANALYTICS_SURFACES.LANDING,
                cta: ANALYTICS_CTAS.OPPN_A_PRODUKTDEMON,
                location: "footer",
              })
            }
          >
            Öppna produktdemon
          </Link>
          <Link to="/blogg">Guider för små boenden</Link>
          <Link to="/app/login">Logga in</Link>
        </nav>
        <nav aria-label="Villkor och integritet">
          <h2>Bra att veta</h2>
          <Link to="/villkor">Användarvillkor</Link>
          <Link to="/integritetspolicy">Integritetspolicy</Link>
          <Link to="/cookies">Cookies</Link>
          <Link to="/dpa">Personuppgiftsbiträdesavtal</Link>
          <a href="#boka-samtal">Boka en genomgång</a>
        </nav>
      </div>
      <div className="sales-container sales-footer-bottom">
        © {new Date().getFullYear()} Aurora Media AB · Linköping, Sverige
      </div>
    </footer>
  );
}
