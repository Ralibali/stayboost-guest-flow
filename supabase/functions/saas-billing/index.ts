import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { bookingPausedByBilling, checkoutTrialEnd } from "../_shared/billing-access.ts";
import {
  createSaasCustomer,
  createSaasPortal,
  ensureSaasPortalConfiguration,
  ensureSwedishVatRate,
  listOwnerSaasSubscriptions,
  nextBillingTimestamp,
  selectCurrentSaasSubscription,
  subscriptionPlan,
  subscriptionStripeDetails,
  type BillingInterval,
  type BillingPlan,
  type SaasStripeSubscription,
} from "../_shared/saas-stripe.ts";
import {
  SaasCheckoutError,
  startSaasCheckout,
  type SaasCheckoutAttempt,
  type SaasCheckoutStore,
} from "../_shared/saas-checkout.ts";

type Action = "status" | "checkout" | "portal" | "checkout_readiness";
type Admin = SupabaseClient;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const subscriptionColumns =
  "owner_id, stripe_customer_id, stripe_subscription_id, stripe_price_id, status, sms_terms, current_period_end, cancel_at_period_end, updated_at";

const existingSubscriptionStatuses = new Set([
  "trialing",
  "active",
  "past_due",
  "unpaid",
  "paused",
  "incomplete",
]);

function unixToIso(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value)
    ? new Date(value * 1000).toISOString()
    : null;
}

function safePublicAppUrl(value: string | undefined) {
  if (!value) return "https://stayboost.se";
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.origin : "https://stayboost.se";
  } catch {
    return "https://stayboost.se";
  }
}

async function persistSubscription(
  admin: Admin,
  ownerId: string,
  subscription: SaasStripeSubscription,
  observed: { updated_at: string; stripe_subscription_id: string | null },
) {
  const details = subscriptionStripeDetails(subscription);
  if (!details.customerId) throw new Error("Stripe-abonnemanget saknar customer");

  let query = admin
    .from("account_subscriptions")
    .update({
      owner_id: ownerId,
      stripe_customer_id: details.customerId,
      stripe_subscription_id: subscription.id,
      stripe_price_id: details.priceId,
      status: subscription.status,
      sms_terms: details.smsTerms,
      current_period_end: unixToIso(details.currentPeriodEnd),
      cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
      updated_at: nextBillingTimestamp(observed.updated_at),
    })
    .eq("owner_id", ownerId)
    .eq("updated_at", observed.updated_at);
  query = observed.stripe_subscription_id
    ? query.eq("stripe_subscription_id", observed.stripe_subscription_id)
    : query.is("stripe_subscription_id", null);
  const { data, error } = await query.select(subscriptionColumns).maybeSingle();
  if (error || !data) throw error ?? new Error("billing_state_changed");
  return { row: data, details };
}

async function syncFromStripe(
  admin: Admin,
  stripeKey: string,
  ownerId: string,
  customerId: string | null,
  observed: { updated_at: string; stripe_subscription_id: string | null },
) {
  if (!customerId) return null;
  const subscriptions = await listOwnerSaasSubscriptions({
    secretKey: stripeKey,
    customerId,
    ownerId,
  });
  const subscription = selectCurrentSaasSubscription(
    subscriptions,
    observed.stripe_subscription_id,
  );
  if (!subscription) return null;
  const persisted = await persistSubscription(admin, ownerId, subscription, observed);
  return { subscription, ...persisted };
}

function checkoutStore(admin: Admin): SaasCheckoutStore {
  return {
    async claim(draft, previous) {
      const { data, error } = await admin.rpc("claim_saas_checkout", {
        p_owner_id: draft.owner_id,
        p_attempt_id: draft.attempt_id,
        p_customer_id: draft.stripe_customer_id,
        p_request_body: draft.request_body,
        p_expires_at: draft.expires_at,
        p_expected_attempt_id: previous?.attemptId ?? null,
        p_closed_session_id: previous?.closedSessionId ?? null,
      });
      if (error || !data) throw error ?? new Error("checkout_state_unavailable");
      return data as SaasCheckoutAttempt;
    },
    async bind(ownerId, attemptId, sessionId) {
      const { data, error } = await admin.rpc("bind_saas_checkout", {
        p_owner_id: ownerId,
        p_attempt_id: attemptId,
        p_session_id: sessionId,
      });
      if (error) throw error;
      return data === true;
    },
    async current(ownerId, attemptId) {
      const { data, error } = await admin
        .from("saas_checkout_intents")
        .select("attempt_id")
        .eq("owner_id", ownerId)
        .maybeSingle();
      if (error) throw error;
      return data?.attempt_id === attemptId;
    },
  };
}

