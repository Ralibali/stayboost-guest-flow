import { Link } from "@tanstack/react-router";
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
}

/**
 * Primär sälj-CTA: boka en 20 minuters genomgång med grundaren (#boka-samtal).
 * Produktdemon på /produkten (exempeldata) är andrahandsvalet. Öppen signup är
 * inte säljvägen; befintliga kunder loggar in.
 */
export function SignupCta({
  location,
  variant = "light",
  buttonLabel = "Boka 20 min genomgång",
  className = "",
  plan,
}: Props) {
  const dark = variant === "dark";
  const muted = dark ? "text-white/70" : "text-[color:var(--ink)]/60";
  const link = dark
    ? "underline decoration-white/40 underline-offset-2 hover:text-white"
    : "underline decoration-[color:var(--ink)]/30 underline-offset-2 hover:text-[color:var(--ink)]";

  return (
    <div className={className}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <a
          href="/#boka-samtal"
          onClick={() =>
            trackCtaClicked({
              surface: ANALYTICS_SURFACES.LANDING,
              cta: ANALYTICS_CTAS.BOKA_GENOMGANG,
              location,
              ...(plan ? { plan } : {}),
            })
          }
          className={`inline-flex min-h-12 w-full items-center justify-center whitespace-nowrap rounded-xl px-6 text-[0.95rem] font-semibold transition sm:w-auto ${
            dark
              ? "bg-[color:var(--brass)] text-white shadow-[0_12px_30px_-12px_rgba(0,0,0,0.6)] hover:brightness-110"
              : "bg-[color:var(--forest)] text-white hover:brightness-110"
          }`}
        >
          {buttonLabel}
        </a>
        <Link
          to="/produkten"
          onClick={() =>
            trackCtaClicked({
              surface: ANALYTICS_SURFACES.LANDING,
              cta: ANALYTICS_CTAS.OPPN_A_PRODUKTDEMON,
              location,
            })
          }
          className={`inline-flex min-h-12 w-full items-center justify-center whitespace-nowrap rounded-xl border px-6 text-[0.95rem] font-medium transition sm:w-auto ${
            dark
              ? "border-white/30 text-white hover:bg-white/10"
              : "border-[color:var(--ink)]/20 text-[color:var(--ink)] hover:bg-[color:var(--ink)]/5"
          }`}
        >
          Öppna produktdemon
        </Link>
      </div>
      <p className={`mt-3 text-xs ${muted}`}>
        Gratis och utan förpliktelser – du pratar direkt med grundaren. Har du redan konto?{" "}
        <Link to="/app/login" className={link}>
          Logga in
        </Link>
      </p>
    </div>
  );
}
