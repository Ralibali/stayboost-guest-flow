import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  startSaasCheckout,
  type SaasCheckoutAttempt,
  type SaasCheckoutStore,
} from "../../supabase/functions/_shared/saas-checkout";
import {
  ensureSaasPortalConfiguration,
  ensureSwedishVatRate,
  listOwnerSaasSubscriptions,
  saasCheckoutBody,
  selectCurrentSaasSubscription,
  subscriptionCurrentPeriodEnd,
  type SaasCheckoutChoice,
  type SaasCheckoutSession,
  type SaasStripeSubscription,
} from "../../supabase/functions/_shared/saas-stripe";

const OWNER = "00000000-0000-4000-8000-000000000001";
const choice: SaasCheckoutChoice = {
  ownerId: OWNER,
  customerId: "cus_owner",
  interval: "month",
  plan: "booking",
  trialEndUnix: null,
  taxRateId: "txr_vat",
  successUrl: "https://example.test/ok",
  cancelUrl: "https://example.test/back",
};
const subscription = (id: string, status: string, created = 1): SaasStripeSubscription => ({
  id,
  status,
  created,
  customer: choice.customerId,
  current_period_end: null,
  cancel_at_period_end: false,
  metadata: { product: "stayboost", owner_id: OWNER },
  items: {
    data: [{ price: { unit_amount: 44900, currency: "sek", recurring: { interval: "month" } } }],
  },
});

function memoryStore() {
  let row: SaasCheckoutAttempt | null = null;
  const store: SaasCheckoutStore = {
    async claim(draft, previous) {
      if (row && (!previous || previous.attemptId !== row.attempt_id)) return structuredClone(row);
      if (
        row &&
        (row.stripe_session_id
          ? row.stripe_session_id !== previous?.closedSessionId
          : Date.parse(row.expires_at) > Date.now())
      )
        throw Error("checkout_not_closed");
      row = { ...draft, stripe_session_id: null };
      return structuredClone(row);
    },
    async bind(owner, attempt, session) {
      if (
        row?.owner_id !== owner ||
        row.attempt_id !== attempt ||
        (row.stripe_session_id && row.stripe_session_id !== session)
      )
        return false;
      row.stripe_session_id = session;
      return true;
    },
    async current(owner, attempt) {
      return row?.owner_id === owner && row.attempt_id === attempt;
    },
  };
  return { store, row: () => structuredClone(row) };
}

