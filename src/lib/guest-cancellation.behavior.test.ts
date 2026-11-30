import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyGuestCancellation,
  applyManualPaymentAction,
  partialRefundAmount,
  PaymentTransitionError,
  refundAmountSek,
  supabasePaymentStore,
  type PaymentBooking,
  type PaymentStore,
} from "../../supabase/functions/_shared/payment-lifecycle";
import {
  refundStripeBooking,
  stripeRefundIdempotencyKey,
} from "../../supabase/functions/_shared/stripe-refund-flow";

const NOW = "2027-06-05T09:00:00.000Z";
const PAID: PaymentBooking = {
  id: "booking-1",
  source: "direct",
  status: "confirmed",
  payment_method: "stripe",
  payment_status: "paid",
  payment_amount: 2000,
  payment_ref: "SB-ABC123",
  payment_expires_at: null,
  stripe_session_id: "cs_test_1",
  stripe_payment_intent_id: "pi_1",
  stripe_refund_id: null,
};

function memoryStore(overrides: Partial<PaymentBooking> = {}) {
  let state: PaymentBooking = { ...PAID, ...overrides };
  let beforeWrite: (() => void) | null = null;
  const writes: Record<string, unknown>[] = [];
  const store: PaymentStore = {
    async read() {
      return { ...state };
    },
    async compareAndSet(expected, patch) {
      beforeWrite?.();
      beforeWrite = null;
      if (JSON.stringify(expected) !== JSON.stringify(state)) return null;
      writes.push(patch);
      state = { ...state, ...patch } as PaymentBooking;
      return { ...state };
    },
  };
  return {
    store,
    writes,
    get state() {
      return state;
    },
    race(patch: Partial<PaymentBooking>) {
      beforeWrite = () => {
        state = { ...state, ...patch };
      };
    },
  };
}

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => (error instanceof PaymentTransitionError ? error.code : String(error)),
  );

describe("a guest cancels a direct booking", () => {
  it("cancels and requests half the payment back in one write", async () => {
    const db = memoryStore();
    const result = await applyGuestCancellation(
      db.store,
      PAID.id,
      { expectedPaymentStatus: "paid", refundAmount: 1000 },
      NOW,
    );
    expect(result.duplicate).toBe(false);
    expect(db.writes).toEqual([
      {
        status: "cancelled",
        guest_cancelled_at: NOW,
        payment_status: "refund_pending",
        payment_refund_requested_at: NOW,
        payment_refund_amount: 1000,
      },
    ]);
    expect(refundAmountSek(db.state)).toBe(1000);
  });

  it("stores no amount for a full refund", async () => {
    const db = memoryStore();
    await applyGuestCancellation(
      db.store,
      PAID.id,
      { expectedPaymentStatus: "paid", refundAmount: 2000 },
      NOW,
    );
    expect(db.state.payment_status).toBe("refund_pending");
    expect(db.state.payment_refund_amount).toBeUndefined();
    expect(refundAmountSek(db.state)).toBe(2000);
  });

  it("keeps the payment when the terms refund nothing", async () => {
    const db = memoryStore();
    await applyGuestCancellation(
      db.store,
      PAID.id,
      { expectedPaymentStatus: "paid", refundAmount: 0 },
      NOW,
    );
    expect(db.state).toMatchObject({ status: "cancelled", payment_status: "paid" });
  });

  it("releases an unpaid hold", async () => {
    const db = memoryStore({ payment_status: "pending", payment_expires_at: NOW });
    await applyGuestCancellation(
      db.store,
      PAID.id,
      { expectedPaymentStatus: "pending", refundAmount: 0 },
      NOW,
    );
    expect(db.state).toMatchObject({
      status: "cancelled",
      payment_status: "expired",
      payment_expires_at: null,
    });
  });

  it("asks for a new quote when the payment completes during the cancellation", async () => {
    const db = memoryStore({ payment_status: "pending", payment_expires_at: NOW });
    db.race({ payment_status: "paid", payment_expires_at: null });
    expect(
      await failure(
        applyGuestCancellation(
          db.store,
          PAID.id,
          { expectedPaymentStatus: "pending", refundAmount: 0 },
          NOW,
        ),
      ),
    ).toBe("cancellation_changed");
    expect(db.state).toMatchObject({ status: "confirmed", payment_status: "paid" });
  });

  it("treats a repeat as already done and never touches other channels' bookings", async () => {
    const cancelled = memoryStore({ status: "cancelled" });
    expect(
      (
        await applyGuestCancellation(
          cancelled.store,
          PAID.id,
          { expectedPaymentStatus: "paid", refundAmount: 1000 },
          NOW,
        )
      ).duplicate,
    ).toBe(true);
    expect(cancelled.writes).toEqual([]);
    const external = memoryStore({ source: "channex" });
    expect(
      await failure(
        applyGuestCancellation(
          external.store,
          PAID.id,
          { expectedPaymentStatus: "paid", refundAmount: 0 },
          NOW,
        ),
      ),
    ).toBe("not_direct");
    const tooMuch = memoryStore();
    expect(
      await failure(
        applyGuestCancellation(
          tooMuch.store,
          PAID.id,
          { expectedPaymentStatus: "paid", refundAmount: 2001 },
          NOW,
        ),
      ),
    ).toBe("invalid_refund_amount");
  });

  it("lets the owner start a partial Swish refund", async () => {
    const db = memoryStore({ payment_method: "swish", stripe_session_id: null });
    await applyManualPaymentAction(db.store, PAID.id, "request_swish_refund", NOW, {
      refundAmount: 500,
    });
    expect(db.state).toMatchObject({
      payment_status: "refund_pending",
      payment_refund_amount: 500,
    });
    expect(() => partialRefundAmount(PAID, 0)).toThrow(PaymentTransitionError);
    expect(() => partialRefundAmount(PAID, 12.5)).toThrow(PaymentTransitionError);
    expect(partialRefundAmount(PAID, 2000)).toBeNull();
    expect(partialRefundAmount(PAID, undefined)).toBeNull();
  });
});