function publicSubscription(
  row: Record<string, unknown> | null | undefined,
  stripeSubscription?: SaasStripeSubscription | null,
) {
  if (!row) return null;
  const details = stripeSubscription ? subscriptionStripeDetails(stripeSubscription) : null;
  return {
    status: String(row.status ?? "inactive"),
    smsTerms: row.sms_terms ?? null,
    currentPeriodEnd: (row.current_period_end as string | null | undefined) ?? null,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    hasCustomer: Boolean(row.stripe_customer_id),
    hasSubscription: Boolean(row.stripe_subscription_id),
    planInterval: details?.planInterval ?? null,
    plan: stripeSubscription ? subscriptionPlan(stripeSubscription) : null,
    unitAmount: details?.unitAmount ?? null,
    currency: details?.currency ?? "sek",
  };
}

function checkoutPaused() {
  return (
    Deno.env.get("SAAS_CHECKOUT_PAUSED") !== "false" ||
    !/^(?:sk|rk)_(?:live|test)_\S+$/.test(Deno.env.get("STRIPE_SECRET_KEY") ?? "") ||
    !/^whsec_\S+$/.test(Deno.env.get("SAAS_STRIPE_WEBHOOK_SECRET") ?? "")
  );
}

const deploymentId = Deno.env.get("DENO_DEPLOYMENT_ID") ?? null;
const region = Deno.env.get("SB_REGION") ?? null;
console.info(JSON.stringify({ paused: checkoutPaused(), deployment_id: deploymentId, region }));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "unauthorized" }, 401);

  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: userData, error: userError } = await userClient.auth.getUser();
  const user = userData?.user;
  if (userError || !user) return json({ error: "unauthorized" }, 401);

  let body: { action?: Action; interval?: BillingInterval; plan?: BillingPlan };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  if (
    !body ||
    typeof body !== "object" ||
    !body.action ||
    !["status", "checkout", "portal", "checkout_readiness"].includes(body.action)
  ) {
    return json({ error: "invalid_action" }, 400);
  }
  if (
    body.action === "checkout" &&
    ((body.plan !== undefined && body.plan !== "booking" && body.plan !== "all") ||
      (body.interval !== undefined && body.interval !== "month" && body.interval !== "year"))
  ) {
    return json({ error: "invalid_plan" }, 400);
  }
  if (body.action === "checkout_readiness") {
    return json({ paused: checkoutPaused(), deploymentId, region });
  }
  if (body.action === "checkout" && checkoutPaused()) {
    return json({ error: "checkout_paused" }, 503);
  }

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: stored, error: readError } = await admin
    .from("account_subscriptions")
    .select(subscriptionColumns)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (readError) return json({ error: "billing_state_unavailable" }, 500);

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
  const publicAppUrl = safePublicAppUrl(Deno.env.get("PUBLIC_APP_URL"));
  let subscriptionState = stored;
  let stripeSubscription: SaasStripeSubscription | null = null;

  if (stripeKey && stored?.stripe_customer_id) {
    try {
      const synced = await syncFromStripe(
        admin,
        stripeKey,
        user.id,
        stored.stripe_customer_id,
        stored,
      );
      if (synced) {
        subscriptionState = synced.row;
        stripeSubscription = synced.subscription;
      } else if (stored.stripe_subscription_id) {
        const { data: cleared, error: clearError } = await admin
          .from("account_subscriptions")
          .update({
            stripe_subscription_id: null,
            stripe_price_id: null,
            status: "inactive",
            sms_terms: null,
            current_period_end: null,
            cancel_at_period_end: false,
            updated_at: nextBillingTimestamp(stored.updated_at),
          })
          .eq("owner_id", user.id)
          .eq("updated_at", stored.updated_at)
          .eq("stripe_subscription_id", stored.stripe_subscription_id)
          .select(subscriptionColumns)
          .maybeSingle();
        if (clearError || !cleared) throw clearError ?? new Error("billing_state_changed");
        subscriptionState = cleared;
      }
    } catch (error) {
      console.error("SaaS billing sync failed", error);
      // An owner can still manage the bound Stripe customer when this deployment
      // does not recognize their subscription's price. Checkout remains blocked.
      const unknownPrice =
        error instanceof Error && error.message === "unsupported_subscription_price";
      if (body.action !== "status" && !(body.action === "portal" && unknownPrice)) {
        return json({ error: "billing_sync_failed" }, 502);
      }
      if (error instanceof Error && error.message === "billing_state_changed") {
        const { data: latest, error: latestError } = await admin
          .from("account_subscriptions")
          .select(subscriptionColumns)
          .eq("owner_id", user.id)
          .maybeSingle();
        if (latestError) return json({ error: "billing_state_unavailable" }, 503);
        subscriptionState = latest;
      }
    }
  }

  // The owner's place carries the free trial; a missing place simply has none.
  const { data: place, error: trialError } = await admin
    .from("properties")
    .select("trial_ends_at")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (trialError && body.action === "checkout")
    return json({ error: "billing_state_unavailable" }, 503);
  const trialEndsAt = (place?.trial_ends_at as string | null | undefined) ?? null;

  if (body.action === "status") {
    return json({
      enabled: Boolean(stripeKey),
      subscription: publicSubscription(subscriptionState, stripeSubscription),
      trialEndsAt,
      bookingPaused:
        Boolean(stripeKey) &&
        bookingPausedByBilling(trialEndsAt, subscriptionState?.status ?? null),
    });
  }

  if (!stripeKey) return json({ error: "billing_not_configured" }, 503);

  if (body.action === "checkout") {
    // Older clients omit these fields: keep their Allt i ett/month default.
    const interval: BillingInterval = body.interval === "year" ? "year" : "month";
    const plan: BillingPlan = body.plan === "booking" ? "booking" : "all";
    if (subscriptionState && existingSubscriptionStatuses.has(subscriptionState.status)) {
      return json({ error: "already_subscribed", status: subscriptionState.status }, 409);
    }
    if (!user.email) return json({ error: "email_required" }, 400);

    try {
      let customerId = subscriptionState?.stripe_customer_id ?? null;
      if (!customerId) {
        const customer = await createSaasCustomer({
          secretKey: stripeKey,
          email: user.email,
          ownerId: user.id,
        });
        customerId = customer.id;
        const { error: upsertError } = await admin.from("account_subscriptions").upsert(
          {
            owner_id: user.id,
            stripe_customer_id: customerId,
          },
          { onConflict: "owner_id", ignoreDuplicates: true },
        );
        if (upsertError) return json({ error: "billing_state_write_failed" }, 500);
        const { error: bindError } = await admin
          .from("account_subscriptions")
          .update({ stripe_customer_id: customerId })
          .eq("owner_id", user.id)
          .is("stripe_customer_id", null);
        if (bindError) return json({ error: "billing_state_write_failed" }, 500);
        const { data: current, error: currentError } = await admin
          .from("account_subscriptions")
          .select("stripe_customer_id,status")
          .eq("owner_id", user.id)
          .single();
        if (currentError || !current?.stripe_customer_id)
          return json({ error: "billing_state_unavailable" }, 503);
        if (existingSubscriptionStatuses.has(current.status))
          return json({ error: "already_subscribed", status: current.status }, 409);
        customerId = current.stripe_customer_id;
      }

      const taxRateId = await ensureSwedishVatRate(stripeKey);
      const checkout = await startSaasCheckout(
        stripeKey,
        {
          customerId,
          ownerId: user.id,
          interval,
          plan,
          // Choosing a plan during the free trial keeps the remaining free days.
          trialEndUnix: checkoutTrialEnd(trialEndsAt),
          taxRateId,
          successUrl: `${publicAppUrl}/app/installningar?billing=success`,
          cancelUrl: `${publicAppUrl}/app/installningar?billing=cancelled`,
        },
        checkoutStore(admin),
      );
      return json(checkout);
    } catch (error) {
      if (error instanceof SaasCheckoutError && error.code === "already_subscribed") {
        return json({ error: "already_subscribed" }, 409);
      }
      if (error instanceof SaasCheckoutError && error.code === "checkout_changed") {
        return json({ error: "checkout_changed" }, 409);
      }
      console.error("SaaS checkout failed", error);
      return json({ error: "checkout_failed" }, 502);
    }
  }

  const customerId = subscriptionState?.stripe_customer_id;
  if (!customerId) return json({ error: "no_billing_customer" }, 404);
  try {
    const returnUrl = `${publicAppUrl}/app/installningar?billing=returned`;
    const configurationId = await ensureSaasPortalConfiguration({
      secretKey: stripeKey,
      returnUrl,
    });
    const portal = await createSaasPortal({
      secretKey: stripeKey,
      customerId,
      returnUrl,
      configurationId,
    });
    return json({ url: portal.url });
  } catch (error) {
    console.error("SaaS customer portal failed", error);
    return json({ error: "portal_failed" }, 502);
  }
});
