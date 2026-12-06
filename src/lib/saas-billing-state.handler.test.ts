import { readFileSync } from "node:fs";
import { ScriptTarget, transpileModule } from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bookingPausedByBilling,
  checkoutTrialEnd,
} from "../../supabase/functions/_shared/billing-access";
import { SaasCheckoutError } from "../../supabase/functions/_shared/saas-checkout";
import {
  nextBillingTimestamp,
  selectCurrentSaasSubscription,
  subscriptionPlan,
  subscriptionStripeDetails,
  type SaasStripeSubscription,
} from "../../supabase/functions/_shared/saas-stripe";

const source = readFileSync(
  new URL("../../supabase/functions/saas-billing/index.ts", import.meta.url),
  "utf8",
).replace(/import[\s\S]*?from\s+["'][^"']+["'];\s*/g, "");
const compiled = transpileModule(source, {
  compilerOptions: { target: ScriptTarget.ES2022 },
}).outputText;
type Row = Record<string, unknown>;
const initial = () => ({
  owner_id: "owner",
  stripe_customer_id: "cus_owner",
  stripe_subscription_id: "sub_old",
  status: "canceled",
  updated_at: "2026-12-05T10:00:00Z",
});
const subscription = (id: string, status: string, created: number): SaasStripeSubscription => ({
  id,
  status,
  created,
  customer: "cus_owner",
  current_period_end: null,
  cancel_at_period_end: false,
  metadata: { product: "stayboost", owner_id: "owner" },
  items: {
    data: [
      {
        price: {
          id: "price",
          currency: "sek",
          unit_amount: 44900,
          recurring: { interval: "month" },
        },
      },
    ],
  },
});

function fixture(envOverrides: Record<string, string | undefined> = {}) {
  const env: Record<string, string | undefined> = {
    SAAS_CHECKOUT_PAUSED: "false",
    STRIPE_SECRET_KEY: "sk_test_synthetic",
    SAAS_STRIPE_WEBHOOK_SECRET: "whsec_synthetic",
    DENO_DEPLOYMENT_ID: "project_billing_7",
    SB_REGION: "eu-north-1",
    ...envOverrides,
  };
  const startupLog = vi.spyOn(console, "info").mockImplementation(() => {});
  const state = {
    stored: initial() as Row | null,
    subscriptions: [] as SaasStripeSubscription[],
    beforeStripeRead: null as (() => void) | null,
    writes: [] as Row[],
  };
  const client = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "owner", email: "owner@example.test" } },
        error: null,
      }),
    },
    from(table: string) {
      let operation = "select";
      let patch: Row = {};
      let ignoreDuplicates = false;
      const filters: Array<(row: Row) => boolean> = [];
      const run = () => {
        if (table === "properties") return { data: null, error: null };
        if (table !== "account_subscriptions") throw Error(`Unexpected table ${table}`);
        if (operation === "upsert") {
          if (!state.stored)
            state.stored = { status: "inactive", updated_at: "2026-12-05T12:00:00Z", ...patch };
          else if (!ignoreDuplicates) Object.assign(state.stored, patch);
        } else if (operation === "update") {
          if (!state.stored || !filters.every((filter) => filter(state.stored!)))
            return { data: null, error: null };
          state.writes.push({ ...patch });
          Object.assign(state.stored, patch);
        }
        return {
          data:
            state.stored &&
            (operation === "update" || filters.every((filter) => filter(state.stored!)))
              ? structuredClone(state.stored)
              : null,
          error: null,
        };
      };
      const query = {
        select() {
          return this;
        },
        update(value: Row) {
          operation = "update";
          patch = value;
          return this;
        },
        upsert(value: Row, options: { ignoreDuplicates?: boolean }) {
          operation = "upsert";
          patch = value;
          ignoreDuplicates = !!options.ignoreDuplicates;
          return this;
        },
        eq(key: string, value: unknown) {
          filters.push((row) => row[key] === value);
          return this;
        },
        is(key: string, value: unknown) {
          filters.push((row) => (row[key] ?? null) === value);
          return this;
        },
        order() {
          return this;
        },
        limit() {
          return this;
        },
        single: async () => run(),
        maybeSingle: async () => run(),
        then(callback: (value: unknown) => unknown) {
          return Promise.resolve(run()).then(callback);
        },
      };
      return query;
    },
  };
  const checkout = vi.fn(async () => ({ url: "https://checkout.stripe.com/owner", reused: false }));
  const bindings = {
    createClient: vi.fn(() => client),
    bookingPausedByBilling,
    checkoutTrialEnd,
    SaasCheckoutError,
    nextBillingTimestamp,
    selectCurrentSaasSubscription,
    subscriptionPlan,
    subscriptionStripeDetails,
    listOwnerSaasSubscriptions: vi.fn(async () => {
      state.beforeStripeRead?.();
      return state.subscriptions;
    }),
    createSaasCustomer: vi.fn(async () => ({ id: "cus_owner" })),
    ensureSwedishVatRate: vi.fn(async () => "txr_vat"),
    startSaasCheckout: checkout,
    ensureSaasPortalConfiguration: vi.fn(async () => "bpc_owner"),
    createSaasPortal: vi.fn(async () => ({ url: "https://billing.stripe.com/owner" })),
  };
  let handler!: (request: Request) => Promise<Response>;
  new Function("Deno", ...Object.keys(bindings), compiled)(
    {
      serve: (callback: typeof handler) => {
        handler = callback;
      },
      env: { get: (name: string) => env[name] },
    },
    ...Object.values(bindings),
  );
  return {
    state,
    checkout,
    startupLog,
    env,
    createClient: bindings.createClient,
    stripeReads: bindings.listOwnerSaasSubscriptions,
    post: (body: unknown, authorized = true) =>
      handler(
        new Request("https://example.test/saas-billing", {
          method: "POST",
          headers: {
            ...(authorized ? { Authorization: "Bearer user" } : {}),
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }),
      ),
  };
}
afterEach(() => vi.restoreAllMocks());

