import { Link } from "@tanstack/react-router";
import { CreditCard } from "lucide-react";
import {
  billingSituation,
  dayLabel,
  PLAN_NAMES,
  PORTAL_STATUSES,
  statusLabel,
  subscriptionPriceLabel,
  useBillingStatus,
} from "@/lib/billing-status";

/** A one-glance summary in the sidebar; the settings page holds the full card. */
export function BillingPanel() {
  const { data: status } = useBillingStatus();
  if (!status?.enabled) return null;

  const situation = billingSituation(status);
  const subscription = status.subscription;
  const live = PORTAL_STATUSES.has(subscription?.status ?? "");
  const price = live && subscription ? subscriptionPriceLabel(subscription) : null;
  const plan =
    subscription?.plan && price ? `${PLAN_NAMES[subscription.plan]} · ${price}` : "Abonnemang";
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
      className="mb-2 flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] p-3 text-white transition hover:bg-white/[0.1]"
    >
      <CreditCard size={15} className="mt-0.5 shrink-0 text-white/55" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px] font-bold">{plan}</span>
        <span
          className={`mt-0.5 block text-[10px] font-semibold ${attention ? "text-red-200" : "text-white/55"}`}
        >
          {line}
        </span>
        {situation.kind === "paying" ? null : (
          <span className="mt-2 block text-[10px] font-bold text-white/80 underline underline-offset-2">
            {situation.kind === "past_due" ? "Byt kort" : live ? "Hantera" : "Välj plan"}
          </span>
        )}
      </span>
    </Link>
  );
}
