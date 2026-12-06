import { Link } from "@tanstack/react-router";
import { CreditCard } from "lucide-react";
import {
  billingSituation,
  dayLabel,
  PLAN_NAMES,
  PORTAL_STATUSES,
  priceLabel,
  statusLabel,
  useBillingStatus,
} from "@/lib/billing-status";

/** A one-glance summary in the sidebar; the settings page holds the full card. */
export function BillingPanel() {
  const { data: status, error } = useBillingStatus();
  if (error)
    return (
      <Link
        to="/app/installningar"
        hash="abonnemang"
        className="mb-2 block rounded-xl border border-line bg-bg/70 p-3 text-xs text-ink transition hover:bg-bg"
      >
        <span className="block font-bold">Abonnemang</span>
        <span className="mt-1 block">Status kunde inte hämtas</span>
        <span className="mt-2 block font-semibold underline underline-offset-2">Försök igen</span>
      </Link>
    );
  if (!status?.enabled) return null;

  const situation = billingSituation(status);
  const subscription = status.subscription;
  const live = PORTAL_STATUSES.has(subscription?.status ?? "");
  const plan =
    live && subscription?.plan && subscription.planInterval
      ? `${PLAN_NAMES[subscription.plan]} · ${priceLabel(subscription.plan, subscription.planInterval)}`
      : "Abonnemang";
  const line =
    situation.kind === "paused"
      ? "Bokningssidan är pausad"
      : situation.kind === "trial"
        ? `Gratis i ${dayLabel(situation.daysLeft)} till`
        : statusLabel(subscription?.status);
  const attention = situation.kind === "paused" || situation.kind === "past_due";

  return (
    <Link
      to="/app/installningar"
      hash="abonnemang"
      className="mb-2 flex items-start gap-2.5 rounded-xl border border-line bg-bg/70 p-3 text-ink transition hover:bg-bg"
    >
      <CreditCard size={15} className="mt-0.5 shrink-0 text-ink/65" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px] font-bold">{plan}</span>
        <span
          className={`mt-0.5 block text-[10px] font-semibold ${attention ? "text-red-700" : "text-ink/65"}`}
        >
          {line}
        </span>
        {situation.kind === "paying" ? null : (
          <span className="mt-2 block text-[10px] font-bold text-ink/80 underline underline-offset-2">
            {situation.kind === "past_due" ? "Byt kort" : live ? "Hantera" : "Välj plan"}
          </span>
        )}
      </span>
    </Link>
  );
}