function fakeStripe() {
  const sessions = new Map<string, SaasCheckoutSession>();
  const subscriptions = new Map<string, SaasStripeSubscription>();
  const saved = new Map<string, { body: string; response: SaasCheckoutSession }>();
  const running = new Set<string>();
  const state = {
    pageSize: 100,
    maxOpen: 0,
    created: 0,
    listFailure: false,
    expireFailure: false,
    lostCreateResponse: false,
    beforeCreate: null as (() => Promise<void>) | null,
    afterCreate: null as (() => Promise<void>) | null,
    completeOnExpire: false,
  };
  const response = (value: unknown, status = 200) => Response.json(value, { status });
  const fetcher = vi.fn(
    async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      const body = new URLSearchParams(String(init?.body ?? ""));
      if (
        method === "GET" &&
        ["/v1/subscriptions", "/v1/checkout/sessions"].includes(url.pathname)
      ) {
        if (state.listFailure) return response({ error: { message: "unavailable" } }, 503);
        const all = [
          ...(url.pathname === "/v1/subscriptions" ? subscriptions.values() : sessions.values()),
        ].filter((row) => row.customer === url.searchParams.get("customer"));
        const after = url.searchParams.get("starting_after");
        const start = after ? all.findIndex((row) => row.id === after) + 1 : 0;
        return response({
          data: all.slice(start, start + state.pageSize),
          has_more: start + state.pageSize < all.length,
        });
      }
      if (method === "GET" && url.pathname.startsWith("/v1/subscriptions/"))
        return response(
          subscriptions.get(url.pathname.split("/").at(-1)!) ?? {},
          subscriptions.has(url.pathname.split("/").at(-1)!) ? 200 : 404,
        );
      if (method === "GET")
        return response(
          sessions.get(url.pathname.split("/").at(-1)!) ?? {},
          sessions.has(url.pathname.split("/").at(-1)!) ? 200 : 404,
        );
      if (url.pathname.endsWith("/expire")) {
        const session = sessions.get(url.pathname.split("/").at(-2)!)!;
        if (state.completeOnExpire) {
          session.status = "complete";
          session.subscription = "sub_paid";
          subscriptions.set("sub_paid", subscription("sub_paid", "active"));
          return response({ error: { message: "already complete" } }, 400);
        }
        if (state.expireFailure) return response({ error: { message: "unavailable" } }, 503);
        session.status = "expired";
        session.url = null;
        return response(session);
      }
      if (url.pathname !== "/v1/checkout/sessions") throw Error(`Unexpected Stripe request ${url}`);
      const key = new Headers(init?.headers).get("Idempotency-Key")!;
      if (running.has(key)) return response({ error: { message: "idempotency_key_in_use" } }, 409);
      const cached = saved.get(key);
      if (cached)
        return cached.body === String(init?.body)
          ? response(cached.response)
          : response({ error: { message: "changed request" } }, 400);
      running.add(key);
      const before = state.beforeCreate;
      state.beforeCreate = null;
      if (before) await before();
      if (Number(body.get("expires_at")) <= Date.now() / 1000) {
        running.delete(key);
        return response({ error: { message: "past expiry" } }, 400);
      }
      const id = `cs_new${++state.created}`;
      const metadata = Object.fromEntries(
        [...body]
          .filter(([key]) => key.startsWith("metadata["))
          .map(([key, value]) => [key.slice(9, -1), value]),
      );
      const session: SaasCheckoutSession = {
        id,
        url: `https://checkout.stripe.com/${id}`,
        mode: "subscription",
        status: "open",
        client_reference_id: body.get("client_reference_id"),
        customer: body.get("customer"),
        metadata,
        expires_at: Number(body.get("expires_at")),
      };
      sessions.set(id, session);
      const original = structuredClone(session);
      saved.set(key, { body: String(init?.body), response: original });
      running.delete(key);
      state.maxOpen = Math.max(
        state.maxOpen,
        [...sessions.values()].filter(
          (row) =>
            row.status === "open" &&
            row.metadata?.product === "stayboost" &&
            row.metadata.owner_id === OWNER,
        ).length,
      );
      const after = state.afterCreate;
      state.afterCreate = null;
      if (after) await after();
      if (state.lostCreateResponse) {
        state.lostCreateResponse = false;
        throw Error("network timeout after create");
      }
      return response(original);
    },
  );
  vi.stubGlobal("fetch", fetcher);
  return { state, sessions, subscriptions, fetcher, saved };
}

