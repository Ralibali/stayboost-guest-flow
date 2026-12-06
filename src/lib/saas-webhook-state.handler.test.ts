import { readFileSync } from "node:fs";
import { ScriptTarget, transpileModule } from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as stripe from "../../supabase/functions/_shared/saas-stripe";

type Row = Record<string, unknown>;
type Subscription = stripe.SaasStripeSubscription;
const OWNER = "11111111-1111-4111-8111-111111111111";
const CUSTOMER = "cus_synthetic_owner";

function subscription(id = "sub_current", status = "active", created = 100): Subscription {
  return {
    id,
    customer: CUSTOMER,
    status,
    created,
    current_period_end: 4_070_908_800,
    cancel_at_period_end: false,
    metadata: { product: "stayboost", owner_id: OWNER },
    items: {
      data: [
        {
          price: {
            id: "price_synthetic",
            unit_amount: 49_900,
            currency: "sek",
            recurring: { interval: "month" },
          },
        },
      ],
    },
  };
}

function row(value: Subscription): Row {
  return {
    owner_id: OWNER,
    stripe_customer_id: CUSTOMER,
    stripe_subscription_id: value.id,
    stripe_price_id: "price_synthetic",
    status: value.status,
    updated_at: "2026-12-01T10:00:00.000Z",
  };
}

function runtime(initial = subscription(), current: Subscription[] = [initial]) {
  const state = {
    stored: row(initial) as Row | null,
    subscriptions: current,
    beforeRetrieve: null as (() => void) | null,
  };
  const writes: Row[] = [];
  const claims = new Set<string>();
  const client = {
    from(table: string) {
      if (table === "saas_billing_events") {
        return {
          insert: async (value: Row) => {
            const id = String(value.event_id);
            if (claims.has(id)) return { error: { code: "23505" } };
            claims.add(id);
            return { error: null };
          },
          delete: () => ({
            eq: async (_key: string, value: string) => {
              claims.delete(value);
              return { error: null };
            },
          }),
        };
      }
      expect(table).toBe("account_subscriptions");
      const filters: Row = {};
      let patch: Row | null = null;
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => {
          filters[key] = value;
          return query;
        },
        is: (key: string, value: unknown) => {
          filters[key] = value;
          return query;
        },
        update: (value: Row) => {
          patch = value;
          return query;
        },
        insert: async (value: Row) => {
          if (state.stored) return { error: { code: "23505" } };
          state.stored = { ...value };
          writes.push(value);
          return { error: null };
        },
        maybeSingle: async () => {
          if (
            !state.stored ||
            !Object.entries(filters).every(([key, value]) => state.stored![key] === value)
          )
            return { data: null, error: null };
          if (patch) {
            Object.assign(state.stored, patch);
            writes.push(patch);
          }
          return { data: { ...state.stored }, error: null };
        },
      };
      return query;
    },
  };
  const list = vi.fn(async () => structuredClone(state.subscriptions));
  const retrieve = vi.fn(async (_key: string, id: string) => {
    state.beforeRetrieve?.();
    const found = state.subscriptions.find((item) => item.id === id);
    if (!found) throw new Error("Synthetic Stripe resource not found");
    return structuredClone(found);
  });
  const source = readFileSync(
    new URL("../../supabase/functions/saas-stripe-webhook/index.ts", import.meta.url),
    "utf8",
  ).replace(/import[\s\S]*?from\s+["'][^"']+["'];\s*/g, "");
  const code = transpileModule(source, {
    compilerOptions: { target: ScriptTarget.ES2022 },
  }).outputText;
  const bindings = {
    ...stripe,
    createClient: () => client,
    listOwnerSaasSubscriptions: list,
    retrieveSaasSubscription: retrieve,
    verifyStripeSignature: async () => true,
  };
  let handler!: (request: Request) => Promise<Response>;
  new Function("Deno", ...Object.keys(bindings), code)(
    {
      serve: (callback: typeof handler) => {
        handler = callback;
      },
      env: {
        get: (name: string) =>
          name === "SAAS_STRIPE_WEBHOOK_SECRET" ? "whsec_synthetic" : "sk_test_synthetic",
      },
    },
    ...Object.values(bindings),
  );
  return {
    state,
    writes,
    claims,
    list,
    retrieve,
    request: (object: Row, type = "customer.subscription.updated", id = "evt_synthetic") =>
      handler(
        new Request("https://example.test/saas-stripe-webhook", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Stripe-Signature": "synthetic" },
          body: JSON.stringify({ id, type, data: { object } }),
        }),
      ),
  };
}

afterEach(() => vi.restoreAllMocks());

