import { useRef, useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Check } from "lucide-react";
import { ANALYTICS_CTAS, ANALYTICS_SURFACES, trackCtaClicked } from "@/lib/analytics";

const VIEWS = [
  {
    id: "booking",
    tab: "Bokningen",
    title: "Från intresse till bokad vistelse.",
    body: "Gästen ser vad som finns ledigt, väljer boende och tillval och går vidare till betalning. Du bestämmer priser, regler och vilka uppgifter som behövs.",
    points: [
      "Inbäddat på din hemsida",
      "Boende och tillval i samma bokning",
      "Gästuppgifter som du kan anpassa",
    ],
    link: "/produkten/boka",
    cta: "Prova att boka som gäst",
  },
  {
    id: "guest",
    tab: "Gästen",
    title: "Allt inför vistelsen, på ett ställe.",
    body: "Samla incheckning, praktisk information och tillval på gästens egen sida. Gästen öppnar länken i mobilen och hittar det som behövs inför ankomsten.",
    points: [
      "Information som hör till bokningen",
      "Dina egna texter och tillval",
      "Ingen app att ladda ner",
    ],
    link: "/produkten/gast",
    cta: "Öppna gästens sida",
  },
  {
    id: "host",
    tab: "Din arbetsdag",
    title: "Vet vad som behöver göras i dag.",
    body: "Se ankomster, avresor och beställningar tillsammans. Följ bokningarna och ge personalen en tydlig överblick över dagens arbete.",
    points: [
      "Bokningar och kalender samlade",
      "Ankomster, avresor och uppgifter",
      "Underlag till bokföringen",
    ],
    link: "/produkten/dagsoversikt",
    cta: "Prova dagsöversikten",
  },
] as const;

export function ProductShowcase() {
  const [selected, setSelected] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const view = VIEWS[selected];
  const onKey = (event: KeyboardEvent) => {
    let next = selected;
    if (event.key === "ArrowRight") next = (selected + 1) % VIEWS.length;
    else if (event.key === "ArrowLeft") next = (selected + VIEWS.length - 1) % VIEWS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = VIEWS.length - 1;
    else return;
    event.preventDefault();
    setSelected(next);
    buttons.current[next]?.focus();
  };
  return (
    <section
      id="produkten"
      className="sales-section sales-product"
      aria-labelledby="product-heading"
    >
      <div className="sales-container">
        <div className="sales-section-heading">
          <p className="sales-kicker">Mer än en boka-knapp</p>
          <h2 id="product-heading">
            Lätt att boka.
            <br />
            <em>Enkelt att vara värd.</em>
          </h2>
          <p>En sammanhängande väg från den första bokningen till den sista utcheckningen.</p>
        </div>
        <div
          role="tablist"
          aria-label="Utforska StayBoost"
          className="sales-product-tabs"
          onKeyDown={onKey}
        >
          {VIEWS.map((item, index) => (
            <button
              key={item.id}
              id={`product-tab-${item.id}`}
              role="tab"
              type="button"
              aria-selected={selected === index}
              aria-controls="product-panel"
              tabIndex={selected === index ? 0 : -1}
              ref={(element) => {
                buttons.current[index] = element;
              }}
              onClick={() => setSelected(index)}
            >
              <span aria-hidden="true">0{index + 1}</span>
              {item.tab}
            </button>
          ))}
        </div>
        <div
          role="tabpanel"
          id="product-panel"
          aria-labelledby={`product-tab-${view.id}`}
          className="sales-product-panel"
          tabIndex={0}
        >
          <div className="sales-product-description">
            <h3>{view.title}</h3>
            <p>{view.body}</p>
            <ul>
              {view.points.map((point) => (
                <li key={point}>
                  <Check size={17} aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
            <Link
              to={view.link}
              className="sales-text-link"
              onClick={() =>
                trackCtaClicked({
                  surface: ANALYTICS_SURFACES.LANDING,
                  cta: ANALYTICS_CTAS.DEMO,
                  location: `product_${view.id}`,
                })
              }
            >
              {view.cta}
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <span className="sales-demo-note">Demon visar exempeldata. Inget konto behövs.</span>
          </div>
          <div className="sales-workspace-preview">
            <div className="sales-workspace-heading">
              <strong>
                {selected === 0
                  ? "Dina direktbokningar"
                  : selected === 1
                    ? "Din vistelse"
                    : "Dagens översikt"}
              </strong>
              <span>Exempeldata</span>
            </div>
            {selected === 0 ? <BookingRows /> : selected === 1 ? <GuestRows /> : <TodayRows />}
          </div>
        </div>
      </div>
    </section>
  );
}

function BookingRows() {
  return (
    <>
      <div className="sales-workspace-summary">
        <span>Juni</span>
        <strong>En tydlig plats för varje bokning.</strong>
      </div>
      <div className="sales-booking-row">
        <div>
          <span className="sales-date">12–14</span>
          <strong>
            Glampingtältet<small>2 gäster · Sen utcheckning</small>
          </strong>
        </div>
        <span className="sales-status">Bekräftad</span>
      </div>
      <div className="sales-booking-row">
        <div>
          <span className="sales-date">14–17</span>
          <strong>
            Stugan<small>2 vuxna · 1 barn</small>
          </strong>
        </div>
        <span className="sales-status">Bekräftad</span>
      </div>
      <div className="sales-workspace-note">Boende, gäster och tillval hör ihop.</div>
    </>
  );
}

function GuestRows() {
  return (
    <>
      <div className="sales-workspace-summary">
        <span>12–14 juni · Glampingtältet</span>
        <strong>Välkommen till din vistelse.</strong>
      </div>
      <dl className="sales-guest-rows">
        <div>
          <dt>Incheckning</dt>
          <dd>Från kl. 15.00</dd>
        </div>
        <div>
          <dt>Din bokning</dt>
          <dd>2 nätter · 2 gäster</dd>
        </div>
        <div>
          <dt>Ditt tillval</dt>
          <dd>Sen utcheckning</dd>
        </div>
      </dl>
      <div className="sales-workspace-note">
        Praktisk information nära till hands, även på mobilen.
      </div>
    </>
  );
}

function TodayRows() {
  return (
    <>
      <div className="sales-workspace-summary">
        <span>Fredag 12 juni</span>
        <strong>Redo för nästa gäst.</strong>
      </div>
      <div className="sales-task-row">
        <span className="sales-task-time">11.00</span>
        <div>
          <strong>Stugan checkar ut</strong>
          <small>Städning efter avresa</small>
        </div>
        <span className="sales-status sales-status-neutral">Avresa</span>
      </div>
      <div className="sales-task-row">
        <span className="sales-task-time">15.00</span>
        <div>
          <strong>Glampingtältet checkar in</strong>
          <small>2 gäster · Fika beställd</small>
        </div>
        <span className="sales-status">Ankomst</span>
      </div>
      <div className="sales-workspace-note">
        Dagens ankomster, avresor och tillval i samma överblick.
      </div>
    </>
  );
}