describe("the database store before and after the refund-amount migration", () => {
  function client(missingColumn: boolean) {
    const selects: string[] = [];
    const updates: Record<string, unknown>[] = [];
    return {
      selects,
      updates,
      from() {
        let columns = "";
        const query = {
          select: (value: string) => ((columns = value), selects.push(value), query),
          update: (patch: Record<string, unknown>) => (updates.push(patch), query),
          eq: () => query,
          is: () => query,
          maybeSingle: async () =>
            missingColumn && columns.includes("payment_refund_amount")
              ? {
                  data: null,
                  error: {
                    code: "42703",
                    message: "column bookings.payment_refund_amount does not exist",
                  },
                }
              : { data: { ...PAID }, error: null },
        };
        return query;
      },
    };
  }

  it("reads and writes without the column until it exists", async () => {
    const legacy = client(true);
    const store = supabasePaymentStore(legacy, "property");
    expect(await store.read(PAID.id)).toMatchObject({ id: PAID.id });
    expect(await store.compareAndSet(PAID, { status: "cancelled" })).toMatchObject({
      id: PAID.id,
    });
    expect(legacy.selects.filter((value) => value.includes("payment_refund_amount"))).toHaveLength(
      2,
    );
    expect(legacy.selects.filter((value) => !value.includes("payment_refund_amount"))).toHaveLength(
      2,
    );
  });

  it("never drops a partial amount by retrying without it", async () => {
    const legacy = client(true);
    const store = supabasePaymentStore(legacy, "property");
    await expect(
      store.compareAndSet(PAID, { payment_status: "refund_pending", payment_refund_amount: 1000 }),
    ).rejects.toThrow("payment_refund_amount");
    expect(legacy.updates).toHaveLength(1);
  });

  it("uses the column once it exists", async () => {
    const current = client(false);
    await supabasePaymentStore(current, "property").read(PAID.id);
    expect(current.selects).toEqual([expect.stringContaining("payment_refund_amount")]);
  });
});

