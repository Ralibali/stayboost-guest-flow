import { AlertTriangle, CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
  return <StripeOwnerSetup key={propertyId} propertyId={propertyId} />;
}

function StripeOwnerSetup({ propertyId }: { propertyId: string }) {
  const [revision, setRevision] = useState(0);
  const mounted = useRef(false);
  const opening = useRef(false);
  const [status, setStatus] = useState<StripeConnectStatus | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returned, setReturned] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    setReturned(new URLSearchParams(window.location.search).get("stripe"));
    return () => {
      mounted.current = false;
    };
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
  }, [propertyId, revision]);

  if (status === undefined)
    return (
      <section aria-label="Hämtar kortstatus" className="card-surface mt-5 h-32 animate-pulse" />
    );

  const refresh = (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setError(null);
        setStatus(undefined);
        setRevision((value) => value + 1);
      }}
      className="btn-ghost mt-4 !py-2.5 disabled:opacity-50"
    >
      {status ? "Kontrollera status" : "Försök igen"}
    </button>
  );

  const support = (
    <a
      className="text-sm font-semibold text-[color:var(--forest)] underline"
      href="mailto:info@auroramedia.se?subject=StayBoost%20%E2%80%93%20Stripe%20Connect"
    >
      Kontakta StayBoost
    </a>
  );

  if (!status?.available) {
    return (
      <section id="kortbetalning" className="card-surface mt-5 p-6">
        <h3 className="font-semibold">Kortbetalning</h3>
        <p role="status" className="mt-2 text-sm text-[color:var(--ink)]/75">
          {!status
            ? "Vi kunde inte hämta din betalningsstatus. Försök igen för att se din anslutning."
            : status.legacy
              ? "Kortbetalning är redan inställd för din anläggning. Du behöver inte skapa ett nytt Stripe-konto."
              : "StayBoost behöver aktivera Stripe Connect innan du kan ansluta ditt företag. Kontakta oss så hjälper vi dig."}
        </p>
        {status?.legacy ? (
          <a className="btn-ghost mt-4 !py-2.5" href="/app/startklart">
            Kontrollera bokningssidan
          </a>
        ) : (
          <div className="flex flex-wrap items-baseline gap-x-4">
            {refresh}
            {support}
          </div>
        )}
      </section>
    );
  }

  const onboard = async () => {
    if (!supabase || opening.current) return;
    opening.current = true;
    setBusy(true);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("stripe-connect", {
        body: { action: "onboard", propertyId },
      });
      if (invokeError || typeof data?.url !== "string") throw new Error("onboarding_failed");
      if (!mounted.current) return;
      const link = new URL(data.url);
      if (
        link.protocol !== "https:" ||
        link.host !== "connect.stripe.com" ||
        link.username ||
        link.password
      )
        throw new Error("invalid_onboarding_link");
      window.location.assign(link.href);
    } catch {
      if (!mounted.current) return;
      opening.current = false;
      setError("Vi kunde inte öppna Stripe. Kontrollera status innan du försöker igen.");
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
      <h3 className="font-semibold">Kortbetalning</h3>
      <p className="mt-1 text-sm text-[color:var(--ink)]/60">
        När du ansluter företaget går gästernas kortbetalningar direkt till ditt Stripe-konto.
        Stripe tar ut sin avgift. Ditt StayBoost-abonnemang betalas separat.
      </p>

      {returned === "refresh" && !account?.payoutsEnabled ? (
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
          {account.payoutsEnabled ? (
            <p className="mt-3 text-sm">Stripe har aktiverat utbetalningar till din bank.</p>
          ) : (
            <>
              <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                Utbetalningar till din bank är ännu inte aktiva. Kontrollera status hos Stripe.
              </p>
              {button("Fortsätt hos Stripe")}
            </>
          )}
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
              ? "Uppgifterna är inskickade. Stripe har ännu inte aktiverat kortbetalningar."
              : "Stripe behöver några uppgifter till innan du kan ta betalt med kort."}
          </p>
          {button(account.detailsSubmitted ? "Se vad Stripe saknar" : "Fortsätt hos Stripe")}
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-sm text-[color:var(--ink)]/75">
            {status.legacy
              ? "Kortbetalningar går i dag till ett Stripe-konto som StayBoost har ställt in. Koppla ditt eget så går de direkt till dig."
              : "Klicka på Koppla Stripe för att skapa ett konto för anläggningen. Fyll i företagets uppgifter och bankkonto hos Stripe. När du kommer tillbaka ser du om du kan ta emot betalningar och utbetalningar."}
          </p>
          {button("Koppla Stripe")}
        </div>
      )}

      {account || error ? refresh : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error} {support}
        </p>
      ) : null}
    </section>
  );
}
