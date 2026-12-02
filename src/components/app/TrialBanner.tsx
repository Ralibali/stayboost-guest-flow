import { Link, useLocation } from "@tanstack/react-router";
import { AlertTriangle, ArrowRight, Clock } from "lucide-react";
import { billingSituation, dayLabel, useBillingStatus } from "@/lib/billing-status";

/**
 * A short notice on every operator page when the free trial ends within a
 * week, has ended, or a payment failed. The settings page shows the full card.
 */
export function TrialBanner() {
  const { pathname } = useLocation();
  const { data } = useBillingStatus();
  if (pathname.startsWith("/app/installningar")) return null;

  const situation = billingSituation(data);
  const notice =
    situation.kind === "paused"
      ? {
          paused: true,
          title: "Bokningssidan är pausad",
          text: "Provperioden är slut. Välj en plan så kan gäster boka igen. Allt du har lagt in finns kvar.",
          action: "Välj plan",
        }
      : situation.kind === "past_due"
        ? {
            paused: false,
            title: "Betalningen gick inte igenom",
            text: "Byt kort så fortsätter bokningssidan att ta emot bokningar.",
            action: "Byt kort",
          }
        : situation.kind === "trial" && situation.daysLeft <= 7
          ? {
              paused: false,
              title: `${dayLabel(situation.daysLeft)} kvar av provperioden`,
              text: "Välj plan nu så fortsätter bokningssidan utan uppehåll.",
              action: "Välj plan",
            }
          : null;
  if (!notice) return null;

  const Icon = situation.kind === "trial" ? Clock : AlertTriangle;
  return (
    <Link
      to="/app/installningar"
      className={`flex flex-col gap-2 rounded-2xl border px-4 py-3 transition sm:flex-row sm:items-center sm:justify-between ${
        notice.paused
          ? "border-red-200 bg-red-50 text-red-950 hover:bg-red-100/70"
          : "border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100/70"
      }`}
    >
      <span className="flex items-start gap-2.5">
        <Icon size={16} className="mt-0.5 shrink-0" />
        <span>
          <span className="block text-[13px] font-bold">{notice.title}</span>
          <span className="block text-[12px] opacity-75">{notice.text}</span>
        </span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 self-start rounded-full bg-white/80 px-3 py-1.5 text-[12px] font-bold sm:self-center">
        {notice.action} <ArrowRight size={13} />
      </span>
    </Link>
  );
}
