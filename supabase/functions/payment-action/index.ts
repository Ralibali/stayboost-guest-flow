import { stripeConfigForProperty } from "../_shared/stripe-config.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { expireCheckoutSession } from "../_shared/stripe.ts";
import {
  applyManualPaymentAction,
  PaymentTransitionError,
  joinedPropertyOwnerId,
  supabasePaymentStore,
} from "../_shared/payment-lifecycle.ts";

// Serverägd manuell betalningslivscykel. Klienten får inte skriva payment_status direkt.

type Action =
  "cancel_booking" | "mark_swish_paid" | "request_swish_refund" | "confirm_swish_refunded";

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

  // `amount` (whole SEK) refunds part of a Swish payment; omitted = the full payment.
  let body: { bookingId?: string; action?: Action; amount?: number | null };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  if (!body.bookingId || !body.action) return json({ error: "missing_fields" }, 400);
  if (
    ![
      "cancel_booking",
      "mark_swish_paid",
      "request_swish_refund",
      "confirm_swish_refunded",
    ].includes(body.action)
  ) {
    return json({ error: "invalid_action" }, 400);
  }

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: booking, error: readError } = await admin
    .from("bookings")
    .select(
      "id, property_id, status, payment_method, payment_status, payment_expires_at, stripe_session_id, properties!inner(owner_id)",
    )
    .eq("id", body.bookingId)
    .maybeSingle();
  if (readError) return json({ error: readError.message }, 500);
  if (!booking || joinedPropertyOwnerId(booking.properties) !== userData.user.id) {
    return json({ error: "not_found" }, 404);
  }

  // The place's own Stripe account the checkout was made on, if any. Read on
  // its own; a failed account lookup must not be interpreted as the platform.
  let stripeAccount: string | null = null;
  if (booking.payment_method === "stripe") {
    const { data: paidOn, error: accountError } = await admin
      .from("bookings")
      .select("stripe_account_id")
      .eq("id", booking.id)
      .maybeSingle();
    if (accountError || !paidOn) return json({ error: "stripe_account_unavailable" }, 503);
    stripeAccount = (paidOn?.stripe_account_id as string | null | undefined) ?? null;
  }
  const stripeConfig = stripeConfigForProperty(
    booking.property_id,
    (name) => Deno.env.get(name),
    stripeAccount,
  );
  if (booking.payment_method === "stripe" && !stripeConfig)
    return json({ error: "stripe_not_configured" }, 503);

  try {
    let expiredSessionId: string | null = null;
    // Close an unpaid Checkout promptly. If Stripe completed concurrently, the
    // compare-and-set transition re-reads and preserves the verified paid state.
    if (
      body.action === "cancel_booking" &&
      booking.status !== "cancelled" &&
      booking.payment_method === "stripe" &&
      booking.payment_status === "pending" &&
      booking.stripe_session_id
    ) {
      const stripeKey = stripeConfig?.secretKey ?? "";
      if (stripeKey) {
        try {
          await expireCheckoutSession(stripeKey, booking.stripe_session_id, stripeAccount);
          expiredSessionId = booking.stripe_session_id;
        } catch {
          /* A verified late payment is retained as refund_pending. */
        }
      }
    }
    const result = await applyManualPaymentAction(
      supabasePaymentStore(admin, booking.property_id),
      booking.id,
      body.action,
      new Date().toISOString(),
      body.action === "request_swish_refund" ? { refundAmount: body.amount ?? null } : {},
    );
    // Binding can win after the ownership read above. The atomic transition
    // returns the session it actually cancelled; close that session as well.
    // A retry also gets another chance to close an already-cancelled Checkout.
    if (
      body.action === "cancel_booking" &&
      result.booking.status === "cancelled" &&
      result.booking.payment_method === "stripe" &&
      ["pending", "expired"].includes(result.booking.payment_status) &&
      result.booking.stripe_session_id &&
      result.booking.stripe_session_id !== expiredSessionId
    ) {
      const stripeKey = stripeConfig?.secretKey ?? "";
      if (stripeKey) {
        try {
          await expireCheckoutSession(stripeKey, result.booking.stripe_session_id, stripeAccount);
        } catch {
          /* A verified late payment is retained as refund_pending. */
        }
      }
    }
    return json({
      ok: true,
      duplicate: result.duplicate,
      status:
        body.action === "cancel_booking" ? result.booking.status : result.booking.payment_status,
      paymentStatus: result.booking.payment_status,
    });
  } catch (error) {
    if (error instanceof PaymentTransitionError) return json({ error: error.code }, error.status);
    return json({ error: "payment_update_failed" }, 503);
  }
});
