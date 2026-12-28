import type { ReactNode } from "react";
import { BOOKING_GUIDES } from "@/content/booking-guides";
import { ANALYTICS_CTAS, trackCtaClicked } from "@/lib/analytics";

export function EditorialLayout({ children }: { children: ReactNode }) {
  return (
    <div className="public-brand min-h-screen bg-white text-[color:var(--ink)]">
      <header className="border-b border-[color:var(--line)]">
        <nav
          aria-label="Huvudmeny"
          className="max-w-5xl mx-auto flex flex-wrap gap-x-6 gap-y-4 items-center px-5 py-5 text-sm"
        >
          <a href="/" className="public-wordmark">
            StayBoost<span aria-hidden="true">.</span>
          </a>
          <a className="underline" href="/blogg">
            Blogg
          </a>
          <a className="underline" href="/produkten">
            Produktdemo
          </a>
          <a className="underline" href="/#pris">
            Priser
          </a>
          <a
            className="btn-primary sm:ml-auto"
            href="/app/login?mode=up"
            onClick={() =>
              trackCtaClicked({
                surface: "blogg",
                cta: ANALYTICS_CTAS.PROVA_GRATIS,
                location: "blog_header",
              })
            }
          >
            Prova gratis
          </a>
        </nav>
      </header>
      <main className="max-w-3xl mx-auto px-5 py-12">{children}</main>
      <aside className="border-t border-[color:var(--line)] bg-[color:var(--card)] px-5 py-12">
        <div className="mx-auto flex max-w-3xl flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div className="max-w-md">
            <h2 className="font-[Fraunces] text-2xl">Låt gästen boka på din hemsida.</h2>
            <p className="mt-3 text-sm leading-6 text-ink/70">
              Samla bokningar, tillval och gästinformation i StayBoost. Prova gratis i 30 dagar utan
              kort.
            </p>
          </div>
          <a
            href="/app/login?mode=up"
            className="btn-primary shrink-0"
            onClick={() =>
              trackCtaClicked({
                surface: "blogg",
                cta: ANALYTICS_CTAS.PROVA_GRATIS,
                location: "blog_footer",
              })
            }
          >
            Prova gratis
          </a>
        </div>
      </aside>
      <footer className="border-t border-[color:var(--line)] p-6 text-sm">
        <nav
          aria-label="Guider om bokningssystem"
          className="mx-auto mb-6 max-w-5xl border-b border-[color:var(--line)] pb-6"
        >
          <h2 className="mb-3 font-semibold">Guider om bokningssystem</h2>
          <ul className="flex flex-wrap gap-x-5 gap-y-3">
            {BOOKING_GUIDES.map((guide) => (
              <li key={guide.to}>
                <a href={guide.to} className="underline">
                  {guide.label}
                </a>
              </li>
            ))}
            <li>
              <a href="/vad-kostar-bokningssystem-stugor" className="underline">
                Vad kostar ett bokningssystem?
              </a>
            </li>
          </ul>
        </nav>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-5">
          <span>StayBoost · Aurora Media AB</span>
          <nav aria-label="Sidfot" className="flex flex-wrap gap-5">
            <a href="/integritetspolicy" className="underline">
              Integritetspolicy
            </a>
            <a href="/villkor" className="underline">
              Villkor
            </a>
            <a href="/app/login" className="underline">
              Logga in
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
