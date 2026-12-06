export type BillingInterval = "month" | "year";

export type BillingPlan = "booking" | "all";

// Bokningssystem
export const STAYBOOST_MONTHLY_ORE = 19_900;
export const STAYBOOST_ANNUAL_ORE = 199_000;
// Allt i ett: bokning och merförsäljning utan avgift per köp
export const STAYBOOST_ALL_MONTHLY_ORE = 49_900;
export const STAYBOOST_ALL_ANNUAL_ORE = 499_000;
export const STAYBOOST_CURRENCY = "sek";
export const OPTIONAL_SMS_TERMS = "optional_2sek_v1";
// Existing subscriptions keep the price agreed at checkout.
const LEGACY_BOOKING_ORE: Record<BillingInterval, number> = { month: 44_900, year: 449_000 };

export type SaasStripeSubscription = {
  id: string;
  customer: string | { id?: string };
  status: string;
  current_period_end?: number | null;
  cancel_at_period_end: boolean;
  created?: number;
  metadata?: Record<string, string>;
  items?: {
    data?: Array<{
      current_period_end?: number | null;
      price?: {
        id?: string;
        unit_amount?: number | null;
        currency?: string;
        recurring?: { interval?: string } | null;
      };
    }>;
  };
};

/** A conditional billing write must change its version, even within the same millisecond. */
export function nextBillingTimestamp(previous?: string | null): string {
  const minimum = previous ? Date.parse(previous) + 1 : 0;
  return new Date(Math.max(Date.now(), minimum)).toISOString();
}

/** A newer cancelled attempt must not replace an older paying subscription. */
export function selectCurrentSaasSubscription(
  subscriptions: SaasStripeSubscription[],
  preferredSubscriptionId?: string | null,
): SaasStripeSubscription | null {
  const priority = (status: string) =>
    ["trialing", "active"].includes(status)
      ? 0
      : status === "past_due"
        ? 1
        : ["unpaid", "paused", "incomplete"].includes(status)
          ? 2
          : 3;
  return (
    [...subscriptions].sort((a, b) => {
      const group = priority(a.status) - priority(b.status);
      if (group) return group;
      if (priority(a.status) < 3) {
        const preferred =
          Number(b.id === preferredSubscriptionId) - Number(a.id === preferredSubscriptionId);
        if (preferred) return preferred;
      }
      return Number(b.created ?? 0) - Number(a.created ?? 0);
    })[0] ?? null
  );
}

type StripeList<T> = { data?: T[]; has_more?: boolean };
type StripeTaxRate = {
  id: string;
  active?: boolean;
  percentage?: number;
  inclusive?: boolean;
  country?: string | null;
  metadata?: Record<string, string>;
};
export type SaasCheckoutSession = {
  id: string;
  url?: string | null;
  status?: string | null;
  mode?: string | null;
  client_reference_id?: string | null;
  customer?: string | { id?: string } | null;
  subscription?: string | { id?: string } | null;
  metadata?: Record<string, string>;
  expires_at?: number;
};
type StripePortalConfiguration = {
  id: string;
  active?: boolean;
  metadata?: Record<string, string>;
};

function stringId(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "id" in value && typeof value.id === "string") {
    return value.id;
  }
  return null;
}

async function stripeRequest<T>(params: {
  secretKey: string;
  path: string;
  method?: "GET" | "POST";
  body?: URLSearchParams;
  idempotencyKey?: string;
}): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${params.secretKey}`,
  };
  if (params.body) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (params.idempotencyKey) headers["Idempotency-Key"] = params.idempotencyKey;

  const response = await fetch(`https://api.stripe.com${params.path}`, {
    method: params.method ?? "POST",
    headers,
    body: params.body?.toString(),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.error?.message ?? `Stripe svarade ${response.status}`);
  }
  return data as T;
}

export function amountForPlan(plan: BillingPlan, interval: BillingInterval) {
  if (plan === "all")
    return interval === "year" ? STAYBOOST_ALL_ANNUAL_ORE : STAYBOOST_ALL_MONTHLY_ORE;
  return interval === "year" ? STAYBOOST_ANNUAL_ORE : STAYBOOST_MONTHLY_ORE;
}

export function amountForInterval(interval: BillingInterval) {
  return amountForPlan("booking", interval);
}

/** The plan a Stripe price belongs to, from its amount and interval. */
export function planForPrice(
  interval: BillingInterval | null,
  unitAmount: number | null,
): BillingPlan | null {
  if (!interval || unitAmount == null) return null;
  if (unitAmount === amountForPlan("all", interval)) return "all";
  if (
    unitAmount === amountForPlan("booking", interval) ||
    unitAmount === LEGACY_BOOKING_ORE[interval]
  ) {
    return "booking";
  }
  return null;
}

