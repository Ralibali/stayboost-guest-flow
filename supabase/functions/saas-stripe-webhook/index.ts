import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  isAllowedSaasSubscriptionPrice,
  listOwnerSaasSubscriptions,
  nextBillingTimestamp,
  retrieveSaasSubscription,
  selectCurrentSaasSubscription,
  subscriptionStripeDetails,
} from "../_shared/saas-stripe.ts";
import { verifyStripeSignature } from "../_shared/stripe.ts";

type StripeEvent = {
  id: string;
  type: string;
  data?: { object?: Record<string, unknown> };
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function stringId(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "id" in value && typeof value.id === "string") {
    return value.id;
  }
  return null;
}

function unixToIso(value: unknown): string | null {
  return typeof value === "number" && Number.isFinite(value)
    ? new Date(value * 1000).toISOString()
    : null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const webhookSecret = Deno.env.get("SAAS_STRIPE_WEBHOOK_SECRET") ?? "";
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
  if (!webhookSecret || !stripeKey) return json({ error: "billing_not_configured" }, 503);

  const signature = req.headers.get("Stripe-Signature") ?? "";
  const rawBody = await req.text();
  if (!(await verifyStripeSignature(rawBody, signature, webhookSecret))) {
    return json({ error: "invalid_signature" }, 400);
  }

  let event: StripeEvent;
  try {
    event = JSON.parse(rawBody) as StripeEvent;
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!event.id || !event.type) return json({ error: "invalid_event" }, 400);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Older workers stored the raw event ID before processing it. Only a
  // completion receipt proves this event has been applied by the new handler.
  const receiptId = `applied:${event.id}`;
  const finish = async (body: { ok: true; ignored?: true }) => {
    const { error } = await admin.from("saas_billing_events").insert({
      event_id: receiptId,
      event_type: event.type,
    });
    if (error?.code === "23505") return json({ ok: true, duplicate: true });
    if (error) throw error;
    return json(body);
  };

  try {
    const { data: receipt, error: receiptError } = await admin
      .from("saas_billing_events")
      .select("event_id")
      .eq("event_id", receiptId)
      .maybeSingle();
    if (receiptError) throw receiptError;
    if (receipt) return json({ ok: true, duplicate: true });

    const object = event.data?.object ?? {};
    const metadata =
      object.metadata && typeof object.metadata === "object"
        ? (object.metadata as Record<string, string>)
        : {};

    const checkoutCompleted = event.type === "checkout.session.completed";
    if (checkoutCompleted) {
      // This endpoint must never ingest unrelated Stripe subscriptions from the same account.
      if (object.mode !== "subscription" || metadata.product !== "stayboost") {
        return await finish({ ok: true, ignored: true });
      }
      const clientReferenceId =
        typeof object.client_reference_id === "string" ? object.client_reference_id : null;
      if (!metadata.owner_id || metadata.owner_id !== clientReferenceId) {
        return json({ error: "missing_subscription_binding" }, 422);
      }
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      if (metadata.product !== "stayboost") {
        return await finish({ ok: true, ignored: true });
      }
    } else {
      return await finish({ ok: true, ignored: true });
    }

    const ownerId = metadata.owner_id;
    if (!ownerId) {
      return json({ error: "missing_owner_metadata" }, 422);
    }
    const subscriptionId = stringId(checkoutCompleted ? object.subscription : object.id);
    const customerId = stringId(object.customer);
    if (!subscriptionId || !customerId) {
      return json({ error: "missing_subscription_binding" }, 422);
    }

    // Read before consulting Stripe so a concurrent newer synchronization can
    // invalidate this write. A signed event must also match the owner's customer.
    const { data: stored, error: readError } = await admin
      .from("account_subscriptions")
      .select("owner_id, stripe_customer_id, stripe_subscription_id, updated_at")
      .eq("owner_id", ownerId)
      .maybeSingle();
    if (readError) throw readError;
    if (stored?.stripe_customer_id && stored.stripe_customer_id !== customerId) {
      return json({ error: "customer_binding_mismatch" }, 422);
    }

    const subscriptions = await listOwnerSaasSubscriptions({
      secretKey: stripeKey,
      customerId,
      ownerId,
    });
    const subscription = await retrieveSaasSubscription(stripeKey, subscriptionId);
    if (
      subscription.id !== subscriptionId ||
      subscription.metadata?.product !== "stayboost" ||
      subscription.metadata?.owner_id !== ownerId ||
      stringId(subscription.customer) !== customerId
    ) {
      return json({ error: "owner_binding_mismatch" }, 422);
    }
    if (!isAllowedSaasSubscriptionPrice(subscription)) {
      return json({ error: "invalid_subscription_price" }, 422);
    }

    // Events can arrive out of order or refer to an older, canceled plan.
    // Use current Stripe resources, retaining the current live subscription
    // before considering a different one. Checkout completion alone never
    // marks an account paid: Stripe's actual subscription status is persisted.
    const current = selectCurrentSaasSubscription(
      [subscription, ...subscriptions.filter((item) => item.id !== subscription.id)],
      stored?.stripe_subscription_id,
    );
    if (
      !current ||
      current.metadata?.product !== "stayboost" ||
      current.metadata?.owner_id !== ownerId ||
      stringId(current.customer) !== customerId ||
      !isAllowedSaasSubscriptionPrice(current)
    )
      throw new Error("current_subscription_binding_mismatch");

    const details = subscriptionStripeDetails(current);
    const patch = {
      owner_id: ownerId,
      stripe_customer_id: customerId,
      stripe_subscription_id: current.id,
      stripe_price_id: details.priceId,
      status: current.status,
      sms_terms: details.smsTerms,
      current_period_end: unixToIso(details.currentPeriodEnd),
      cancel_at_period_end: Boolean(current.cancel_at_period_end),
      updated_at: nextBillingTimestamp(stored?.updated_at),
    };
    if (stored) {
      let update = admin
        .from("account_subscriptions")
        .update(patch)
        .eq("owner_id", ownerId)
        .eq("updated_at", stored.updated_at);
      update = stored.stripe_subscription_id
        ? update.eq("stripe_subscription_id", stored.stripe_subscription_id)
        : update.is("stripe_subscription_id", null);
      const { data: written, error } = await update.select("owner_id").maybeSingle();
      if (error) throw error;
      // Retry from fresh Stripe state instead of overwriting a newer write.
      if (!written) throw new Error("billing_state_changed");
    } else {
      // Do not upsert over a row created by another request after our read.
      const { error } = await admin.from("account_subscriptions").insert(patch);
      if (error) throw error;
    }
    return await finish({ ok: true });
  } catch (error) {
    console.error("SaaS billing webhook failed", error);
    return json({ error: "processing_failed" }, 500);
  }
});
