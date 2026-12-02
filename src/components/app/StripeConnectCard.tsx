import { AlertTriangle, CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type StripeConnectStatus = {
  available: boolean;
  /** StayBoost can link a Stripe account the owner already has. */
  oauthAvailable: boolean;
  legacy: boolean;
  account: null | {
    chargesEnabled: boolean;
    detailsSubmitted: boolean;
    payoutsEnabled: boolean;
    /** created: made through StayBoost; oauth: an account the owner already had. */
    connectedVia: "created" | "oauth";
  };
};

export function readStripeConnectStatus(value: unknown): StripeConnectStatus | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (typeof data.available !== "boolean") return null;
  const account = data.account as Record<string, unknown> | null | undefined;
  return {
    available: data.available,
    oauthAvailable: data.oauthAvailable === true,
    legacy: data.legacy === true,
    account:
      account && typeof account === "object"
        ? {
            chargesEnabled: account.chargesEnabled === true,
            detailsSubmitted: account.detailsSubmitted === true,
            payoutsEnabled: account.payoutsEnabled === true,
            connectedVia: account.connectedVia === "oauth" ? "oauth" : "created",
          }
        : null,
  };
}

/** What happened when the owner came back from linking an existing account. */
export type LinkOutcome = "linked" | "in_use" | "already_connected" | "expired" | "failed";

export function linkOutcome(error: string | null | undefined, ok: boolean): LinkOutcome {
  if (ok) return "linked";
  if (error === "account_in_use") return "in_use";
  if (error === "property_already_connected") return "already_connected";
  if (error === "link_expired") return "expired";
  return "failed";
}

const LINK_TOKEN = /^[a-f0-9]{64}$/;
let finishing: Promise<LinkOutcome> | null = null;

/**
 * Saves the account Stripe sent back, once per page load. The token leaves
 * the address first, so a reload or a second render never uses it again.
 */
function finishLinkFromAddress(): Promise<LinkOutcome> | null {
  if (finishing) return finishing;
  const url = new URL(window.location.href);
  const token = url.searchParams.get("stripe_link");
  if (!token) return null;
  url.searchParams.delete("stripe_link");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  if (!LINK_TOKEN.test(token) || !supabase) return (finishing = Promise.resolve("failed"));
  finishing = supabase.functions
    .invoke("stripe-connect", { body: { action: "finish", token } })
    .then(async ({ data, error }) => {
      let code: string | null = null;
      // The function answers errors with a JSON body naming the reason.
      const context = (error as { context?: Response } | null)?.context;
      if (context && typeof context.json === "function")
        code = await context
          .json()
          .then((body: { error?: string }) => body?.error ?? null)
          .catch(() => null);
      return linkOutcome(code, !error && data?.ok === true);
    })
    .catch(() => "failed" as const);
  return finishing;
}

const RETURN_NOTES: Record<string, string> = {
  link_cancelled: "Du avbröt kopplingen hos Stripe. Inget har ändrats.",
  link_expired: "Kopplingen hann gå ut. Försök igen.",
  link_failed: "Kunde inte koppla kontot. Försök igen om en stund.",
};
const LINK_NOTES: Record<Exclude<LinkOutcome, "linked">, string> = {
  in_use: "Det Stripe-kontot tar redan emot betalningar för en annan anläggning i StayBoost.",
  already_connected: "Anläggningen har redan ett Stripe-konto. Det kontot har inte ändrats.",
  expired: "Kopplingen hann gå ut. Försök igen.",
  failed: "Kunde inte koppla kontot. Försök igen om en stund.",
};

