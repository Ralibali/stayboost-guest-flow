import { sendAnalyticsEvent } from "./ga4Runtime";

/** Fixed milestones, never account data or revenue. The transport requires consent. */
export const OWNER_FUNNEL_EVENTS = {
  SIGNUP_SUCCEEDED: "owner_signup_succeeded",
  ONBOARDING_SUCCEEDED: "property_onboarding_succeeded",
  CHECKOUT_OPENED: "subscription_checkout_opened",
} as const;

export function trackOwnerSignupSucceeded(): void {
  sendAnalyticsEvent(OWNER_FUNNEL_EVENTS.SIGNUP_SUCCEEDED, { u: "/internal" });
}

export function trackOwnerOnboardingSucceeded(): void {
  sendAnalyticsEvent(OWNER_FUNNEL_EVENTS.ONBOARDING_SUCCEEDED, { u: "/internal" });
}

export function trackSubscriptionCheckoutOpened(
  choice?: { plan: "booking" | "all"; interval: "month" | "year" },
  callback?: () => void,
): void {
  // Select these two enum values explicitly; never forward a caller's payload.
  const props: Record<string, string> = {};
  if (choice?.plan === "booking" || choice?.plan === "all") props.plan = choice.plan;
  if (choice?.interval === "month" || choice?.interval === "year") props.interval = choice.interval;
  sendAnalyticsEvent(OWNER_FUNNEL_EVENTS.CHECKOUT_OPENED, {
    u: "/internal",
    props,
    callback,
  });
}
