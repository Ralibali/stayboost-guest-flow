import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { stripeConnectConfig } from "../_shared/stripe-config.ts";
import { CONNECTED_ACCOUNT_ID, retrieveRefund, verifyStripeSignature } from "../_shared/stripe.ts";
import { retrieveConnectedAccount } from "../_shared/stripe-connect.ts";
import {
  applyCheckoutEvent,
  PaymentTransitionError,
  persistStripeRefund,
  refundAmountSek,
  stripeEventLedgerPatch,
  supabasePaymentStore,
} from "../_shared/payment-lifecycle.ts";

// Events from places' own Stripe accounts (Stripe Connect), signed with
// STRIPE_CONNECT_WEBHOOK_SECRET. Payments follow the same rules as
// stripe-webhook, and the event must come from the very account the booking
// was paid on. Account events keep stripe_accounts up to date.
Deno.serve(async (req) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const config = stripeConnectConfig((name) => Deno.env.get(name));
  if (!config) return json({ error: "webhook_not_configured" }, 503);
  const rawBody = await req.text();
  if (
    !(await verifyStripeSignature(
      rawBody,
      req.headers.get("stripe-signature") ?? "",
      config.webhookSecret,
    ))
  ) {
    return json({ error: "invalid_signature" }, 400);
  }
  // deno-lint-ignore no-explicit-any
  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  if (
    !event ||
    typeof event !== "object" ||
    !Number.isSafeInteger(event.created) ||
    event.created < 0 ||
    event.created > Math.floor(Date.now() / 1000) + 300
  )
    return json({ error: "invalid_event" }, 400);
  const eventId = String(event?.id ?? "");
  if (!eventId) return json({ error: "missing_event_id" }, 400);
  const account = typeof event.account === "string" ? event.account : "";
  if (event.livemode !== config.livemode || !CONNECTED_ACCOUNT_ID.test(account))
    return json({ error: "stripe_account_mode_mismatch" }, 400);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  if (event.type === "account.updated" || event.type === "account.application.deauthorized") {
    const { data: known, error: knownError } = await admin
      .from("stripe_accounts")
      .select("property_id")
      .eq("stripe_account_id", account)
      .eq("livemode", config.livemode)
      .maybeSingle();
    if (knownError) return json({ error: "account_state_unavailable" }, 503);
    if (!known) return json({ ok: true, ignored: "unknown_account" });
    let patch: Record<string, unknown>;
    if (event.type === "account.application.deauthorized") {
      // The owner cut StayBoost off in Stripe: no new card payments here.
      patch = { charges_enabled: false, payouts_enabled: false };
    } else {
      try {
        // Events can arrive out of order; ask Stripe how the account is now.
        const state = await retrieveConnectedAccount(config.secretKey, account);
        patch = {
          charges_enabled: state.chargesEnabled,
          details_submitted: state.detailsSubmitted,
          payouts_enabled: state.payoutsEnabled,
        };
      } catch {
        return json({ error: "account_state_unavailable" }, 503);
      }
    }
    const { error: updateError } = await admin
      .from("stripe_accounts")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("stripe_account_id", account)
      .eq("livemode", config.livemode);
    if (updateError) return json({ error: "account_state_unavailable" }, 503);
    return json({ ok: true, account: "updated" });
  }

  const checkout = [
    "checkout.session.completed",
    "checkout.session.expired",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
  ].includes(event.type);
  const refundEvent = ["refund.created", "refund.updated", "refund.failed"].includes(event.type);
  if (!checkout && !refundEvent) return json({ ok: true, ignored: event.type ?? "unknown" });
  const object = event.data?.object ?? {};
  const bookingId = String(
    checkout
      ? (object.client_reference_id ?? object.metadata?.booking_id ?? "")
      : (object.metadata?.booking_id ?? ""),
  );
  if (!bookingId) return json({ ok: true, ignored: "no_booking_ref" });

  const finishEvent = async (outcome: string, error: string | null = null, retryable = false) => {
    const { error: ledgerError } = await admin
      .from("stripe_webhook_events")
      .update(stripeEventLedgerPatch(outcome, error, retryable, new Date().toISOString()))
      .eq("event_id", eventId);
    if (ledgerError) throw new Error(`event_ledger_failed: ${ledgerError.message}`);
  };
  // Insert without a booking FK until the booking is found, as stripe-webhook.
  const { error: insertError } = await admin
    .from("stripe_webhook_events")
    .insert({ event_id: eventId, event_type: event.type });
  if (insertError && insertError.code !== "23505")
    return json({ error: "event_ledger_failed" }, 503);

  try {
    if (insertError?.code === "23505") {
      const { data: previous, error } = await admin
        .from("stripe_webhook_events")
        .select("processed_at,outcome")
        .eq("event_id", eventId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (previous?.processed_at)
        return json({ ok: true, duplicate: true, outcome: previous.outcome });
    }
    // The booking must have been paid on the account this event comes from.
    const { data: paidOn, error: paidOnError } = await admin
      .from("bookings")
      .select("id, property_id, stripe_account_id")
      .eq("id", bookingId)
      .maybeSingle();
    if (paidOnError) throw new Error(paidOnError.message);
    if (!paidOn) {
      await finishEvent("booking_not_found");
      return json({ ok: true, ignored: "booking_not_found" });
    }
    if (paidOn.stripe_account_id !== account) {
      await finishEvent("account_mismatch");
      return json({ ok: true, ignored: "account_mismatch" });
    }
    const store = supabasePaymentStore(admin, paidOn.property_id);
    const booking = await store.read(bookingId);
    if (!booking) {
      await finishEvent("booking_not_found");
      return json({ ok: true, ignored: "booking_not_found" });
    }
    const { error: bindError } = await admin
      .from("stripe_webhook_events")
      .update({ booking_id: booking.id })
      .eq("event_id", eventId);
    if (bindError) throw new Error(bindError.message);

    if (checkout) {
      const result = await applyCheckoutEvent(
        store,
        bookingId,
        object,
        event.type === "checkout.session.completed" && object.payment_status === "unpaid"
          ? "awaiting_payment"
          : ["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(
              event.type,
            ),
        new Date().toISOString(),
        new Date(event.created * 1000).toISOString(),
      );
      await finishEvent(result.outcome);
      return json({
        ok: true,
        bookingId,
        paymentStatus: result.booking.payment_status,
        outcome: result.outcome,
      });
    }

    // Refund events can arrive out of order; fetch the refund as it is now.
    const refund = await retrieveRefund(config.secretKey, String(object.id ?? ""), account);
    if (refund.metadata.booking_id !== booking.id)
      throw new PaymentTransitionError("booking_metadata_mismatch", 400);
    if (refund.metadata.payment_ref !== booking.payment_ref)
      throw new PaymentTransitionError("payment_ref_mismatch", 400);
    const expectedRefund = refundAmountSek(booking);
    if (
      refund.currency !== "sek" ||
      !Number.isSafeInteger(refund.amount) ||
      expectedRefund === null ||
      refund.amount !== Math.round(expectedRefund * 100)
    ) {
      throw new PaymentTransitionError("refund_amount_mismatch", 400);
    }
    const updated = await persistStripeRefund(store, bookingId, refund, new Date().toISOString());
    await finishEvent(`refund_${refund.status ?? "unknown"}`);
    return json({
      ok: true,
      bookingId,
      paymentStatus: updated.payment_status,
      refundStatus: refund.status,
    });
  } catch (error) {
    const code = error instanceof PaymentTransitionError ? error.code : "payment_processing_failed";
    const status = error instanceof PaymentTransitionError ? error.status : 503;
    const retryable = status >= 500;
    try {
      await finishEvent(code, code, retryable);
    } catch {
      return json({ error: "event_ledger_failed" }, 503);
    }
    return json({ error: code, retryable }, status);
  }
});