describe("authoritative SaaS subscription webhook state", () => {
  it("keeps the current paid state when an older incomplete event arrives later", async () => {
    const fresh = subscription();
    const f = runtime(fresh);
    const result = await f.request(
      { ...fresh, status: "incomplete" },
      "customer.subscription.created",
    );
    expect(result.status).toBe(200);
    expect(f.retrieve).toHaveBeenCalledWith("sk_test_synthetic", fresh.id);
    expect(f.state.stored).toMatchObject({ stripe_subscription_id: fresh.id, status: "active" });
  });

  it("does not replace a newer live subscription with an old plan's late cancellation", async () => {
    const fresh = subscription("sub_new", "active", 200);
    const old = subscription("sub_old", "canceled", 100);
    const f = runtime(fresh, [fresh, old]);
    const result = await f.request({ ...old }, "customer.subscription.deleted");
    expect(result.status).toBe(200);
    expect(f.state.stored).toMatchObject({ stripe_subscription_id: fresh.id, status: "active" });
    expect(f.writes.every((write) => write.stripe_subscription_id === fresh.id)).toBe(true);
  });

  it("adopts a new live subscription after the previous subscription ended", async () => {
    const old = subscription("sub_old", "canceled", 100);
    const fresh = subscription("sub_new", "trialing", 200);
    const f = runtime(old, [fresh, old]);
    expect((await f.request({ ...fresh })).status).toBe(200);
    expect(f.state.stored).toMatchObject({ stripe_subscription_id: fresh.id, status: "trialing" });
  });

  it("does not mark a Checkout completion paid when Stripe's current subscription is incomplete", async () => {
    const incomplete = subscription("sub_current", "incomplete");
    const f = runtime(incomplete);
    const result = await f.request(
      {
        id: "cs_synthetic",
        mode: "subscription",
        payment_status: "paid",
        customer: CUSTOMER,
        subscription: incomplete.id,
        client_reference_id: OWNER,
        metadata: { product: "stayboost", owner_id: OWNER },
      },
      "checkout.session.completed",
    );
    expect(result.status).toBe(200);
    expect(f.state.stored?.status).toBe("incomplete");
  });

  it("rejects an event bound to a different customer before reading Stripe or writing state", async () => {
    const f = runtime();
    const result = await f.request({ ...subscription(), customer: "cus_other" });
    expect(result.status).toBe(422);
    expect(await result.json()).toEqual({ error: "customer_binding_mismatch" });
    expect(f.list).not.toHaveBeenCalled();
    expect(f.retrieve).not.toHaveBeenCalled();
    expect(f.writes).toEqual([]);
    expect(f.claims.size).toBe(0);
  });

  it.each(["owner", "customer", "price"])(
    "rejects a fresh Stripe resource with a different %s binding",
    async (field) => {
      const event = subscription();
      const wrong = subscription();
      if (field === "owner") wrong.metadata!.owner_id = "other-owner";
      if (field === "customer") wrong.customer = "cus_other";
      if (field === "price") wrong.items!.data![0].price!.unit_amount = 1;
      const f = runtime(event, [wrong]);
      const result = await f.request({ ...event });
      expect(result.status).toBe(422);
      expect(f.writes).toEqual([]);
      expect(f.claims.size).toBe(0);
    },
  );

  it("preserves a concurrent newer synchronization and lets Stripe retry from current state", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const old = subscription("sub_old", "active", 100);
    const fresh = subscription("sub_new", "active", 200);
    const f = runtime(old);
    f.state.beforeRetrieve = () => {
      f.state.stored = { ...row(fresh), updated_at: "2026-12-01T11:00:00.000Z" };
      f.state.subscriptions = [fresh, old];
      f.state.beforeRetrieve = null;
    };
    expect((await f.request({ ...old })).status).toBe(500);
    expect(f.state.stored).toMatchObject({ stripe_subscription_id: fresh.id, status: "active" });
    expect(f.writes).toEqual([]);
    expect(f.claims.size).toBe(0);

    expect((await f.request({ ...old })).status).toBe(200);
    expect(f.state.stored).toMatchObject({ stripe_subscription_id: fresh.id, status: "active" });
  });

  it("keeps current state and releases the event claim when Stripe is unavailable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = runtime();
    f.retrieve.mockRejectedValueOnce(new Error("Stripe unavailable"));
    expect((await f.request({ ...subscription(), status: "canceled" })).status).toBe(500);
    expect(f.state.stored?.status).toBe("active");
    expect(f.writes).toEqual([]);
    expect(f.claims.size).toBe(0);
  });

  it("deduplicates a successfully synchronized event without another Stripe read", async () => {
    const f = runtime();
    expect((await f.request({ ...subscription() })).status).toBe(200);
    const second = await f.request({ ...subscription() });
    expect(await second.json()).toEqual({ ok: true, duplicate: true });
    expect(f.retrieve).toHaveBeenCalledTimes(1);
    expect(f.writes).toHaveLength(1);
  });
});
