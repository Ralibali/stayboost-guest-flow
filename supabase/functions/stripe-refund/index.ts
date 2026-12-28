import { stripeConfigForProperty } from "../_shared/stripe-config.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { joinedPropertyOwnerId, supabasePaymentStore } from "../_shared/payment-lifecycle.ts";
import { refundStripeBooking } from "../_shared/stripe-refund-flow.ts";

// StayBoost: Stripe-återbetalning (verify_jwt = true — endast inloggad ägare).
// Hela beloppet, eller `amount` kronor av det när bokningen fortfarande är betald.
// Retry-safe: DB går först till refund_pending och Stripe-anropet använder stabil
// Idempotency-Key. Om Stripe lyckas men DB-svaret tappas kan samma request köras igen.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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
  if (userError || !userData?.user) return json({ error: "unauthorized" }, 401);

  let body: { bookingId?: string; amount?: number | null };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  if (!body.bookingId) return json({ error: "missing_booking" }, 400);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const { data: booking, error: readError } = await admin
    .from("bookings")
    .select(
      "id, property_id, payment_method, payment_status, payment_amount, payment_ref, stripe_session_id, stripe_payment_intent_id, stripe_refund_id, properties!inner(owner_id)",
    )
    .eq("id", body.bookingId)
    .maybeSingle();
  if (readError) return json({ error: readError.message }, 500);
  if (!booking || joinedPropertyOwnerId(booking.properties) !== userData.user.id) {
    return json({ error: "not_found" }, 404);
  }
  if (booking.payment_method !== "stripe") return json({ error: "wrong_payment_method" }, 400);
  // The place's own Stripe account the guest paid into, if any. Read on its
  // own, so a database without Stripe Connect still refunds as before.
  const { data: paidOn, error: accountError } = await admin
    .from("bookings")
    .select("stripe_account_id")
    .eq("id", booking.id)
    .maybeSingle();
  if (accountError || !paidOn) return json({ error: "stripe_account_unavailable" }, 503);
  const stripeAccount = (paidOn?.stripe_account_id as string | null | undefined) ?? null;
  const stripeConfig = stripeConfigForProperty(
    booking.property_id,
    (name) => Deno.env.get(name),
    stripeAccount,
  );
  if (!stripeConfig) return json({ error: "stripe_not_configured" }, 503);
  if (booking.payment_status === "refunded") {
    return json({
      ok: true,
      method: "stripe",
      duplicate: true,
      refundId: booking.stripe_refund_id,
    });
  }
  if (!["paid", "refund_pending"].includes(booking.payment_status)) {
    return json({ error: "not_refundable" }, 409);
  }

  if (!booking.stripe_session_id) return json({ error: "missing_session" }, 400);

  const outcome = await refundStripeBooking({
    store: supabasePaymentStore(admin, booking.property_id),
    booking: { ...booking, stripe_account_id: stripeAccount },
    stripeKey: stripeConfig.secretKey,
    amount: body.amount ?? null,
  });
  return json(outcome.body, outcome.status);
});
