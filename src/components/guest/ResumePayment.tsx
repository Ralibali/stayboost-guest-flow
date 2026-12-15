import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/boka-i18n";
import { getGuestStrings } from "@/lib/guest-i18n";
import { isHostedStripeCheckout } from "@/lib/glamping-embed";

/** Only resume the existing session after the guest endpoint verifies it with Stripe. */
export function ResumePayment({
  token,
  endpoint,
  lang,
  onCheckout,
  onUnavailable,
}: {
  token: string;
  endpoint: string;
  lang: Lang;
  onCheckout: (url: string) => void;
  onUnavailable: () => void;
}) {
  const t = getGuestStrings(lang);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"resumeError" | "resumeUnavailable" | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const resume = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action: "resume_payment" }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (response.status === 409) {
        setError("resumeUnavailable");
        onUnavailable();
      } else if (!response.ok || !isHostedStripeCheckout(result?.checkoutUrl)) {
        setError("resumeError");
      } else onCheckout(result.checkoutUrl);
    } catch {
      if (!controller.signal.aborted) setError("resumeError");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <>
      <button
        disabled={busy}
        className="mt-4 min-h-11 w-full rounded-xl bg-[#173D2E] p-3 font-semibold text-white disabled:opacity-50"
        onClick={resume}
      >
        {busy ? t.updating : t.resume}
      </button>
      {error && (
        <p role="alert" className="mt-3">
          {t[error]}
        </p>
      )}
    </>
  );
}
