import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import {
  ANALYTICS_CTAS,
  ANALYTICS_SURFACES,
  trackCtaClicked,
  type CtaClickedProps,
} from "@/lib/analytics";

type Variant = "light" | "dark";

interface Props {
  location: "hero" | "pricing" | "calculator" | "final" | string;
  variant?: Variant;
  buttonLabel?: string;
  className?: string;
  plan?: CtaClickedProps["plan"];
  demo?: "overview" | "addons";
}

/**
 * Primär CTA: prova StayBoost gratis i 30 dagar utan kort (/app/login?mode=up),
 * sedan guiden för anläggningen. Produktdemon med exempeldata är andrahandsvalet,
 * och den som vill ha hjälp kan boka en genomgång.
 */
export function SignupCta({
  location,
  variant = "light",
  buttonLabel = "Prova gratis i 30 dagar",
  className = "",
  plan,
  demo = "overview",
}: Props) {
  const dark = variant === "dark";
  const muted = dark ? "text-white/70" : "text-[color:var(--ink)]/60";
  const link = dark
    ? "underline decoration-white/40 underline-offset-2 hover:text-white"
    : "underline decoration-[color:var(--ink)]/30 underline-offset-2 hover:text-[color:var(--ink)]";

  return (
    <div className={`sales-signup ${className}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap">
        <Link
          to="/app/login"
          search={{ mode: "up" }}
          onClick={() =>
            trackCtaClicked({
              surface: ANALYTICS_SURFACES.LANDING,
              cta: ANALYTICS_CTAS.PROVA_GRATIS,
              location,
              ...(plan ? { plan } : {}),
            })
          }
          className={`sales-button inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-sm px-5 text-[0.95rem] font-semibold transition sm:w-auto ${
            dark
              ? "sales-button-lime bg-[#dce9b8] text-[#1a2620] hover:brightness-105"
              : "bg-[color:var(--forest)] text-white hover:brightness-110"
          }`}
        >
          {buttonLabel}
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
        <Link
          to={demo === "addons" ? "/produkten/gast" : "/produkten"}
          hash={demo === "addons" ? "tillval" : undefined}
          onClick={() =>
            trackCtaClicked({
              surface: ANALYTICS_SURFACES.LANDING,
              cta: ANALYTICS_CTAS.OPPN_A_PRODUKTDEMON,
              location,
            })
          }
          className={`sales-button inline-flex min-h-12 w-full items-center justify-center rounded-sm border px-5 text-[0.95rem] font-medium transition sm:w-auto ${
            dark
              ? "sales-button-ghost border-white/30 text-white hover:bg-white/10"
              : "sales-button-outline border-[color:var(--ink)]/20 text-[color:var(--ink)] hover:bg-[color:var(--ink)]/5"
          }`}
        >
          {demo === "addons" ? "Prova tillval som gäst" : "Öppna produktdemon"}
        </Link>
      </div>
      <p className={`sales-signup-note mt-3 text-xs ${muted}`}>
        Inget kort behövs · Ingen bindningstid
      </p>
      {location !== "hero" && (
        <p className={`sales-signup-note mt-2 text-xs ${muted}`}>
          Vill du ha hjälp?{" "}
          <a
            href="/#boka-samtal"
            className={link}
            onClick={() =>
              trackCtaClicked({
                surface: ANALYTICS_SURFACES.LANDING,
                cta: ANALYTICS_CTAS.BOKA_GENOMGANG,
                location,
              })
            }
          >
            Boka 20 min
          </a>{" "}
          · Har du konto?{" "}
          <Link to="/app/login" className={link}>
            Logga in
          </Link>
        </p>
      )}
    </div>
  );
}
