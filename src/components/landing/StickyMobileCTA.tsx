import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ANALYTICS_CTAS, ANALYTICS_SURFACES, trackCtaClicked } from "@/lib/analytics";

export function StickyMobileCTA() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    // hero-sektionen är referensen: visa baren när hero är förbi
    const el = document.getElementById("hero-form");
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        // visa så snart hero-sentinel är förbi (över top of viewport)
        const past = !entries[0].isIntersecting && entries[0].boundingClientRect.top < 0;
        setShow(past);
      },
      { threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onFocus = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.matches("input, textarea, select")) setShow(false);
    };
    const onBlur = () => {
      // låt IO återta kontroll
      timer = setTimeout(() => {
        if (document.activeElement?.matches("input, textarea, select")) return;
        const el = document.getElementById("hero-form");
        if (!el) return;
        const rect = el.getBoundingClientRect();
        setShow(rect.bottom <= 0);
      }, 50);
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      clearTimeout(timer);
    };
  }, []);

  const track = () => {
    trackCtaClicked({
      surface: ANALYTICS_SURFACES.LANDING,
      cta: ANALYTICS_CTAS.PROVA_GRATIS,
      location: "sticky_mobile",
    });
  };

  if (!show) return null;

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-40 md:hidden ${
        show ? "translate-y-0" : "translate-y-full"
      } transition-transform duration-300`}
      style={{
        paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
      }}
    >
      <div className="mx-3 mb-3 flex items-center justify-between gap-3 rounded-2xl bg-[color:var(--forest)] px-4 py-3 shadow-[0_20px_50px_-10px_rgba(20,36,28,0.5)]">
        <div className="text-[0.82rem] leading-tight text-white">
          <div className="font-semibold">30 dagar gratis</div>
          <div className="text-white/70">Inget kort behövs</div>
        </div>
        <Link
          to="/app/login"
          search={{ mode: "up" }}
          onClick={track}
          className="sales-button sales-button-lime sales-button-small"
        >
          Prova gratis
        </Link>
      </div>
    </div>
  );
}
