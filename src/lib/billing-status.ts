import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  PAYING_SUBSCRIPTION_STATUSES,
  trialDaysLeft,
} from "../../supabase/functions/_shared/billing-access";
import {
  amountForPlan,
  STAYBOOST_INTRO_MONTHLY_ORE,
} from "../../supabase/functions/_shared/saas-stripe";

export type PlanInterval = "month" | "year";
export type BillingPlan = "booking" | "all";

export type BillingStatus = {
  enabled: boolean;
  subscription: null | {
    status: string;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    hasCustomer: boolean;
    hasSubscription: boolean;
    planInterval?: PlanInterval | null;
    plan?: BillingPlan | null;
    unitAmount?: number | null;
    currency?: string;
  };
  /** True for an owner who has never had a subscription: 99 kr for the first month. */
  introAvailable?: boolean;
  trialEndsAt?: string | null;
  bookingPaused?: boolean;
};

const NO_BILLING: BillingStatus = {
  enabled: false,
  subscription: null,
  trialEndsAt: null,
  bookingPaused: false,
};

async function fetchBillingStatus(): Promise<BillingStatus> {
  if (!supabase) return NO_BILLING;
  try {
    const { data, error } = await supabase.functions.invoke("saas-billing", {
      body: { action: "status" },
    });
    // Billing must never block the operator view.
    return error || !data ? NO_BILLING : (data as BillingStatus);
  } catch {
    return NO_BILLING;
  }
}

const FRESH_FOR_MS = 5 * 60_000;
let cached: { at: number; status: Promise<BillingStatus> } | null = null;

/** Drops the shared status, for example when the owner logs out. */
export function forgetBillingStatus() {
  cached = null;
}

/**
 * The owner's StayBoost subscription and free trial. The sidebar, the banner
 * and the settings card share one request; a component that mounts when it is
 * more than five minutes old asks again.
 */
export function useBillingStatus() {
  const [data, setData] = useState<BillingStatus | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    if (!cached || Date.now() - cached.at > FRESH_FOR_MS) {
      cached = { at: Date.now(), status: fetchBillingStatus() };
    }
    void cached.status.then((status) => {
      if (alive) setData(status);
    });
    return () => {
      alive = false;
    };
  }, []);
  return { data, isPending: data === undefined };
}

/** Opens Stripe Checkout or the customer portal; returns an error text on failure. */
export async function openBilling(
  action: "checkout" | "portal",
  choice?: { plan: BillingPlan; interval: PlanInterval },
): Promise<string | null> {
  if (!supabase) return "Kunde inte öppna Stripe just nu.";
  const { data, error } = await supabase.functions.invoke("saas-billing", {
    body: { action, ...choice },
  });
  if (error || !data?.url) return "Kunde inte öppna Stripe just nu. Försök igen om en stund.";
  window.location.assign(data.url as string);
  return null;
}

export const PLAN_NAMES: Record<BillingPlan, string> = {
  all: "Allt i ett",
  booking: "Bokningssystem",
};

function kronor(ore: number) {
  return (ore / 100).toLocaleString("sv-SE");
}

export function priceLabel(plan: BillingPlan, interval: PlanInterval) {
  return `${kronor(amountForPlan(plan, interval))} kr/${interval === "year" ? "år" : "mån"}`;
}

/** The offer on Bokningssystem for an owner who has never had a subscription. */
export const INTRO_LABEL = `Första månaden ${kronor(STAYBOOST_INTRO_MONTHLY_ORE)} kr`;

/** What the owner pays, from the subscription's own price; older prices stay as they are. */
export function subscriptionPriceLabel(
  subscription: NonNullable<BillingStatus["subscription"]>,
): string | null {
  const { plan, planInterval, unitAmount } = subscription;
  if (!plan || !planInterval) return null;
  if (unitAmount == null) return priceLabel(plan, planInterval);
  if (planInterval === "month" && unitAmount === STAYBOOST_INTRO_MONTHLY_ORE)
    return `${kronor(unitAmount)} kr första månaden, sedan ${priceLabel("booking", "month")}`;
  return `${kronor(unitAmount)} kr/${planInterval === "year" ? "år" : "mån"}`;
}

export function statusLabel(status: string | null | undefined) {
  switch (status) {
    case "trialing":
      return "Kort sparat";
    case "active":
      return "Aktivt";
    case "past_due":
      return "Betalning saknas";
    case "canceled":
      return "Avslutat";
    case "unpaid":
      return "Obetalt";
    case "incomplete":
      return "Betalning ej slutförd";
    case "incomplete_expired":
      return "Betalningen hann gå ut";
    case "paused":
      return "Pausat";
    default:
      return "Inget abonnemang";
  }
}

/** Statuses that have a Stripe customer portal worth opening. */
export const PORTAL_STATUSES = new Set([
  "trialing",
  "active",
  "past_due",
  "unpaid",
  "paused",
  "incomplete",
]);

export type BillingSituation =
  | { kind: "paused" }
  | { kind: "trial"; daysLeft: number }
  | { kind: "past_due" }
  | { kind: "paying" }
  | { kind: "none" };

/** What the owner needs to know about billing right now. */
export function billingSituation(
  status: BillingStatus | undefined,
  now = new Date(),
): BillingSituation {
  // Without Stripe nobody can pay, so nothing pauses and nothing counts down.
  if (!status?.enabled) return { kind: "none" };
  if (status.bookingPaused) return { kind: "paused" };
  const subscriptionStatus = status.subscription?.status ?? "";
  if (subscriptionStatus === "past_due") return { kind: "past_due" };
  if (PAYING_SUBSCRIPTION_STATUSES.has(subscriptionStatus)) return { kind: "paying" };
  const daysLeft = trialDaysLeft(status.trialEndsAt, now);
  if (daysLeft !== null && daysLeft > 0) return { kind: "trial", daysLeft };
  return { kind: "none" };
}

export function dayLabel(days: number) {
  return days === 1 ? "1 dag" : `${days} dagar`;
}

export function shortDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString("sv-SE", { day: "numeric", month: "long", year: "numeric" });
}