const deferred = () => {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime("2026-12-05T12:00:00Z");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("one payable SaaS Checkout per owner", () => {
  it("reuses the frozen request across retries and closes a different plan or interval before replacement", async () => {
    const stripe = fakeStripe();
    const db = memoryStore();
    const first = await startSaasCheckout("secret-never-persisted", choice, db.store);
    const frozen = db.row()!;
    vi.setSystemTime("2026-12-05T13:00:00Z");
    expect(await startSaasCheckout("secret-never-persisted", choice, db.store)).toEqual({
      ...first,
      reused: true,
    });
    expect(db.row()?.request_body).toBe(frozen.request_body);
    expect(JSON.stringify(db.row())).not.toContain("secret-never-persisted");
    const second = await startSaasCheckout(
      "key",
      { ...choice, plan: "all", interval: "year" },
      db.store,
    );
    expect(second.url).not.toBe(first.url);
    expect(stripe.sessions.get("cs_new1")?.status).toBe("expired");
    expect(stripe.state.maxOpen).toBe(1);
    const body = new URLSearchParams(db.row()!.request_body);
    expect(body.get("line_items[0][price_data][unit_amount]")).toBe("499000");
    expect(body.get("line_items[0][tax_rates][0]")).toBe("txr_vat");
  });

  it.each([
    [2 * 3600, 2 * 3600],
    [15 * 60, 31 * 60],
  ])(
    "bounds the frozen checkout lifetime with %s seconds left in the trial",
    async (remaining, expectedLifetime) => {
      fakeStripe();
      const db = memoryStore();
      const now = Date.now() / 1000;
      await startSaasCheckout("key", { ...choice, trialEndUnix: now + remaining }, db.store);
      const body = new URLSearchParams(db.row()!.request_body);
      expect(body.get("expires_at")).toBe(String(now + expectedLifetime));
      expect(body.get("subscription_data[billing_cycle_anchor]")).toBe(String(now + remaining));
    },
  );

  it.each([
    ["month", "44900", "19900"],
    ["year", "449000", "199000"],
  ] as const)(
    "expires the prior %s quote before issuing the current price",
    async (interval, oldAmount, currentAmount) => {
      const stripe = fakeStripe();
      const db = memoryStore();
      const oldAttempt = crypto.randomUUID();
      const selected = { ...choice, interval };
      const expiry = Math.floor(Date.now() / 1000) + 3600;
      const oldBody = new URLSearchParams(saasCheckoutBody(selected, oldAttempt, expiry));
      oldBody.set("line_items[0][price_data][unit_amount]", oldAmount);
      oldBody.delete("metadata[sms_terms]");
      oldBody.delete("subscription_data[metadata][sms_terms]");
      await db.store.claim({
        owner_id: OWNER,
        attempt_id: oldAttempt,
        stripe_customer_id: choice.customerId,
        request_body: oldBody.toString(),
        expires_at: new Date(expiry * 1000).toISOString(),
      });
      await db.store.bind(OWNER, oldAttempt, "cs_quoted");
      stripe.sessions.set("cs_quoted", {
        id: "cs_quoted",
        customer: choice.customerId,
        mode: "subscription",
        client_reference_id: OWNER,
        status: "open",
        url: "https://checkout.stripe.com/cs_quoted",
        metadata: { product: "stayboost", owner_id: OWNER, checkout_attempt: oldAttempt },
      });
      const checkout = await startSaasCheckout("key", selected, db.store);
      expect(checkout.reused).toBe(false);
      expect(stripe.sessions.get("cs_quoted")?.status).toBe("expired");
      expect(
        new URLSearchParams(db.row()!.request_body).get("line_items[0][price_data][unit_amount]"),
      ).toBe(currentAmount);
    },
  );

  it("closes every legacy owner checkout across pages and leaves other products and owners alone", async () => {
    const stripe = fakeStripe();
    stripe.state.pageSize = 1;
    for (const [id, owner, product, mode] of [
      ["cs_old1", OWNER, "stayboost", "subscription"],
      ["cs_other", "other", "stayboost", "subscription"],
      ["cs_product", OWNER, "other", "subscription"],
      ["cs_guest", OWNER, "stayboost", "payment"],
      ["cs_old2", OWNER, "stayboost", "subscription"],
    ])
      stripe.sessions.set(id, {
        id,
        customer: choice.customerId,
        mode,
        status: "open",
        client_reference_id: owner,
        metadata: { owner_id: owner, product, plan: "all" },
      });
    await startSaasCheckout("key", choice, memoryStore().store);
    expect(stripe.sessions.get("cs_old1")?.status).toBe("expired");
    expect(stripe.sessions.get("cs_old2")?.status).toBe("expired");
    for (const id of ["cs_other", "cs_product", "cs_guest"])
      expect(stripe.sessions.get(id)?.status).toBe("open");
    expect(stripe.state.created).toBe(1);
  });

  it("recovers a timeout after Stripe created the session without a second creation", async () => {
    const stripe = fakeStripe();
    const db = memoryStore();
    stripe.state.lostCreateResponse = true;
    await expect(startSaasCheckout("key", choice, db.store)).rejects.toThrow("timeout");
    const attempt = db.row()?.attempt_id;
    const retry = await startSaasCheckout("key", choice, db.store);
    expect(retry.url).toBe("https://checkout.stripe.com/cs_new1");
    expect(db.row()?.attempt_id).toBe(attempt);
    expect(stripe.state.created).toBe(1);
  });

  it("fences an old create response when another plan wins while that response is delayed", async () => {
    const stripe = fakeStripe();
    const db = memoryStore();
    const entered = deferred();
    const release = deferred();
    stripe.state.afterCreate = async () => {
      entered.release();
      await release.promise;
    };
    const first = startSaasCheckout("key", choice, db.store).catch((error: Error) => error.message);
    await entered.promise;
    const second = await startSaasCheckout("key", { ...choice, plan: "all" }, db.store);
    release.release();
    expect(await first).toBe("checkout_changed");
    expect(second.url).toBe("https://checkout.stripe.com/cs_new2");
    expect(stripe.state.maxOpen).toBe(1);
    expect(db.row()?.stripe_session_id).toBe("cs_new2");
  });

  it("uses one intent for concurrent first choices and retries an in-progress Stripe request", async () => {
    const stripe = fakeStripe();
    const db = memoryStore();
    const entered = deferred();
    const release = deferred();
    stripe.state.beforeCreate = async () => {
      entered.release();
      await release.promise;
    };
    const first = startSaasCheckout("key", choice, db.store);
    await entered.promise;
    await expect(startSaasCheckout("key", { ...choice, plan: "all" }, db.store)).rejects.toThrow(
      "idempotency_key_in_use",
    );
    release.release();
    await first;
    await startSaasCheckout("key", { ...choice, plan: "all" }, db.store);
    expect(stripe.state.maxOpen).toBe(1);
    expect(stripe.state.created).toBe(2);
  });

  it("does not replace a session when expiration or subscription reads fail", async () => {
    const stripe = fakeStripe();
    const db = memoryStore();
    await startSaasCheckout("key", choice, db.store);
    const original = db.row();
    stripe.state.expireFailure = true;
    await expect(startSaasCheckout("key", { ...choice, plan: "all" }, db.store)).rejects.toThrow(
      "checkout_unavailable",
    );
    expect(db.row()).toEqual(original);
    expect(stripe.state.created).toBe(1);
    stripe.state.listFailure = true;
    await expect(startSaasCheckout("key", choice, db.store)).rejects.toThrow("unavailable");
    expect(stripe.state.created).toBe(1);
  });

  it("blocks a replacement when payment completes during expiration", async () => {
    const stripe = fakeStripe();
    const db = memoryStore();
    await startSaasCheckout("key", choice, db.store);
    stripe.state.completeOnExpire = true;
    await expect(startSaasCheckout("key", { ...choice, plan: "all" }, db.store)).rejects.toThrow(
      "already_subscribed",
    );
    expect(stripe.state.created).toBe(1);
  });

  it.each([false, true])(
    "reconciles a completed %s legacy checkout before allowing a new subscription",
    async (ended) => {
      const stripe = fakeStripe();
      const db = memoryStore();
      stripe.sessions.set("cs_legacy", {
        id: "cs_legacy",
        customer: choice.customerId,
        mode: "subscription",
        status: "complete",
        client_reference_id: OWNER,
        subscription: "sub_old",
        metadata: { owner_id: OWNER, product: "stayboost" },
      });
      // The list can lag completion; retrieval is authoritative for that session.
      const sub = subscription("sub_old", ended ? "canceled" : "active");
      const fetch = stripe.fetcher;
      vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
        new URL(input).pathname === "/v1/subscriptions/sub_old"
          ? Promise.resolve(Response.json(sub))
          : fetch(input, init),
      );
      if (ended) {
        await startSaasCheckout("key", choice, db.store);
        expect(stripe.state.created).toBe(1);
      } else {
        await expect(startSaasCheckout("key", choice, db.store)).rejects.toThrow(
          "already_subscribed",
        );
        expect(stripe.state.created).toBe(0);
      }
    },
  );

  it("allows a returning owner after the durable attempt's subscription truly ended", async () => {
    const stripe = fakeStripe();
    const db = memoryStore();
    await startSaasCheckout("key", choice, db.store);
    Object.assign(stripe.sessions.get("cs_new1")!, { status: "complete", subscription: "sub_old" });
    stripe.subscriptions.set("sub_old", subscription("sub_old", "canceled"));
    await startSaasCheckout("key", choice, db.store);
    expect(db.row()?.stripe_session_id).toBe("cs_new2");
  });

  it("does not let a delayed worker recreate an old attempt after its frozen expiry", async () => {
    const stripe = fakeStripe();
    const db = memoryStore();
    const entered = deferred();
    const release = deferred();
    stripe.state.beforeCreate = async () => {
      entered.release();
      await release.promise;
    };
    const old = startSaasCheckout("key", choice, db.store).catch((error: Error) => error.message);
    await entered.promise;
    vi.setSystemTime("2026-12-07T12:00:00Z");
    await startSaasCheckout("key", { ...choice, plan: "all" }, db.store);
    release.release();
    expect(await old).toBe("past expiry");
    expect(stripe.state.created).toBe(1);
  });
});

