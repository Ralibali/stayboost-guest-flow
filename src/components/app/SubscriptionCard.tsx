import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { SubscriptionSmsSettings } from "./SubscriptionSmsSettings";
import {
  billingSituation,
  dayLabel,
  openBilling,
  PLAN_NAMES,
  PORTAL_STATUSES,
  priceLabel,
  subscriptionLabel,
  shortDate,
  statusLabel,
  useBillingStatus,
  type BillingPlan,
  type PlanInterval,
} from "@/lib/billing-status";

const PLANS: Array<{ key: BillingPlan; blurb: string; recommended?: boolean }> = [
  {
    key: "all",
    blurb: "Bokningar och merförsäljning. Sms ingår. Ingen StayBoost-avgift per tillvalsköp.",
    recommended: true,
  },
  {
    key: "booking",
    blurb:
      "Bokningar, kalender, incheckning och dagsvyer. Valfria sms kostar 2 kr per levererat sms.",
  },
];

/** The owner's plan, free trial and payment, at the top of the settings page. */
export function SubscriptionCard() {
  const { ownerId, data: status, isPending, error: statusError, retry } = useBillingStatus();
  const [billingInterval, setBillingInterval] = useState<PlanInterval>("month");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [returned, setReturned] = useState<string | null>(null);

  useEffect(() => {
    setReturned(new URLSearchParams(window.location.search).get("billing"));
  }, []);

  if (statusError) {
    return (
      <section id="abonnemang" className="card-surface mt-6 p-6">
        <h2 className="font-semibold">Abonnemang</h2>
        <p role="alert" className="mt-3 text-sm text-red-700">
          {statusError}
        </p>
        <button type="button" className="btn-primary mt-4 !py-2.5" onClick={retry}>
          Försök igen
        </button>
      </section>
    );
  }

  if (isPending || !status) {
    return <section id="abonnemang" className="card-surface mt-6 h-40 animate-pulse p-6" />;
  }

  const situation = billingSituation(status);
  const subscription = status.subscription;
  const hasPortal = PORTAL_STATUSES.has(subscription?.status ?? "");
  const trialEnd = shortDate(status.trialEndsAt);

  const run = async (
    key: string,
    action: "checkout" | "portal",
    choice?: { plan: BillingPlan; interval: PlanInterval },
  ) => {
    setBusy(key);
    setError(null);
    const failure = await openBilling(action, choice);
    if (failure) {
      setError(failure);
      setBusy(null);
    }
  };

  return (
    <section id="abonnemang" className="card-surface mt-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Abonnemang</h2>
          <p className="mt-1 text-sm text-[color:var(--ink)]/60">
            Priser exkl. moms. Ingen bindningstid.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-[11px] font-bold ${
            situation.kind === "paused"
              ? "bg-red-50 text-red-800"
              : situation.kind === "past_due"
                ? "bg-amber-50 text-amber-900"
                : situation.kind === "paying"
                  ? "bg-emerald-50 text-emerald-900"
                  : "bg-[color:var(--forest)]/[0.07] text-[color:var(--forest)]"
          }`}
        >
          {situation.kind === "paused"
            ? "Pausad"
            : situation.kind === "trial"
              ? `Gratis i ${dayLabel(situation.daysLeft)} till`
              : statusLabel(subscription?.status)}
        </span>
      </div>

      {returned === "success" && ["active", "trialing"].includes(subscription?.status ?? "") ? (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          {subscription?.status === "trialing" && subscription.currentPeriodEnd
            ? `Klart! Kortet är sparat och vi drar första betalningen ${shortDate(subscription.currentPeriodEnd)}.`
            : "Klart! Abonnemanget är igång."}
        </p>
      ) : null}
      {returned === "success" && !["active", "trialing"].includes(subscription?.status ?? "") ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p>
            Abonnemanget är inte bekräftat ännu. Uppdatera statusen om du nyss slutförde
            betalningen.
          </p>
          <button
            type="button"
            onClick={retry}
            className="mt-2 min-h-11 font-semibold underline underline-offset-2"
          >
            Uppdatera betalningsstatus
          </button>
        </div>
      ) : null}
      {returned === "cancelled" && !hasPortal ? (
        <p className="mt-4 rounded-xl bg-[color:var(--forest)]/[0.05] px-4 py-3 text-sm text-[color:var(--ink)]/70">
          Du lämnade betalningen. Välj en plan nedan om du vill fortsätta.
        </p>
      ) : null}

      {situation.kind === "paused" ? (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>
            Provperioden tog slut{trialEnd ? ` ${trialEnd}` : ""}. Gäster kan inte boka förrän du
            väljer en plan, men allt du har lagt in finns kvar. Bokningssidan öppnar igen så fort
            betalningen är klar.
          </span>
        </p>
      ) : null}
      {situation.kind === "past_due" ? (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          Senaste betalningen gick inte igenom. Byt kort så fortsätter bokningssidan att ta emot
          bokningar.
        </p>
      ) : null}

      {!status.enabled ? (
        <p className="mt-4 rounded-xl bg-[color:var(--forest)]/[0.05] px-4 py-3 text-sm text-[color:var(--ink)]/70">
          Betalning via Stripe är inte inställd ännu.
        </p>
      ) : hasPortal && subscription ? (
        <div className="mt-5">
          {subscription.plan ? (
            <p className="text-[15px] font-semibold">{subscriptionLabel(subscription)}</p>
          ) : null}
          <p className="mt-1 text-sm text-[color:var(--ink)]/65">
            {subscription.cancelAtPeriodEnd && subscription.currentPeriodEnd
              ? `Avslutas ${shortDate(subscription.currentPeriodEnd)}.`
              : subscription.status === "trialing" && subscription.currentPeriodEnd
                ? `Gratis till ${shortDate(subscription.currentPeriodEnd)}. Sedan drar vi beloppet från kortet.`
                : subscription.status === "active" && subscription.currentPeriodEnd
                  ? `Nästa betalning ${shortDate(subscription.currentPeriodEnd)}.`
                  : null}
          </p>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => run("portal", "portal")}
            className="btn-primary mt-4 !py-2.5 disabled:opacity-50"
          >
            {busy === "portal" ? <Loader2 size={15} className="animate-spin" /> : null}
            Hantera abonnemang
          </button>
          <p className="mt-2 text-xs text-[color:var(--ink)]/55">
            Byt kort, hämta kvitton eller avsluta. Vill du byta plan?{" "}
            <a href="mailto:info@auroramedia.se" className="underline">
              Mejla oss
            </a>
            .
          </p>
          {ownerId && subscription.smsTerms !== "unavailable" ? (
            <SubscriptionSmsSettings
              key={`${ownerId}:${subscription.plan}:${subscription.unitAmount}:${subscription.status}:${subscription.smsTerms}`}
              ownerId={ownerId}
            />
          ) : null}
        </div>
      ) : (
        <div className="mt-5">
          {situation.kind === "trial" ? (
            <p className="text-sm text-[color:var(--ink)]/75">
              Du testar gratis till och med {trialEnd}. Välj plan nu så fortsätter bokningssidan
              utan uppehåll. Vi drar första betalningen när provperioden är slut.
            </p>
          ) : null}

          <div
            role="radiogroup"
            aria-label="Betala per"
            className="mt-4 inline-flex rounded-full border border-[color:var(--line)] bg-white p-1 text-xs font-semibold"
          >
            {(["month", "year"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={billingInterval === value}
                onClick={() => setBillingInterval(value)}
                className={`rounded-full px-3.5 py-1.5 transition ${
                  billingInterval === value
                    ? "bg-[color:var(--forest)] text-white"
                    : "text-[color:var(--ink)]/60 hover:text-[color:var(--ink)]"
                }`}
              >
                {value === "month" ? "Per månad" : "Per år · 2 mån gratis"}
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {PLANS.map((plan) => {
              const key = `${plan.key}-${billingInterval}`;
              return (
                <div
                  key={plan.key}
                  className={`flex flex-col rounded-2xl border p-4 ${
                    plan.recommended
                      ? "border-[color:var(--forest)] bg-[color:var(--forest)]/[0.03]"
                      : "border-[color:var(--line)] bg-white"
                  }`}
                >
                  {plan.recommended ? (
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--brass)]">
                      Vi rekommenderar
                    </p>
                  ) : null}
                  <p className="mt-1 font-semibold">{PLAN_NAMES[plan.key]}</p>
                  <p className="mt-1 font-[Fraunces] text-2xl font-semibold">
                    {priceLabel(plan.key, billingInterval)}
                  </p>
                  <p className="mt-2 flex-1 text-sm text-[color:var(--ink)]/65">{plan.blurb}</p>
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() =>
                      run(key, "checkout", { plan: plan.key, interval: billingInterval })
                    }
                    className={`${plan.recommended ? "btn-primary" : "btn-ghost"} mt-4 w-full !py-2.5 disabled:opacity-50`}
                  >
                    {busy === key ? <Loader2 size={15} className="animate-spin" /> : null}
                    Välj {PLAN_NAMES[plan.key]}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
    </section>
  );
}
