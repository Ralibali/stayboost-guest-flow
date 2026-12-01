import { AlertTriangle, CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type StripeConnectStatus = {
  available: boolean;
  legacy: boolean;
  account: null | {
    chargesEnabled: boolean;
    detailsSubmitted: boolean;
    payoutsEnabled: boolean;
  };
};

export function readStripeConnectStatus(value: unknown): StripeConnectStatus | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (typeof data.available !== "boolean") return null;
  const account = data.account as Record<string, unknown> | null | undefined;
  return {
    available: data.available,
    legacy: data.legacy === true,
    account:
      account && typeof account === "object"
        ? {
            chargesEnabled: account.chargesEnabled === true,
            detailsSubmitted: account.detailsSubmitted === true,
            payoutsEnabled: account.payoutsEnabled === true,
          }
        : null,
  };
}

/** Card payments into the owner's own Stripe account (Stripe Connect). */
export function StripeConnectCard({ propertyId }: { propertyId: string }) {
  const [status, setStatus] = useState<StripeConnectStatus | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returned, setReturned] = useState<string | null>(null);

  useEffect(() => {
    setReturned(new URLSearchParams(window.location.search).get("stripe"));
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!supabase) return setStatus(null);
      try {
        const { data, error: invokeError } = await supabase.functions.invoke("stripe-connect", {
          body: { action: "status", propertyId },
        });
        if (alive) setStatus(invokeError ? null : readStripeConnectStatus(data));
      } catch {
        if (alive) setStatus(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [propertyId]);

  // Until StayBoost has Connect set up there is nothing to connect to.
  if (status === undefined) return <section className="card-surface mt-5 h-32 animate-pulse" />;
  if (!status?.available) return null;

  const onboard = async () => {
    if (!supabase) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("stripe-connect", {
        body: { action: "onboard", propertyId },
      });
      if (invokeError || typeof data?.url !== "string") throw new Error("onboarding_failed");
      window.location.assign(data.url);
    } catch {
      setError("Kunde inte öppna Stripe just nu. Försök igen om en stund.");
      setBusy(false);
    }
  };

  const account = status.account;
  const button = (label: string, primary = true) => (
    <button
      type="button"
      disabled={busy}
      onClick={onboard}
      className={`${primary ? "btn-primary" : "btn-ghost"} mt-4 !py-2.5 disabled:opacity-50`}
    >
      {busy ? <Loader2 size={15} className="animate-spin" /> : null}
      {label}
    </button>
  );

  return (
    <section id="kortbetalning" className="card-surface mt-5 p-6">
      <h2 className="font-semibold">Kortbetalning</h2>
      <p className="mt-1 text-sm text-[color:var(--ink)]/60">
        Gästerna betalar med kort direkt till ditt eget Stripe-konto. Pengarna går aldrig via
        StayBoost, och vi tar ingen del av dem. Stripe tar sin vanliga avgift.
      </p>

      {returned === "refresh" && !account?.chargesEnabled ? (
        <p className="mt-4 rounded-xl bg-[color:var(--forest)]/[0.05] px-4 py-3 text-sm text-[color:var(--ink)]/75">
          Länken till Stripe hann gå ut. Fortsätt där du slutade.
        </p>
      ) : null}

      {account?.chargesEnabled ? (
        <div className="mt-4">
          <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
            {returned === "return"
              ? "Klart! Ditt Stripe-konto är kopplat och gästerna kan betala med kort."
              : "Ditt Stripe-konto är kopplat. Gästerna kan betala med kort när de bokar."}
          </p>
          {!account.payoutsEnabled ? (
            <>
              <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                Stripe behöver fler uppgifter innan pengarna kan gå till din bank.
              </p>
              {button("Fortsätt hos Stripe")}
            </>
          ) : null}
          <a
            href="https://dashboard.stripe.com"
            target="_blank"
            rel="noreferrer"
            className="mt-4 flex w-fit items-center gap-1.5 text-sm font-semibold text-[color:var(--forest)]"
          >
            Öppna Stripe <ExternalLink size={14} />
          </a>
        </div>
      ) : account ? (
        <div className="mt-4">
          <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            {account.detailsSubmitted
              ? "Stripe går igenom dina uppgifter. Du kan ta betalt med kort så fort de är klara."
              : "Stripe behöver några uppgifter till innan du kan ta betalt med kort."}
          </p>
          {button(account.detailsSubmitted ? "Se vad Stripe saknar" : "Fortsätt hos Stripe")}
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-sm text-[color:var(--ink)]/75">
            {status.legacy
              ? "Kortbetalningar går i dag till ett Stripe-konto som StayBoost har ställt in. Koppla ditt eget så går de direkt till dig."
              : "Koppla ditt Stripe-konto så kan gästerna betala med kort när de bokar. Har du inget konto skapar du ett hos Stripe på några minuter."}
          </p>
          {button("Koppla Stripe")}
        </div>
      )}

      {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
    </section>
  );
}