describe("shared Stripe billing configuration", () => {
  it.each(["vat", "portal"])(
    "reuses the existing %s configuration on a later page",
    async (kind) => {
      const existing =
        kind === "vat"
          ? {
              id: "txr_existing",
              active: true,
              percentage: 25,
              inclusive: false,
              country: "SE",
              metadata: { product: "stayboost", purpose: "saas_subscription" },
            }
          : {
              id: "bpc_existing",
              active: true,
              metadata: { product: "stayboost", purpose: "customer_self_service" },
            };
      const fetcher = vi.fn(async (input: string, options: RequestInit) => {
        expect(options.method).toBe("GET");
        const after = new URL(input).searchParams.get("starting_after");
        return Response.json(
          after === "other"
            ? { data: [existing], has_more: false }
            : { data: [{ id: "other" }], has_more: true },
        );
      });
      vi.stubGlobal("fetch", fetcher);
      const id =
        kind === "vat"
          ? await ensureSwedishVatRate("key")
          : await ensureSaasPortalConfiguration({ secretKey: "key", returnUrl: choice.successUrl });
      expect(id).toBe(existing.id);
      expect(fetcher).toHaveBeenCalledTimes(2);
    },
  );
});

describe("canonical subscription selection", () => {
  it("reads the priced item's billing period and retains the legacy top-level fallback", () => {
    const sub = subscription("sub", "active");
    sub.current_period_end = 1900000000;
    expect(subscriptionCurrentPeriodEnd(sub)).toBe(1900000000);
    sub.items!.data![0].current_period_end = 2000000000;
    expect(subscriptionCurrentPeriodEnd(sub)).toBe(2000000000);
    delete sub.current_period_end;
    expect(subscriptionCurrentPeriodEnd(sub)).toBe(2000000000);
    sub.items!.data![0].current_period_end = null;
    expect(subscriptionCurrentPeriodEnd(sub)).toBeNull();
  });
  it("keeps paying subscriptions ahead of newer terminal ones and past-due preferred ids", () => {
    const active = subscription("active", "active", 1);
    expect(selectCurrentSaasSubscription([subscription("ended", "canceled", 5), active])?.id).toBe(
      "active",
    );
    expect(
      selectCurrentSaasSubscription([subscription("late", "past_due", 3), active], "late")?.id,
    ).toBe("active");
    expect(
      selectCurrentSaasSubscription([subscription("other", "active", 5), active], "active")?.id,
    ).toBe("active");
  });
  it("blocks checkout for an owner-bound live price outside this deployment's catalog", async () => {
    const stripe = fakeStripe();
    const db = memoryStore();
    const otherPrice = subscription("sub_other_price", "active");
    otherPrice.items!.data![0].price!.unit_amount = 18_900;
    stripe.subscriptions.set(otherPrice.id, otherPrice);
    await expect(startSaasCheckout("key", choice, db.store)).rejects.toThrow(
      "unsupported_subscription_price",
    );
    expect(stripe.state.created).toBe(0);
    expect(db.row()).toBeNull();

    otherPrice.status = "canceled";
    await startSaasCheckout("key", choice, db.store);
    expect(stripe.state.created).toBe(1);
  });

  it("finds the live subscription on a later page and rejects incomplete Stripe results", async () => {
    const stripe = fakeStripe();
    stripe.state.pageSize = 1;
    stripe.subscriptions.set("ended", subscription("ended", "canceled", 5));
    stripe.subscriptions.set("active", subscription("active", "active", 1));
    expect(
      selectCurrentSaasSubscription(
        await listOwnerSaasSubscriptions({
          secretKey: "key",
          customerId: choice.customerId,
          ownerId: OWNER,
        }),
      )?.id,
    ).toBe("active");
    vi.stubGlobal("fetch", async () => Response.json({ has_more: false }));
    await expect(
      listOwnerSaasSubscriptions({
        secretKey: "key",
        customerId: choice.customerId,
        ownerId: OWNER,
      }),
    ).rejects.toThrow("invalid_stripe_list");
  });
});