describe("owner billing API boundaries and synchronization", () => {
  it.each([false, true])(
    "reports the worker and pause flag (%s) using only the auth client",
    async (paused) => {
      const f = fixture({ SAAS_CHECKOUT_PAUSED: String(paused) });
      expect(f.startupLog.mock.calls).toEqual([
        [JSON.stringify({ paused, deployment_id: "project_billing_7", region: "eu-north-1" })],
      ]);
      const response = await f.post({ action: "checkout_readiness" });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        paused,
        deploymentId: "project_billing_7",
        region: "eu-north-1",
      });
      expect(f.createClient).toHaveBeenCalledTimes(1);
      expect(f.stripeReads).not.toHaveBeenCalled();
      expect(f.checkout).not.toHaveBeenCalled();
      expect(f.state.writes).toEqual([]);
    },
  );
  it.each(["checkout_readiness", "checkout"])("requires authentication for %s", async (action) => {
    const f = fixture({ SAAS_CHECKOUT_PAUSED: undefined });
    const response = await f.post({ action }, false);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(f.createClient).not.toHaveBeenCalled();
  });
  it("rechecks configuration on every request after the worker starts", async () => {
    const f = fixture();
    delete f.env.SAAS_STRIPE_WEBHOOK_SECRET;
    expect((await (await f.post({ action: "checkout_readiness" })).json()).paused).toBe(true);
    expect((await f.post({ action: "checkout" })).status).toBe(503);
    f.env.SAAS_STRIPE_WEBHOOK_SECRET = "whsec_rotated";
    expect((await (await f.post({ action: "checkout_readiness" })).json()).paused).toBe(false);
    expect(f.checkout).not.toHaveBeenCalled();
    expect(f.startupLog).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["SAAS_CHECKOUT_PAUSED", undefined],
    ["SAAS_CHECKOUT_PAUSED", "true"],
    ["SAAS_CHECKOUT_PAUSED", "FALSE"],
    ["SAAS_CHECKOUT_PAUSED", ""],
    ["STRIPE_SECRET_KEY", undefined],
    ["STRIPE_SECRET_KEY", "pk_live_synthetic"],
    ["SAAS_STRIPE_WEBHOOK_SECRET", undefined],
    ["SAAS_STRIPE_WEBHOOK_SECRET", " "],
    ["SAAS_STRIPE_WEBHOOK_SECRET", "sk_test_synthetic"],
  ] as const)("pauses before Stripe or database work with %s=%s", async (name, value) => {
    const f = fixture({ [name]: value });
    const readiness = await f.post({ action: "checkout_readiness" });
    expect((await readiness.json()).paused).toBe(true);
    const response = await f.post({ action: "checkout", plan: "booking", interval: "month" });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "checkout_paused" });
    expect(f.createClient).toHaveBeenCalledTimes(2);
    expect(f.stripeReads).not.toHaveBeenCalled();
    expect(f.checkout).not.toHaveBeenCalled();
    expect(f.state.writes).toEqual([]);
  });
  it.each(["status", "portal"])(
    "keeps %s available while new checkout is paused",
    async (action) => {
      const f = fixture({ SAAS_STRIPE_WEBHOOK_SECRET: undefined });
      expect((await f.post({ action })).status).toBe(200);
      expect(f.checkout).not.toHaveBeenCalled();
    },
  );
  it("persists and returns the modern item-level billing period", async () => {
    const f = fixture();
    const sub = subscription("sub_modern", "active", 1);
    delete sub.current_period_end;
    sub.items!.data![0].current_period_end = 2000000000;
    f.state.subscriptions = [sub];
    const response = await f.post({ action: "status" });
    const period = new Date(2000000000 * 1000).toISOString();
    expect((await response.json()).subscription.currentPeriodEnd).toBe(period);
    expect(f.state.stored?.current_period_end).toBe(period);
  });
  it.each([
    ["month", 19_900, "optional_2sek_v1", "booking", "optional_2sek_v1"],
    ["year", 199_000, "optional_2sek_v1", "booking", "optional_2sek_v1"],
    ["month", 19_900, undefined, "booking", "unavailable"],
    ["year", 199_000, "unknown", "booking", "unavailable"],
    ["month", 44_900, "optional_2sek_v1", "booking", null],
    ["year", 449_000, undefined, "booking", null],
    ["month", 49_900, "optional_2sek_v1", "all", null],
  ] as const)(
    "returns the contracted %s price %i and reconciles its SMS terms",
    async (interval, amount, marker, plan, terms) => {
      const f = fixture();
      const sub = subscription("sub_contract", "active", 2);
      sub.items!.data![0].price = {
        id: "price_original",
        unit_amount: amount,
        currency: "sek",
        recurring: { interval },
      };
      if (marker) sub.metadata!.sms_terms = marker;
      f.state.subscriptions = [sub];
      const response = await f.post({ action: "status" });
      expect((await response.json()).subscription).toMatchObject({
        plan,
        planInterval: interval,
        unitAmount: amount,
        smsTerms: terms,
      });
      expect(f.state.stored).toMatchObject({ stripe_price_id: "price_original", sms_terms: terms });
    },
  );
  it("clears prior SMS terms when the linked subscription is no longer present", async () => {
    const f = fixture();
    f.state.stored!.sms_terms = "optional_2sek_v1";
    const response = await f.post({ action: "status" });
    expect((await response.json()).subscription).toMatchObject({
      status: "inactive",
      smsTerms: null,
    });
    expect(f.state.stored?.sms_terms).toBeNull();
  });
  it.each([
    { plan: "upsell" },
    { plan: "" },
    { plan: null },
    { interval: "weekly" },
    { interval: null },
  ])("rejects explicit unsupported choices %j before Stripe or writes", async (invalid) => {
    const f = fixture();
    const response = await f.post({ action: "checkout", ...invalid });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid_plan" });
    expect(f.checkout).not.toHaveBeenCalled();
    expect(f.state.writes).toEqual([]);
  });
  it("preserves only the intentional omitted-field defaults", async () => {
    const f = fixture();
    f.state.stored = null;
    expect((await f.post({ action: "checkout" })).status).toBe(200);
    expect(f.checkout).toHaveBeenCalledWith(
      f.env.STRIPE_SECRET_KEY,
      expect.objectContaining({ ownerId: "owner", plan: "all", interval: "month" }),
      expect.anything(),
    );
  });
  it("selects an active subscription ahead of a newer cancelled one and refuses checkout", async () => {
    const f = fixture();
    f.state.subscriptions = [
      subscription("sub_cancelled", "canceled", 5),
      subscription("sub_active", "active", 1),
    ];
    expect((await f.post({ action: "checkout", plan: "booking", interval: "month" })).status).toBe(
      409,
    );
    expect(f.state.stored?.stripe_subscription_id).toBe("sub_active");
    expect(f.state.stored?.status).toBe("active");
    expect(f.checkout).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    "preserves a newer webhook update when an older %s sync result arrives",
    async (clear) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const f = fixture();
      f.state.subscriptions = clear ? [] : [subscription("sub_old", "canceled", 1)];
      f.state.beforeStripeRead = () => {
        f.state.stored = {
          ...initial(),
          stripe_subscription_id: "sub_new",
          status: "active",
          updated_at: "2026-12-05T12:00:01Z",
        };
      };
      const response = await f.post({ action: "status" });
      expect(response.status).toBe(200);
      expect((await response.json()).subscription.status).toBe("active");
      expect(f.state.stored?.stripe_subscription_id).toBe("sub_new");
      expect(f.state.writes).toEqual([]);
    },
  );
  it("preserves the last known status and portal for an owner with an unrecognized live price", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fixture();
    f.state.stored = { ...initial(), status: "active" };
    f.stripeReads.mockRejectedValue(new Error("unsupported_subscription_price"));
    expect((await (await f.post({ action: "status" })).json()).subscription.status).toBe("active");
    expect((await f.post({ action: "portal" })).status).toBe(200);
    expect((await f.post({ action: "checkout" })).status).toBe(502);
    expect(f.checkout).not.toHaveBeenCalled();
    expect(f.state.writes).toEqual([]);
  });
  it("stops checkout when a concurrent subscription write wins synchronization", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fixture();
    f.state.subscriptions = [subscription("sub_old", "canceled", 1)];
    f.state.beforeStripeRead = () => {
      f.state.stored = {
        ...initial(),
        stripe_subscription_id: "sub_paid",
        status: "active",
        updated_at: "2026-12-05T12:00:01Z",
      };
    };
    expect((await f.post({ action: "checkout", plan: "all" })).status).toBe(502);
    expect(f.checkout).not.toHaveBeenCalled();
    expect(f.state.stored?.status).toBe("active");
  });
});
