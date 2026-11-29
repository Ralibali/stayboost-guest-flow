import { useEffect, useState } from "react";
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
  const [ownLink, setOwnLink] = useState(false);
  useEffect(() => {
    if (isFramedBookingPage()) {
      setFramed(true);
      return;
    }
    setOwnLink(hasOwnConsentLink(window.location.pathname));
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
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-lg rounded-xl border bg-background p-4 text-foreground shadow-lg"
    >
      <h2 id="analytics-consent-title" className="font-semibold">
        Valfri statistik
      </h2>
      <p className="my-2 text-sm">
        Med ditt samtycke använder vi Google Analytics 4 och statistikcookies för att förstå hur
        webbplatsen används. Du kan ändra ditt val via Cookieinställningar.
      </p>
      <p className="my-2 text-sm">
        <a className="underline" href="/cookies">
          Läs om cookies och statistik
        </a>
      </p>
      <div className="flex gap-3">
        <button type="button" className="rounded border px-3 py-2" onClick={() => choose(false)}>
          Endast nödvändiga
        </button>
        <button type="button" className="rounded border px-3 py-2" onClick={() => choose(true)}>
          Acceptera statistik
        </button>
      </div>
    </section>
  );
}