describe("Stripe refunds of part of a payment", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stripe(refundPatch: Record<string, unknown> = {}) {
    const calls: { url: string; body: string; key: string | null }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        calls.push({
          url,
          body: String(init?.body ?? ""),
          key: headers.get("Idempotency-Key"),
        });
        if (url.endsWith("/v1/refunds"))
          return Response.json({ id: "re_1", status: "succeeded", ...refundPatch });
        if (url.includes("/v1/refunds/"))
          return Response.json({
            id: "re_1",
            status: "succeeded",
            amount: 100000,
            currency: "sek",
            payment_intent: "pi_1",
            metadata: { booking_id: PAID.id, payment_ref: PAID.payment_ref },
            ...refundPatch,
          });
        throw new Error(`unexpected ${url}`);
      }),
    );
    return calls;
  }

  it("refunds exactly the stored amount with a key bound to that amount", async () => {
    const calls = stripe();
    const db = memoryStore({ payment_status: "refund_pending", payment_refund_amount: 1000 });
    const outcome = await refundStripeBooking({
      store: db.store,
      booking: PAID,
      stripeKey: "sk_test_x",
      now: () => NOW,
    });
    expect(outcome).toMatchObject({
      status: 200,
      body: { ok: true, refundAmount: 1000, paymentStatus: "refunded" },
    });
    expect(calls).toHaveLength(1);
    expect(new URLSearchParams(calls[0].body).get("amount")).toBe("100000");
    expect(calls[0].key).toBe(stripeRefundIdempotencyKey(PAID.id, 100000));
    expect(db.state).toMatchObject({ payment_status: "refunded", stripe_refund_id: "re_1" });
  });

  it("keeps full refunds exactly as before", async () => {
    const calls = stripe();
    const db = memoryStore();
    await refundStripeBooking({ store: db.store, booking: PAID, stripeKey: "sk_test_x" });
    expect(new URLSearchParams(calls[0].body).has("amount")).toBe(false);
    expect(calls[0].key).toBe(`stayboost-refund-${PAID.id}`);
  });

  it("lets the owner refund part of a paid booking and fixes the amount first", async () => {
    const calls = stripe();
    const db = memoryStore();
    await refundStripeBooking({
      store: db.store,
      booking: PAID,
      stripeKey: "sk_test_x",
      amount: 750,
      now: () => NOW,
    });
    expect(db.writes[0]).toEqual({
      payment_status: "refund_pending",
      payment_refund_requested_at: NOW,
      payment_refund_amount: 750,
    });
    expect(new URLSearchParams(calls[0].body).get("amount")).toBe("75000");
  });

  it("ignores a new amount once the refund is under way", async () => {
    const calls = stripe();
    const db = memoryStore({ payment_status: "refund_pending", payment_refund_amount: 1000 });
    await refundStripeBooking({ store: db.store, booking: PAID, stripeKey: "sk", amount: 50 });
    expect(new URLSearchParams(calls[0].body).get("amount")).toBe("100000");
  });

  it("refuses to bind a refund of another amount on retry", async () => {
    stripe({ amount: 200000 });
    const db = memoryStore({
      payment_status: "refund_pending",
      payment_refund_amount: 1000,
      stripe_refund_id: "re_1",
    });
    const outcome = await refundStripeBooking({ store: db.store, booking: PAID, stripeKey: "sk" });
    expect(outcome).toEqual({ status: 409, body: { error: "refund_mismatch" } });
    expect(db.state.payment_status).toBe("refund_pending");
  });

  it("rejects an invalid owner amount before anything changes", async () => {
    const calls = stripe();
    const db = memoryStore();
    const outcome = await refundStripeBooking({
      store: db.store,
      booking: PAID,
      stripeKey: "sk",
      amount: 2500,
    });
    expect(outcome.status).toBe(400);
    expect(outcome.body.error).toBe("invalid_refund_amount");
    expect(db.writes).toEqual([]);
    expect(calls).toEqual([]);
  });
});
