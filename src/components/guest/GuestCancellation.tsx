import { useState } from "react";
import type { Lang } from "@/lib/boka-i18n";
import { getGuestStrings } from "@/lib/guest-i18n";
import { cancellationTermLines, dayCount, fill } from "@/lib/cancellation-text";
import type { CancellationQuote } from "../../../supabase/functions/_shared/cancellation";

const C = { ink: "#1B1B19", muted: "#777772", line: "#E2E2DC" } as const;
const eyebrow = "text-[11px] font-semibold uppercase tracking-[0.18em]";

export function GuestCancellation({
  quote,
  lang,
  token,
  endpoint,
  onCancelled,
  onChanged,
}: {
  quote: CancellationQuote;
  lang: Lang;
  token: string;
  endpoint: string;
  onCancelled: () => void;
  onChanged: () => void;
}) {
  const t = getGuestStrings(lang);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!quote.available && !["disabled", "not_direct"].includes(quote.reason)) return null;
  const locale =
    { sv: "sv-SE", en: "en-GB", de: "de-DE", da: "da-DK", no: "nb-NO" }[lang] ?? "sv-SE";
  const kronor = (amount: number) => `${amount.toLocaleString(locale)} kr`;

  const confirm = async () => {
    if (busy || !quote.available) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action: "cancel", expectedRefund: quote.refundAmount }),
        signal: AbortSignal.timeout(30_000),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (response.ok && result?.ok) {
        onCancelled();
        return;
      }
      setError(result?.error === "cancellation_changed" ? t.cancelChanged : t.cancelFailed);
      // Show the current terms or state rather than a stale amount.
      if (response.status === 409) onChanged();
    } catch {
      setError(t.cancelFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-10" aria-labelledby="cancel-heading">
      <p id="cancel-heading" className={eyebrow} style={{ color: C.muted }}>
        {t.cancelSection}
      </p>
      {!quote.available ? (
        <p className="mt-3 text-[15px]">{t.cancelContact}</p>
      ) : !open ? (
        <button className="mt-2 min-h-11 text-[15px] underline" onClick={() => setOpen(true)}>
          {t.cancelOpen}
        </button>
      ) : (
        <div
          className="mt-3 space-y-2 rounded-xl border p-4 text-[15px]"
          style={{ borderColor: C.line }}
        >
          <p>
            {quote.daysBefore === 0
              ? t.arrivalToday
              : fill(t.daysLeft, { days: dayCount(lang, quote.daysBefore) })}
          </p>
          <p className="font-semibold">
            {quote.paidAmount === 0
              ? t.unpaidCancel
              : quote.refundAmount > 0
                ? fill(
                    quote.retainedProtectionFee > 0
                      ? t.refundExcludingProtection
                      : t.refundIfCancelled,
                    {
                      amount: kronor(quote.refundAmount),
                      percent: quote.refundPercent,
                    },
                  )
                : t.noRefundIfCancelled}
          </p>
          {quote.protectionApplies && <p>{t.protectionApplies}</p>}
          {quote.retainedProtectionFee > 0 && (
            <p>{fill(t.protectionFeeKept, { amount: kronor(quote.retainedProtectionFee) })}</p>
          )}
          {quote.refundAmount > 0 && (
            <p style={{ color: C.muted }}>
              {quote.method === "swish" ? t.refundBySwish : t.refundToCard}
            </p>
          )}
          <p className="text-sm" style={{ color: C.muted }}>
            {t.illness}
          </p>
          <details className="text-sm">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">{t.termsTitle}</summary>
            <ul className="list-disc space-y-1 pl-5" style={{ color: C.muted }}>
              {cancellationTermLines(quote, lang).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
          {error && (
            <p role="alert" className="text-sm font-semibold text-red-800">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              disabled={busy}
              onClick={confirm}
              className="min-h-11 rounded-xl bg-red-800 px-4 font-semibold text-white disabled:opacity-50"
            >
              {busy ? t.cancelling : t.cancelConfirm}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
              className="min-h-11 rounded-xl border px-4 font-semibold disabled:opacity-50"
              style={{ borderColor: C.line, color: C.ink }}
            >
              {t.cancelKeep}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
