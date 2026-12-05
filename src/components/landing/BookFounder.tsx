import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ANALYTICS_CTAS, ANALYTICS_SURFACES, trackCtaClicked } from "@/lib/analytics";

// Sätt VITE_PUBLIC_BOOKING_URL (Cal.com / SavvyCal / SimplyBook) för att bädda in kalendern;
// utan den visas mejl-fallbacken nedan.
// Cal.com stödjer inbäddning direkt via iframe och postar bekräftelser via postMessage.
const BOOKING_URL =
  (typeof import.meta !== "undefined" &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_PUBLIC_BOOKING_URL) ||
  "";

const CONTACT_EMAIL = "info@auroramedia.se";
// Ready to fill in on a phone, so a mail is as quick as a booking form.
const MAIL_BODY = [
  "Hej! Jag vill boka en genomgång av StayBoost.",
  "",
  "Namn:",
  "Anläggning och ort:",
  "Antal tält, stugor eller rum:",
  "Bokningssystem i dag:",
  "Telefon:",
  "Tider som passar:",
].join("\n");

export function BookFounder() {
  const [booked, setBooked] = useState(false);
  const bookingFrame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!BOOKING_URL) return;
    let expectedOrigin: string;
    try {
      expectedOrigin = new URL(BOOKING_URL).origin;
    } catch {
      return;
    }
    // Only the configured booking frame may report a completed booking.
    function onMessage(ev: MessageEvent) {
      if (ev.origin !== expectedOrigin || ev.source !== bookingFrame.current?.contentWindow) return;
      const data = ev.data;
      if (!data) return;

      // Cal.com format: { type: "__iframeReady" | "linkReady" | "eventTypeSelected" | "bookingSuccessful" ... }
      // eller nested: { type: "CAL:...", data: {...} }
      const raw = typeof data === "string" ? data : typeof data?.type === "string" ? data.type : "";
      const t = String(raw).toLowerCase();

      const isSuccess = [
        "bookingsuccessful",
        "booking_successful",
        "booking-successful",
        "cal:bookingsuccessful",
      ].includes(t);

      if (isSuccess) {
        setBooked(true);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <section
      id="boka-samtal"
      className="border-t border-[color:var(--line)] bg-white/60 py-16 sm:py-14 sm:py-20 md:py-28"
    >
      <div className="mx-auto max-w-[1120px] px-5 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[42fr_58fr] md:items-start md:gap-14">
          <div>
            <p className="eyebrow">En genomgång av ditt boende</p>
            <h2
              className="mt-3 tracking-tight"
              style={{ fontSize: "clamp(1.85rem, 4.5vw, 2.75rem)", lineHeight: 1.1 }}
            >
              Boka en kostnadsfri demo.
            </h2>
            <p className="mt-4 text-[color:var(--ink)]/75 sm:mt-5">
              Berätta hur du tar emot bokningar i dag. Vi går igenom hur StayBoost kan passa din
              verksamhet och vad som behöver vara klart innan du börjar.
            </p>
            <ul className="mt-6 space-y-2.5 text-[0.95rem] text-[color:var(--ink)]/80">
              <li className="flex gap-3">
                <span aria-hidden className="text-[color:var(--brass)]">
                  ✓
                </span>
                Gå igenom boenden, priser och tillval
              </li>
              <li className="flex gap-3">
                <span aria-hidden className="text-[color:var(--brass)]">
                  ✓
                </span>
                <span>
                  Jämför dina tillval med{" "}
                  <a href="#case-study" className="underline underline-offset-2">
                    Bergs Slussar Glampings försäljning under 2026
                  </a>
                </span>
              </li>
              <li className="flex gap-3">
                <span aria-hidden className="text-[color:var(--brass)]">
                  ✓
                </span>
                Planera vad du behöver testa före bytet
              </li>
            </ul>
            <p className="mt-6 text-[0.85rem] text-[color:var(--ink)]/55">
              Föredrar du att titta själv?{" "}
              <Link
                to="/produkten"
                className="underline decoration-[color:var(--ink)]/30 underline-offset-2 hover:text-[color:var(--ink)]"
                onClick={() =>
                  trackCtaClicked({
                    surface: ANALYTICS_SURFACES.LANDING,
                    cta: ANALYTICS_CTAS.OPPN_A_PRODUKTDEMON,
                    location: "demo",
                  })
                }
              >
                Öppna produktdemon
              </Link>
            </p>
          </div>

          <div>
            {booked ? (
              <div
                role="status"
                aria-live="polite"
                className="card-surface flex flex-col items-start gap-4 p-6 sm:p-8"
              >
                <div
                  className="grid h-12 w-12 place-items-center rounded-full border border-[color:var(--brass)] bg-[color:var(--brass)]/10 text-xl text-[color:var(--brass)]"
                  aria-hidden
                >
                  ✓
                </div>
                <h3 className="font-[Fraunces] text-2xl tracking-tight">Bokat. Vi ses snart.</h3>
                <p className="text-[color:var(--ink)]/75">
                  Du får en kalenderinbjudan och en påminnelse via mejl. Vill du förbereda något?
                  Skriv en mening om din anläggning i mötesanteckningen — då hoppar vi rakt in på
                  det som spelar roll.
                </p>
                <button
                  type="button"
                  onClick={() => setBooked(false)}
                  className="text-sm font-semibold text-[color:var(--brass)] underline underline-offset-2 hover:opacity-80"
                >
                  Boka en till tid
                </button>
              </div>
            ) : BOOKING_URL ? (
              <div
                className="overflow-hidden rounded-2xl border border-[color:var(--line)] bg-white shadow-[0_20px_60px_-30px_rgba(0,0,0,0.25)]"
                style={{ height: "min(680px, 78vh)" }}
              >
                <iframe
                  ref={bookingFrame}
                  title="Boka en kostnadsfri demo"
                  src={BOOKING_URL}
                  className="h-full w-full"
                  loading="lazy"
                  allow="camera; microphone; fullscreen; clipboard-read; clipboard-write"
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-[color:var(--line)] bg-white p-6 sm:p-8">
                <h3 className="font-[Fraunces] text-2xl tracking-tight">Hör av dig direkt</h3>
                <p className="mt-3 text-[color:var(--ink)]/75">
                  Skriv en rad om din anläggning och när du kan prata, så hittar vi en tid för en
                  genomgång.
                </p>
                <a
                  href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Boka 20 min – StayBoost")}&body=${encodeURIComponent(MAIL_BODY)}`}
                  className="mt-6 inline-flex items-center justify-center rounded-[2px] bg-[color:var(--forest)] px-6 py-3.5 text-sm font-semibold text-[color:var(--bg)] hover:opacity-90"
                >
                  Mejla {CONTACT_EMAIL}
                </a>
                <p className="mt-4 text-[0.85rem] text-[color:var(--ink)]/55">
                  Föredrar du att titta själv? Öppna produktdemon och utforska flödet med
                  exempeldata.
                </p>
              </div>
            )}
            {!BOOKING_URL && !booked && (
              <p className="mt-3 text-[0.8rem] text-[color:var(--ink)]/55">
                Samtalet bokas via mejl. Inga externa bokningstjänster laddas på sidan.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