export function subscriptionStripeDetails(subscription: SaasStripeSubscription) {
  const price = subscription.items?.data?.[0]?.price;
  const interval = price?.recurring?.interval;
  const planInterval: BillingInterval | null =
    interval === "year" || interval === "month" ? interval : null;
  let smsTerms: typeof OPTIONAL_SMS_TERMS | "unavailable" | null = null;
  if (
    price?.currency === STAYBOOST_CURRENCY &&
    planInterval &&
    price.unit_amount === amountForPlan("booking", planInterval)
  ) {
    // A current booking price alone does not grant included SMS or authorize paid SMS.
    smsTerms =
      subscription.metadata?.sms_terms === OPTIONAL_SMS_TERMS ? OPTIONAL_SMS_TERMS : "unavailable";
  }
  return {
    priceId: price?.id ?? null,
    planInterval,
    smsTerms,
    unitAmount: price?.unit_amount ?? null,
    currency: price?.currency ?? null,
    customerId: stringId(subscription.customer),
    currentPeriodEnd: subscriptionCurrentPeriodEnd(subscription),
  };
}

/** Basil moved the period to the priced item; older API responses keep it above. */
export function subscriptionCurrentPeriodEnd(subscription: SaasStripeSubscription): number | null {
  const end = subscription.items?.data?.[0]?.current_period_end ?? subscription.current_period_end;
  return typeof end === "number" && Number.isFinite(end) ? end : null;
}

export function subscriptionPlan(subscription: SaasStripeSubscription): BillingPlan | null {
  const details = subscriptionStripeDetails(subscription);
  return planForPrice(details.planInterval, details.unitAmount);
}

export function isAllowedSaasSubscriptionPrice(subscription: SaasStripeSubscription) {
  const details = subscriptionStripeDetails(subscription);
  if (details.currency !== STAYBOOST_CURRENCY) return false;
  return planForPrice(details.planInterval, details.unitAmount) !== null;
}

export async function createSaasCustomer(params: {
  secretKey: string;
  email: string;
  ownerId: string;
}): Promise<{ id: string }> {
  const body = new URLSearchParams();
  body.set("email", params.email);
  body.set("metadata[owner_id]", params.ownerId);
  body.set("metadata[product]", "stayboost");
  return stripeRequest<{ id: string }>({
    secretKey: params.secretKey,
    path: "/v1/customers",
    body,
    idempotencyKey: `stayboost-customer-${params.ownerId}`,
  });
}

export async function ensureSwedishVatRate(secretKey: string): Promise<string> {
  const rates = await stripeList<StripeTaxRate>(secretKey, "/v1/tax_rates?active=true");
  const existing = rates.find(
    (rate) =>
      rate.active !== false &&
      Number(rate.percentage) === 25 &&
      rate.inclusive === false &&
      rate.country === "SE" &&
      rate.metadata?.product === "stayboost" &&
      rate.metadata?.purpose === "saas_subscription",
  );
  if (existing) return existing.id;

  const body = new URLSearchParams();
  body.set("display_name", "Moms");
  body.set("description", "StayBoost abonnemang — svensk moms 25 %");
  body.set("jurisdiction", "SE");
  body.set("country", "SE");
  body.set("percentage", "25");
  body.set("inclusive", "false");
  body.set("tax_type", "vat");
  body.set("metadata[product]", "stayboost");
  body.set("metadata[purpose]", "saas_subscription");
  const rate = await stripeRequest<StripeTaxRate>({
    secretKey,
    path: "/v1/tax_rates",
    body,
    idempotencyKey: "stayboost-saas-vat-se-25",
  });
  return rate.id;
}

async function stripeList<T extends { id: string }>(secretKey: string, path: string): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  const seen = new Set<string>();
  for (let page = 0; page < 100; page++) {
    const url = new URL(path, "https://api.stripe.com");
    url.searchParams.set("limit", "100");
    if (after) url.searchParams.set("starting_after", after);
    const result = await stripeRequest<StripeList<T>>({
      secretKey,
      path: `${url.pathname}${url.search}`,
      method: "GET",
    });
    if (!Array.isArray(result?.data)) throw new Error("invalid_stripe_list");
    for (const row of result.data) {
      if (!row?.id || seen.has(row.id)) throw new Error("invalid_stripe_pagination");
      seen.add(row.id);
      rows.push(row);
    }
    if (!result.has_more) return rows;
    after = result.data.at(-1)?.id ?? null;
    if (!after) throw new Error("invalid_stripe_pagination");
  }
  throw new Error("stripe_list_incomplete");
}

