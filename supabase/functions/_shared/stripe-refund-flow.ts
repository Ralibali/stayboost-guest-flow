import { createRefund, retrieveRefund, stripeRequestHeaders } from "./stripe.ts";
import {
  PaymentTransitionError,
  partialRefundAmount,
  persistStripeRefund,
  refundAmountSek,
  type PaymentStore,
} from "./payment-lifecycle.ts";

// Refunds a Stripe booking, for the owner (stripe-refund) and for a guest who
// cancels under the terms (guest-page). Retry-safe: the database goes to
// refund_pending first, with the amount fixed, and Stripe gets an
// Idempotency-Key that is stable for that amount. If Stripe succeeds but the
// database write is lost, the same call can simply run again.

export interface StripeRefundBooking {
  id: string;
  payment_ref: string | null;
  payment_amount: number | null;
  stripe_session_id: string | null;
  /** The place's own Stripe account the payment was made on; null for StayBoost's. */
  stripe_account_id?: string | null;
}

export interface StripeRefundOutcome {
  status: number;
  body: Record<string, unknown>;
}

export function stripeRefundIdempotencyKey(bookingId: string, partialAmountOre: number | null) {
  // Full refunds keep the key they always had, so earlier attempts still resume.
  return partialAmountOre === null
    ? `stayboost-refund-${bookingId}`
    : `stayboost-refund-${bookingId}-${partialAmountOre}`;
}

export async function refundStripeBooking(params: {
  store: PaymentStore;
  booking: StripeRefundBooking;
  stripeKey: string;
  /** Whole SEK when refunding part of a paid booking. Ignored once refund_pending. */
  amount?: number | null;
  now?: () => string;
}): Promise<StripeRefundOutcome> {
  const { store, booking, stripeKey } = params;
  const stripeAccount = booking.stripe_account_id ?? null;
  const now = params.now ?? (() => new Date().toISOString());
  if (!booking.stripe_session_id) return { status: 400, body: { error: "missing_session" } };
  try {
    let current = await store.read(booking.id);
    if (!current) return { status: 404, body: { error: "not_found" } };
    if (current.payment_status === "paid") {
      const partial = partialRefundAmount(current, params.amount);
      const updated = await store.compareAndSet(current, {
        payment_status: "refund_pending",
        payment_refund_requested_at: now(),
        ...(partial === null ? {} : { payment_refund_amount: partial }),
      });
      current = updated ?? (await store.read(booking.id));
    }
    if (!current || !["refund_pending", "refunded"].includes(current.payment_status)) {
      return { status: 409, body: { error: "payment_state_changed", retrySafe: true } };
    }
    if (current.payment_status === "refunded")
      return {
        status: 200,
        body: { ok: true, method: "stripe", duplicate: true, refundId: current.stripe_refund_id },
      };

    let paymentIntentId = current.stripe_payment_intent_id;
    if (!paymentIntentId) {
      const sessionResp = await fetch(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(booking.stripe_session_id)}`,
        { headers: stripeRequestHeaders(stripeKey, stripeAccount) },
      );
      const session = await sessionResp.json();
      if (!sessionResp.ok || !session.payment_intent) {
        throw new Error(session?.error?.message ?? "session saknar payment_intent");
      }
      if (
        String(session.id ?? "") !== booking.stripe_session_id ||
        String(session.client_reference_id ?? session.metadata?.booking_id ?? "") !== booking.id ||
        session.metadata?.booking_id !== booking.id ||
        String(session.metadata?.payment_ref ?? "") !== String(booking.payment_ref ?? "") ||
        session.currency !== "sek" ||
        session.payment_status !== "paid" ||
        !Number.isSafeInteger(session.amount_total) ||
        session.amount_total !== Math.round(Number(booking.payment_amount) * 100)
      ) {
        throw new Error("Stripe-session matchar inte bokningen");
      }
      paymentIntentId = String(session.payment_intent);
    }

    const refundSek = refundAmountSek(current);
    if (refundSek === null) throw new Error("Bokningen saknar belopp");
    const amountOre = Math.round(refundSek * 100);
    const partial = current.payment_refund_amount != null;
    // An accepted refund can take time to succeed. Retrieve an already-bound
    // refund on retry instead of replaying a cached create response indefinitely.
    const existingRefund = current.stripe_refund_id
      ? await retrieveRefund(stripeKey, current.stripe_refund_id, stripeAccount)
      : null;
    const refund =
      existingRefund ??
      (await createRefund({
        secretKey: stripeKey,
        paymentIntentId,
        idempotencyKey: stripeRefundIdempotencyKey(booking.id, partial ? amountOre : null),
        metadata: { booking_id: booking.id, payment_ref: String(booking.payment_ref ?? "") },
        ...(partial ? { amountOre } : {}),
        stripeAccount,
      }));
    if (
      existingRefund &&
      (existingRefund.paymentIntentId !== paymentIntentId ||
        existingRefund.metadata.booking_id !== booking.id ||
        existingRefund.metadata.payment_ref !== booking.payment_ref ||
        existingRefund.currency !== "sek" ||
        existingRefund.amount !== amountOre)
    )
      return { status: 409, body: { error: "refund_mismatch" } };
    const updated = await persistStripeRefund(
      store,
      booking.id,
      { ...refund, paymentIntentId },
      now(),
    );
    if (["failed", "canceled"].includes(refund.status ?? "")) {
      return {
        status: 409,
        body: {
          error: "refund_needs_attention",
          refundId: refund.id,
          refundStatus: refund.status,
          retrySafe: true,
        },
      };
    }
    return {
      status: updated.payment_status === "refunded" ? 200 : 202,
      body: {
        ok: true,
        method: "stripe",
        refundId: refund.id,
        refundStatus: refund.status,
        refundAmount: refundSek,
        paymentStatus: updated.payment_status,
      },
    };
  } catch (e) {
    // refund_pending lämnas kvar med flit. Ett nytt försök använder samma Stripe
    // idempotency key och kan säkert återuppta en osäker nätverks/DB-situation.
    return {
      status: e instanceof PaymentTransitionError ? e.status : 502,
      body: {
        error: e instanceof PaymentTransitionError ? e.code : "refund_failed",
        retrySafe: true,
      },
    };
  }
}
