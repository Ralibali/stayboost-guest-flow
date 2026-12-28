import type { ReactNode } from "react";
import { ANALYTICS_CTAS, trackCtaClicked } from "@/lib/analytics";
import { EditorialLayout } from "./EditorialLayout";

type Props = {
  title: string;
  intro: string;
  action: string;
  href: string;
  children: ReactNode;
};

const SIGNUP = "/app/login?mode=up";

const trackSignup = (location: string) => () =>
  trackCtaClicked({ surface: "guide", cta: ANALYTICS_CTAS.PROVA_GRATIS, location });

export function BookingGuide({ title, intro, action, href, children }: Props) {
  return (
    <EditorialLayout>
      <article className="text-base leading-7">
        <p className="text-sm text-ink/75">Guide för boendeägare · AI-assisterad text</p>
        <h1 className="mt-4 text-balance text-3xl leading-tight sm:text-4xl">{title}</h1>
        <p className="mt-5 text-lg leading-8">{intro}</p>
        <a
          href={href}
          className="btn-primary mt-6 text-center"
          {...(href === SIGNUP ? { onClick: trackSignup("guide_top") } : {})}
        >
          {action}
        </a>
        <div className="mt-10 space-y-10 [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mb-3 [&_h2]:text-2xl [&_h2]:leading-tight [&_p+p]:mt-4 [&_li+li]:mt-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
        <section className="mt-12 border-t border-line pt-8">
          <h2 className="text-2xl leading-tight">Prova med ditt eget boende</h2>
          <p className="mt-3">
            Lägg in ett boende, sätt ett pris och gör en provbokning. Det är gratis i 30 dagar och
            du behöver inte lämna något kort.
          </p>
          <a
            href={SIGNUP}
            className="btn-primary mt-5 text-center"
            onClick={trackSignup("guide_end")}
          >
            Prova gratis i 30 dagar
          </a>
        </section>
      </article>
    </EditorialLayout>
  );
}

/** En vanlig fråga med ett kort svar. Ingen FAQ-schema. */
export function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <div className="mt-5">
      <h3 className="text-lg font-semibold leading-tight">{q}</h3>
      <p className="mt-2">{children}</p>
    </div>
  );
}