export async function listOwnerSaasCheckouts(params: {
  secretKey: string;
  customerId: string;
  ownerId: string;
}): Promise<SaasCheckoutSession[]> {
  const query = new URLSearchParams({ customer: params.customerId });
  const sessions = await stripeList<SaasCheckoutSession>(
    params.secretKey,
    `/v1/checkout/sessions?${query}`,
  );
  return sessions.filter(
    (session) =>
      session.mode === "subscription" &&
      stringId(session.customer) === params.customerId &&
      session.client_reference_id === params.ownerId &&
      session.metadata?.product === "stayboost" &&
      session.metadata?.owner_id === params.ownerId,
  );
}

export type SaasCheckoutChoice = {
  customerId: string;
  ownerId: string;
  interval: BillingInterval;
  plan: BillingPlan;
  /** Unix time when our free trial ends; the card is charged then. */
  trialEndUnix?: number | null;
  taxRateId: string;
  successUrl: string;
  cancelUrl: string;
};

/** Freeze the full request before claiming an attempt; retries never recalculate it. */
export function saasCheckoutBody(
  params: SaasCheckoutChoice,
  attemptId: string,
  expiresAtUnix: number,
): string {
  const amount = amountForPlan(params.plan, params.interval);
  const smsDescription =
    params.plan === "booking"
      ? "Efter aktivering kostar varje levererat SMS 2 kr exkl. moms. Beloppet läggs på nästa ordinarie abonnemangsfaktura."
      : "SMS ingår.";
  const body = new URLSearchParams();
  body.set("mode", "subscription");
  body.set("customer", params.customerId);
  body.set("client_reference_id", params.ownerId);
  body.set("success_url", params.successUrl);
  body.set("cancel_url", params.cancelUrl);
  body.set("payment_method_types[0]", "card");
  body.set("locale", "sv");
  body.set("billing_address_collection", "required");
  body.set("tax_id_collection[enabled]", "true");
  body.set("customer_update[address]", "auto");
  body.set("customer_update[name]", "auto");
  body.set("line_items[0][price_data][currency]", STAYBOOST_CURRENCY);
  body.set("line_items[0][price_data][unit_amount]", String(amount));
  body.set("line_items[0][price_data][tax_behavior]", "exclusive");
  body.set("line_items[0][price_data][recurring][interval]", params.interval);
  body.set(
    "line_items[0][price_data][product_data][name]",
    params.plan === "all" ? "StayBoost Allt i ett" : "StayBoost Bokningssystem",
  );
  body.set("line_items[0][price_data][product_data][description]", smsDescription);
  body.set("line_items[0][price_data][product_data][metadata][product]", "stayboost");
  body.set("line_items[0][tax_rates][0]", params.taxRateId);
  body.set("line_items[0][quantity]", "1");
  body.set("metadata[owner_id]", params.ownerId);
  body.set("metadata[product]", "stayboost");
  body.set("metadata[plan_interval]", params.interval);
  body.set("metadata[plan]", params.plan);
  body.set("metadata[checkout_attempt]", attemptId);
  body.set("expires_at", String(expiresAtUnix));
  body.set("subscription_data[metadata][plan]", params.plan);
  if (params.plan === "booking") {
    body.set("metadata[sms_terms]", OPTIONAL_SMS_TERMS);
    body.set("subscription_data[metadata][sms_terms]", OPTIONAL_SMS_TERMS);
  }
  if (params.trialEndUnix) {
    const end = String(params.trialEndUnix);
    body.set("metadata[trial_end]", end);
    // A delayed retry replays this exact form. Choose trial_end only if
    // Stripe's 48-hour minimum still holds throughout the session lifetime.
    if (params.trialEndUnix - expiresAtUnix >= 48 * 3600) {
      body.set("subscription_data[trial_end]", end);
    } else {
      // Checkout requires 48 hours' notice for trial_end. A free initial
      // billing period keeps the original first charge date for late signups.
      body.set("subscription_data[billing_cycle_anchor]", end);
      body.set("subscription_data[proration_behavior]", "none");
    }
  }
  body.set("subscription_data[metadata][owner_id]", params.ownerId);
  body.set("subscription_data[metadata][product]", "stayboost");
  body.set("subscription_data[metadata][plan_interval]", params.interval);
  body.set(
    "subscription_data[description]",
    `${params.interval === "year" ? "StayBoost årsabonnemang" : "StayBoost månadsabonnemang"}. ${smsDescription}`,
  );

  return body.toString();
}

export async function createSaasCheckout(params: {
  secretKey: string;
  attemptId: string;
  requestBody: string;
}): Promise<SaasCheckoutSession> {
  return stripeRequest<SaasCheckoutSession>({
    secretKey: params.secretKey,
    path: "/v1/checkout/sessions",
    body: new URLSearchParams(params.requestBody),
    idempotencyKey: `stayboost-saas-checkout-${params.attemptId}`,
  });
}

