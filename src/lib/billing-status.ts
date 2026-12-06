import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase";
import {
  PAYING_SUBSCRIPTION_STATUSES,
  trialDaysLeft,
} from "../../supabase/functions/_shared/billing-access";
import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";
import { isHostedStripeCheckout } from "./glamping-embed";
import { trackSubscriptionCheckoutOpened } from "./owner-funnel";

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
    smsTerms?: "optional_2sek_v1" | "unavailable" | null;
    currency?: string;
  };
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
  const { data, error } = await supabase.functions.invoke("saas-billing", {
    body: { action: "status" },
  });
  if (
    error ||
    !data ||
    typeof data.enabled !== "boolean" ||
    (data.subscription !== null && typeof data.subscription?.status !== "string")
  )
    throw new Error("billing_status_unavailable");
  return data as BillingStatus;
}

const FRESH_FOR_MS = 5 * 60_000;
type BillingSnapshot = {
  ownerId: string | null | undefined;
  data: BillingStatus | undefined;
  error: string | null;
  isPending: boolean;
};
const EMPTY_BILLING: BillingSnapshot = {
  ownerId: undefined,
  data: undefined,
  error: null,
  isPending: true,
};
let snapshot = EMPTY_BILLING;
let cached: { ownerId: string; at: number; pending: boolean } | null = null;
const listeners = new Set<() => void>();
let unsubscribeAuth: (() => void) | null = null;
let authGeneration = 0;
let authRevision = 0;

function publishBilling(next: BillingSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

function setBillingOwner(ownerId: string | null) {
  if (snapshot.ownerId === ownerId) return;
  cached = null;
  publishBilling({ ownerId, data: undefined, error: null, isPending: ownerId !== null });
}

function readBillingOwner() {
  if (!supabase) return;
  const generation = authGeneration;
  const revision = authRevision;
  void supabase.auth.getSession().then(
    ({ data, error }) => {
      // An auth event is newer evidence than an earlier getSession request.
      if (generation !== authGeneration || revision !== authRevision) return;
      if (error) {
        publishBilling({
          ...EMPTY_BILLING,
          isPending: false,
          error: "Inloggningen kunde inte kontrolleras. Försök igen.",
        });
        return;
      }
      setBillingOwner(data.session?.user.id ?? null);
    },
    () => {
      if (generation !== authGeneration || revision !== authRevision) return;
      publishBilling({
        ...EMPTY_BILLING,
        isPending: false,
        error: "Inloggningen kunde inte kontrolleras. Försök igen.",
      });
    },
  );
}

function watchBillingOwner() {
  if (!supabase) {
    publishBilling({ ownerId: null, data: NO_BILLING, error: null, isPending: false });
    return;
  }
  const generation = ++authGeneration;
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    if (generation !== authGeneration) return;
    authRevision += 1;
    setBillingOwner(session?.user.id ?? null);
  });
  unsubscribeAuth = () => data.subscription.unsubscribe();
  readBillingOwner();
}

function subscribeBilling(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) watchBillingOwner();
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    authGeneration += 1;
    unsubscribeAuth?.();
    unsubscribeAuth = null;
    cached = null;
    // Auth can change while no billing view is mounted. Never paint the prior
    // owner's snapshot before checking the session on the next mount.
    snapshot = EMPTY_BILLING;
  };
}

function requestBillingStatus(force = false) {
  const ownerId = snapshot.ownerId;
  if (!ownerId) return;
  if (
    cached?.ownerId === ownerId &&
    (cached.pending || (!force && Date.now() - cached.at < FRESH_FOR_MS))
  )
    return;
  const request = { ownerId, at: Date.now(), pending: true };
  cached = request;
  publishBilling({ ownerId, data: undefined, error: null, isPending: true });
  void fetchBillingStatus().then(
    (data) => {
      // Every owner change, logout or newer request invalidates older replies.
      if (cached !== request || snapshot.ownerId !== ownerId) return;
      request.at = Date.now();
      request.pending = false;
      publishBilling({ ownerId, data, error: null, isPending: false });
    },
    () => {
      if (cached !== request || snapshot.ownerId !== ownerId) return;
      // A failed read is not evidence that Stripe is disabled. It is not a
      // successful cache entry, so a retry or the next mounted view asks again.
      cached = null;
      publishBilling({
        ownerId,
        data: undefined,
        error: "Abonnemanget kunde inte hämtas. Kontrollera anslutningen och försök igen.",
        isPending: false,
      });
    },
  );
}

const retryBillingStatus = () => {
  if (snapshot.ownerId) requestBillingStatus(true);
  else readBillingOwner();
};

/** Drops the shared status, for example when the owner logs out. */
export function forgetBillingStatus() {
  cached = null;
  publishBilling({
    ...EMPTY_BILLING,
    ownerId: snapshot.ownerId,
    isPending: snapshot.ownerId !== null,
  });
}

/**
 * The owner's StayBoost subscription and free trial. The sidebar, the banner
 * and the settings card share one request; a component that mounts when it is
 * more than five minutes old asks again.
 */
export function useBillingStatus() {
  const state = useSyncExternalStore(
    subscribeBilling,
    () => snapshot,
    () => EMPTY_BILLING,
  );
  useEffect(() => {
    requestBillingStatus();
  }, [state.ownerId]);
  return { ...state, retry: retryBillingStatus };
}

/** Opens Stripe Checkout or the customer portal; returns an error text on failure. */
export async function openBilling(
  action: "checkout" | "portal",
  choice?: { plan: BillingPlan; interval: PlanInterval },
): Promise<string | null> {
  if (!supabase) return "Kunde inte öppna Stripe just nu.";
  try {
    const { data, error } = await supabase.functions.invoke("saas-billing", {
      body: { action, ...choice },
    });
    if (error || typeof data?.url !== "string" || !data.url.trim())
      return "Kunde inte öppna Stripe just nu. Försök igen om en stund.";
    if (action === "checkout") {
      if (!isHostedStripeCheckout(data.url))
        return "Kunde inte öppna Stripe just nu. Försök igen om en stund.";
      // Let the consent-gated event finish before leaving this document. The
      // transport immediately continues without consent, or after at most 750 ms.
      // Opening Checkout is not evidence that a subscription has been paid.
      await new Promise<void>((resolve) => trackSubscriptionCheckoutOpened(choice, resolve));
    }
    window.location.assign(data.url);
    return null;
  } catch {
    return "Kunde inte öppna Stripe just nu. Försök igen om en stund.";
  }
}

export const PLAN_NAMES: Record<BillingPlan, string> = {
  all: "Allt i ett",
  booking: "Bokningssystem",
};

function recurringPriceLabel(amountOre: number, interval: PlanInterval) {
  return `${(amountOre / 100).toLocaleString("sv-SE")} kr/${interval === "year" ? "år" : "mån"}`;
}

export function priceLabel(plan: BillingPlan, interval: PlanInterval) {
  return recurringPriceLabel(amountForPlan(plan, interval), interval);
}

/** The owner's actual Stripe amount may differ from the current list price. */
export function subscriptionLabel(subscription: NonNullable<BillingStatus["subscription"]>) {
  const name = subscription.plan ? PLAN_NAMES[subscription.plan] : "Abonnemang";
  const { unitAmount, planInterval, currency } = subscription;
  if (
    !planInterval ||
    currency?.toLowerCase() !== "sek" ||
    typeof unitAmount !== "number" ||
    !Number.isSafeInteger(unitAmount) ||
    unitAmount < 0
  )
    return name;
  return `${name} · ${recurringPriceLabel(unitAmount, planInterval)}`;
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