/** Card payments into the owner's own Stripe account (Stripe Connect). */
export function StripeConnectCard({ propertyId }: { propertyId: string }) {
  const [status, setStatus] = useState<StripeConnectStatus | null | undefined>(undefined);
  const [busy, setBusy] = useState<"link" | "onboard" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [returned, setReturned] = useState<string | null>(null);
  const [linked, setLinked] = useState<LinkOutcome | null>(null);

  useEffect(() => {
    setReturned(new URLSearchParams(window.location.search).get("stripe"));
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!supabase) return setStatus(null);
      const finished = finishLinkFromAddress();
      if (finished) {
        const outcome = await finished;
        if (alive) setLinked(outcome);
      }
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

  const goToStripe = async (action: "link" | "onboard") => {
    if (!supabase) return;
    setBusy(action);
    setError(null);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("stripe-connect", {
        body: { action, propertyId },
      });
      if (invokeError || typeof data?.url !== "string") throw new Error("stripe_unavailable");
      window.location.assign(data.url);
    } catch {
      setError("Kunde inte öppna Stripe just nu. Försök igen om en stund.");
      setBusy(null);
    }
  };

  const account = status.account;
  const button = (action: "link" | "onboard", label: string, primary = true) => (
    <button
      type="button"
      disabled={Boolean(busy)}
      onClick={() => goToStripe(action)}
      className={`${primary ? "btn-primary" : "btn-ghost"} !py-2.5 disabled:opacity-50`}
    >
      {busy === action ? <Loader2 size={15} className="animate-spin" /> : null}
      {label}
    </button>
  );
  const openStripe = (
    <a
      href="https://dashboard.stripe.com"
      target="_blank"
      rel="noreferrer"
      className="mt-4 flex w-fit items-center gap-1.5 text-sm font-semibold text-[color:var(--forest)]"
    >
      Öppna Stripe <ExternalLink size={14} />
    </a>
  );
  const note =
    linked && linked !== "linked" ? LINK_NOTES[linked] : (RETURN_NOTES[returned ?? ""] ?? null);

  return (
    <section id="kortbetalning" className="card-surface mt-5 p-6">
      <h2 className="font-semibold">Kortbetalning</h2>
      <p className="mt-1 text-sm text-[color:var(--ink)]/60">
        Gästerna betalar med kort direkt till ditt eget Stripe-konto. Pengarna går aldrig via
        StayBoost, och vi tar ingen del av dem. Stripe tar sin vanliga avgift.
      </p>

      {note ? (
        <p className="mt-4 rounded-xl bg-[color:var(--forest)]/[0.05] px-4 py-3 text-sm text-[color:var(--ink)]/75">
          {note}
        </p>
      ) : null}
      {returned === "refresh" && !account?.chargesEnabled ? (
        <p className="mt-4 rounded-xl bg-[color:var(--forest)]/[0.05] px-4 py-3 text-sm text-[color:var(--ink)]/75">
          Länken till Stripe hann gå ut. Fortsätt där du slutade.
        </p>
      ) : null}

      {account?.chargesEnabled ? (
        <div className="mt-4">
          <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
            {returned === "return" || linked === "linked"
              ? "Klart! Ditt Stripe-konto är kopplat och gästerna kan betala med kort."
              : "Ditt Stripe-konto är kopplat. Gästerna kan betala med kort när de bokar."}
          </p>
          {!account.payoutsEnabled ? (
            <>
              <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                Stripe behöver fler uppgifter innan pengarna kan gå till din bank.
              </p>
              {account.connectedVia === "created" ? (
                <div className="mt-4">{button("onboard", "Fortsätt hos Stripe")}</div>
              ) : null}
            </>
          ) : null}
          {openStripe}
        </div>
      ) : account?.connectedVia === "oauth" ? (
        <div className="mt-4">
          <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            Ditt Stripe-konto är kopplat, men Stripe behöver fler uppgifter innan det kan ta betalt.
            Logga in på Stripe och fyll i det som saknas.
          </p>
          {openStripe}
        </div>
      ) : account ? (
        <div className="mt-4">
          <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            {account.detailsSubmitted
              ? "Stripe går igenom dina uppgifter. Du kan ta betalt med kort så fort de är klara."
              : "Stripe behöver några uppgifter till innan du kan ta betalt med kort."}
          </p>
          <div className="mt-4">
            {button(
              "onboard",
              account.detailsSubmitted ? "Se vad Stripe saknar" : "Fortsätt hos Stripe",
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-sm text-[color:var(--ink)]/75">
            {status.legacy
              ? "Kortbetalningar går i dag till ett Stripe-konto som StayBoost har ställt in. Koppla ditt eget så går de direkt till dig."
              : "Koppla ditt Stripe-konto så kan gästerna betala med kort när de bokar."}
          </p>
          {status.oauthAvailable ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {button("link", "Koppla befintligt Stripe-konto")}
              {button("onboard", "Skapa nytt Stripe-konto", false)}
            </div>
          ) : (
            <div className="mt-4">{button("onboard", "Koppla Stripe")}</div>
          )}
          <p className="mt-3 text-xs text-[color:var(--ink)]/55">
            {status.oauthAvailable
              ? "Har du redan Stripe loggar du in och godkänner StayBoost. Annars skapar du ett konto på några minuter."
              : "Har du inget konto skapar du ett hos Stripe på några minuter."}
          </p>
        </div>
      )}

      {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
    </section>
  );
}