export function retrieveSaasCheckout(secretKey: string, sessionId: string) {
  return stripeRequest<SaasCheckoutSession>({
    secretKey,
    path: `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
    method: "GET",
  });
}

export function expireSaasCheckout(secretKey: string, sessionId: string) {
  return stripeRequest<SaasCheckoutSession>({
    secretKey,
    path: `/v1/checkout/sessions/${encodeURIComponent(sessionId)}/expire`,
    idempotencyKey: `stayboost-saas-expire-${sessionId}`,
  });
}

export async function listOwnerSaasSubscriptions(params: {
  secretKey: string;
  customerId: string;
  ownerId: string;
}): Promise<SaasStripeSubscription[]> {
  const query = new URLSearchParams({ customer: params.customerId, status: "all" });
  const subscriptions = await stripeList<SaasStripeSubscription>(
    params.secretKey,
    `/v1/subscriptions?${query}`,
  );
  const owned = subscriptions.filter(
    (subscription) =>
      stringId(subscription.customer) === params.customerId &&
      subscription.metadata?.product === "stayboost" &&
      subscription.metadata?.owner_id === params.ownerId,
  );
  // An unfamiliar live price may belong to an older or newer catalog. Do not
  // interpret it as no subscription and open another payable Checkout.
  if (
    owned.some(
      (sub) =>
        !isAllowedSaasSubscriptionPrice(sub) &&
        !["canceled", "incomplete_expired"].includes(sub.status),
    )
  ) {
    throw new Error("unsupported_subscription_price");
  }
  return owned
    .filter(isAllowedSaasSubscriptionPrice)
    .sort((a, b) => Number(b.created ?? 0) - Number(a.created ?? 0));
}

export async function ensureSaasPortalConfiguration(params: {
  secretKey: string;
  returnUrl: string;
}): Promise<string> {
  const configurations = await stripeList<StripePortalConfiguration>(
    params.secretKey,
    "/v1/billing_portal/configurations?active=true",
  );
  const existing = configurations.find(
    (configuration) =>
      configuration.active !== false &&
      configuration.metadata?.product === "stayboost" &&
      configuration.metadata?.purpose === "customer_self_service",
  );
  if (existing) return existing.id;

  const body = new URLSearchParams();
  body.set("name", "StayBoost kundportal");
  body.set("default_return_url", params.returnUrl);
  body.set("business_profile[headline]", "Hantera ditt StayBoost-abonnemang");
  body.set("business_profile[privacy_policy_url]", "https://stayboost.se/integritetspolicy");
  body.set("business_profile[terms_of_service_url]", "https://stayboost.se/villkor");
  body.set("features[customer_update][enabled]", "true");
  body.set("features[customer_update][allowed_updates][0]", "address");
  body.set("features[customer_update][allowed_updates][1]", "name");
  body.set("features[customer_update][allowed_updates][2]", "tax_id");
  body.set("features[invoice_history][enabled]", "true");
  body.set("features[payment_method_update][enabled]", "true");
  body.set("features[subscription_cancel][enabled]", "true");
  body.set("features[subscription_cancel][mode]", "at_period_end");
  body.set("features[subscription_cancel][proration_behavior]", "none");
  body.set("features[subscription_cancel][cancellation_reason][enabled]", "true");
  body.set("features[subscription_cancel][cancellation_reason][options][0]", "too_expensive");
  body.set("features[subscription_cancel][cancellation_reason][options][1]", "missing_features");
  body.set("features[subscription_cancel][cancellation_reason][options][2]", "unused");
  body.set("features[subscription_cancel][cancellation_reason][options][3]", "other");
  body.set("metadata[product]", "stayboost");
  body.set("metadata[purpose]", "customer_self_service");

  const configuration = await stripeRequest<StripePortalConfiguration>({
    secretKey: params.secretKey,
    path: "/v1/billing_portal/configurations",
    body,
    idempotencyKey: "stayboost-saas-customer-portal-config-v1",
  });
  return configuration.id;
}

export async function createSaasPortal(params: {
  secretKey: string;
  customerId: string;
  returnUrl: string;
  configurationId: string;
}): Promise<{ url: string }> {
  const body = new URLSearchParams();
  body.set("customer", params.customerId);
  body.set("return_url", params.returnUrl);
  body.set("configuration", params.configurationId);
  return stripeRequest<{ url: string }>({
    secretKey: params.secretKey,
    path: "/v1/billing_portal/sessions",
    body,
  });
}

export async function retrieveSaasSubscription(
  secretKey: string,
  subscriptionId: string,
): Promise<SaasStripeSubscription> {
  return stripeRequest<SaasStripeSubscription>({
    secretKey,
    path: `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
    method: "GET",
  });
}
