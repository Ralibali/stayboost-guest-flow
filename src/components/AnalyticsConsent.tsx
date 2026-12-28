import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { setAnalyticsConsent } from "@/lib/ga4Runtime";
import {
  CONSENT_SETTINGS_EVENT,
  hasOwnConsentLink,
  parseStatisticsConsent,
  storeStatisticsConsent,
} from "@/lib/statisticsConsent";
import { isFramedBookingPage } from "@/lib/use-glamping-embed";
const KEY = "stayboost_ga4_consent_v1";
export default function AnalyticsConsent() {
  const [open, setOpen] = useState(false);
  // A booking form framed by the property's own website follows that website's
  // consent banner. Optional statistics stay off without a stored choice.
  const [framed, setFramed] = useState(false);
  const ownLink = useRouterState({ select: (s) => hasOwnConsentLink(s.location.pathname) });
  useEffect(() => {
    if (isFramedBookingPage()) {
      setFramed(true);
      return;
    }
    try {
      setOpen(!parseStatisticsConsent(localStorage.getItem(KEY)));
    } catch {
      setOpen(true);
    }
    const reopen = () => setOpen(true);
    window.addEventListener(CONSENT_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_SETTINGS_EVENT, reopen);
  }, []);
  if (framed) return null;
  const choose = (accepted: boolean) => {
    try {
      storeStatisticsConsent(KEY, accepted);
    } catch {
      /* session choice remains valid */
    }
    setAnalyticsConsent(accepted);
    setOpen(false);
  };
  if (!open && ownLink) return null;
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-2 left-2 z-40 rounded border bg-background px-2 py-1 text-xs"
      >
        Cookieinställningar
      </button>
    );
  return (
    <section
      role="dialog"
      aria-labelledby="analytics-consent-title"
      className="fixed inset-x-2 bottom-2 z-50 mx-auto max-w-2xl rounded-xl border bg-background p-3 text-foreground shadow-lg sm:bottom-4 sm:p-4"
    >
      {/* Kept small so it never hides the page's first screen on a phone. Both
          choices are equally easy, as consent requires. */}
      <div className="sm:flex sm:items-center sm:gap-4">
        <p className="text-[13px] leading-snug sm:text-sm">
          <span id="analytics-consent-title" className="font-semibold">
            Valfri statistik.
          </span>{" "}
          Med ditt samtycke använder vi Google Analytics 4 för att se hur sidan används. Du kan
          ändra dig under Cookieinställningar.{" "}
          <a className="underline" href="/cookies">
            Läs om cookies
          </a>
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:mt-0 sm:flex sm:shrink-0">
          <button
            type="button"
            className="rounded border px-3 py-2 text-sm"
            onClick={() => choose(false)}
          >
            Endast nödvändiga
          </button>
          <button
            type="button"
            className="rounded border px-3 py-2 text-sm"
            onClick={() => choose(true)}
          >
            Acceptera statistik
          </button>
        </div>
      </div>
    </section>
  );
}
