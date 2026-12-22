import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";

/**
 * Underlag till /vad-kostar-bokningssystem-stugor.
 * Sirvoys priser är avlästa i prisräknaren på SIRVOY_PRICING_URL med SEK och
 * månadsbetalning. Läs av dem igen och ändra datumet innan en siffra ändras.
 */
export const PRICES_CHECKED_AT = "2026-12-17";
export const SIRVOY_PRICING_URL = "https://sirvoy.com/pricing/";

export const UNIT_COUNTS = [1, 3, 10] as const;
export type UnitCount = (typeof UNIT_COUNTS)[number];

export type PlanPrice = {
  vendor: "StayBoost" | "Sirvoy";
  plan: string;
  /** Kronor per månad. null när planen inte går att köpa för så många enheter. */
  monthly: Record<UnitCount, number | null>;
};

// Abonnemanget gäller anläggningen. Priset räknas inte per stuga.
const perProperty = (kronor: number): PlanPrice["monthly"] => ({
  1: kronor,
  3: kronor,
  10: kronor,
});

export const STAYBOOST_BOOKING = {
  vendor: "StayBoost",
  plan: "Bokningssystem",
  monthly: perProperty(amountForPlan("booking", "month") / 100),
} as const satisfies PlanPrice;

export const STAYBOOST_ALL = {
  vendor: "StayBoost",
  plan: "Allt i ett",
  monthly: perProperty(amountForPlan("all", "month") / 100),
} as const satisfies PlanPrice;

export const SIRVOY_FREE = {
  vendor: "Sirvoy",
  plan: "Free",
  monthly: { 1: 0, 3: null, 10: null },
} as const satisfies PlanPrice;

export const SIRVOY_STARTER = {
  vendor: "Sirvoy",
  plan: "Starter",
  monthly: { 1: 139, 3: 189, 10: 259 },
} as const satisfies PlanPrice;

export const SIRVOY_PRO = {
  vendor: "Sirvoy",
  plan: "Pro",
  monthly: { 1: 499, 3: 699, 10: 949 },
} as const satisfies PlanPrice;

export const PLAN_PRICES: PlanPrice[] = [
  STAYBOOST_BOOKING,
  STAYBOOST_ALL,
  SIRVOY_FREE,
  SIRVOY_STARTER,
  SIRVOY_PRO,
];

export function priceRange(units: UnitCount) {
  const prices = PLAN_PRICES.map((plan) => plan.monthly[units]).filter(
    (price): price is number => price !== null,
  );
  return { lowest: Math.min(...prices), highest: Math.max(...prices) };
}
