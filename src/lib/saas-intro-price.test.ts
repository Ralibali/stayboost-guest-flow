import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSaasCheckout,
  endIntroPrices,
  findOpenSaasCheckout,
  isAllowedSaasSubscriptionPrice,
  planForPrice,
  STAYBOOST_PRICE_VERSION,
  type SaasStripeSubscription,
} from "../../supabase/functions/_shared/saas-stripe";

afterEach(() => vi.unstubAllGlobals());

const checkout = (intro: boolean, plan: "booking" | "all" = "booking") => ({
  secretKey: "sk_test_platform",
  customerId: "cus_1",
  ownerId: "owner-1",
  interval: "month" as const,
  plan,
  intro,
  trialEndUnix: 1_900_000_000,
  taxRateId: "txr_1",
  successUrl: "https://stayboost.se/app/installningar?billing=success",
  cancelUrl: "https://stayboost.se/app/installningar?billing=cancelled",
});

function capture() {
  const fetch = vi.fn(async () =>
    Response.json({ id: "cs_1", url: "https://checkout.stripe.com/c" }),
  );
  vi.stubGlobal("fetch", fetch);
  return () => {
    const [, init] = fetch.mock.calls.at(-1) as unknown as [string, RequestInit];
    return {
      body: Object.fromEntries(new URLSearchParams(String(init.body))),
      headers: init.headers as Record<string, string>,
    };
  };
}

describe("Bokningssystem at 199 kr/mån, 99 kr the first month", () => {
  it("charges 99 kr for a new customer's first month and says what follows", async () => {
    const last = capture();
    await createSaasCheckout(checkout(true));
    const { body, headers } = last();
    expect(body["line_items[0][price_data][unit_amount]"]).toBe("9900");
    expect(body["subscription_data[metadata][intro]"]).toBe("booking_99");
    expect(body["subscription_data[trial_end]"]).toBe("1900000000");
    expect(body["custom_text[submit][message]"]).toContain("sedan 199 kr/mån exkl. moms");
    expect(body["line_items[0][price_data][product_data][description]"]).toContain(
      "Första månaden 99 kr, sedan 199 kr/mån",
    );
    expect(body["metadata[price_version]"]).toBe(STAYBOOST_PRICE_VERSION);
    expect(headers["Idempotency-Key"]).toContain(
      `-booking-month-1900000000-trial-intro-${STAYBOOST_PRICE_VERSION}-`,
    );
  });

  it("charges the list price to everyone else", async () => {
    const last = capture();
    await createSaasCheckout(checkout(false));
    expect(last().body["line_items[0][price_data][unit_amount]"]).toBe("19900");
    expect(last().body).not.toHaveProperty("subscription_data[metadata][intro]");
    await createSaasCheckout(checkout(true, "all"));
    expect(last().body["line_items[0][price_data][unit_amount]"]).toBe("49900");
    expect(last().body).not.toHaveProperty("custom_text[submit][message]");
    expect(last().headers["Idempotency-Key"]).toContain(
      `-all-month-1900000000-trial-list-${STAYBOOST_PRICE_VERSION}-`,
    );
  });

  it("never reuses a checkout opened at an older price or for another offer", async () => {
    const session = (metadata: Record<string, string>) => ({
      id: "cs_old",
      url: "https://checkout.stripe.com/old",
      mode: "subscription",
      client_reference_id: "owner-1",
      metadata: {
        product: "stayboost",
        owner_id: "owner-1",
        plan_interval: "month",
        plan: "booking",
        ...metadata,
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          data: [session({}), session({ price_version: STAYBOOST_PRICE_VERSION })],
        }),
      ),
    );
    const params = {
      secretKey: "sk_test_platform",
      customerId: "cus_1",
      ownerId: "owner-1",
      interval: "month" as const,
      plan: "booking" as const,
      trialEndUnix: null,
    };
    // Only the second session has today's prices, and it has no 99 kr month.
    expect(await findOpenSaasCheckout({ ...params, intro: true })).toBeNull();
    expect((await findOpenSaasCheckout({ ...params, intro: false }))?.metadata).toMatchObject({
      price_version: STAYBOOST_PRICE_VERSION,
    });
  });

  it("knows the first-month price, today's prices and the earlier price", () => {
    expect(planForPrice("month", 9_900)).toBe("booking");
    expect(planForPrice("year", 9_900)).toBeNull();
    expect(planForPrice("month", 19_900)).toBe("booking");
    expect(planForPrice("year", 199_000)).toBe("booking");
    expect(planForPrice("month", 44_900)).toBe("booking");
    expect(planForPrice("year", 449_000)).toBe("booking");
    expect(planForPrice("month", 49_900)).toBe("all");
    expect(planForPrice("month", 12_300)).toBeNull();
    const subscription = (unit_amount: number): SaasStripeSubscription => ({
      id: "sub_1",
      customer: "cus_1",
      status: "active",
      current_period_end: null,
      cancel_at_period_end: false,
      items: {
        data: [{ price: { unit_amount, currency: "sek", recurring: { interval: "month" } } }],
      },
    });
    expect(isAllowedSaasSubscriptionPrice(subscription(9_900))).toBe(true);
    expect(isAllowedSaasSubscriptionPrice(subscription(12_300))).toBe(false);
  });

  it("moves a first-month subscription to 199 kr once its 99 kr month is invoiced", async () => {
    const item = (unit_amount: number, extra: Record<string, unknown> = {}) => ({
      id: "sub_x",
      status: "active",
      latest_invoice: "in_paid",
      metadata: { product: "stayboost", intro: "booking_99" },
      items: {
        data: [
          {
            id: "si_1",
            price: {
              unit_amount,
              currency: "sek",
              product: "prod_1",
              recurring: { interval: "month" },
            },
          },
        ],
      },
      ...extra,
    });
    const fetch = vi.fn(async (url: string) =>
      url.includes("/subscriptions/search")
        ? Response.json({
            data: [
              item(9_900, { id: "sub_intro" }),
              item(19_900, { id: "sub_already_moved" }),
              item(9_900, { id: "sub_other_product", metadata: { intro: "booking_99" } }),
              // A late signup's free period up to the trial's last day.
              item(9_900, { id: "sub_free_period", latest_invoice: "in_free" }),
            ],
          })
        : url.includes("/invoices/in_free")
          ? Response.json({ id: "in_free", total: 0 })
          : url.includes("/invoices/in_paid")
            ? Response.json({ id: "in_paid", total: 12_375 })
            : Response.json({ id: "sub_intro" }),
    );
    vi.stubGlobal("fetch", fetch);
    expect(await endIntroPrices("sk_test_platform")).toEqual({ switched: 1 });
    const search = new URL(String(fetch.mock.calls[0][0]));
    expect(search.searchParams.get("query")).toBe(
      "metadata['intro']:'booking_99' AND status:'active'",
    );
    const updates = (fetch.mock.calls as unknown as [string, RequestInit][]).filter(
      ([, init]) => init.method === "POST",
    );
    expect(updates).toHaveLength(1);
    const [url, init] = updates[0];
    expect(url).toBe("https://api.stripe.com/v1/subscriptions/sub_intro");
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toEqual({
      "items[0][id]": "si_1",
      "items[0][price_data][currency]": "sek",
      "items[0][price_data][product]": "prod_1",
      "items[0][price_data][unit_amount]": "19900",
      "items[0][price_data][tax_behavior]": "exclusive",
      "items[0][price_data][recurring][interval]": "month",
      proration_behavior: "none",
      "metadata[intro]": "done",
    });
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "stayboost-intro-end-sub_intro",
    );
  });
});

// A small stand-in for Stripe: subscription search in pages, invoices, and
// subscription updates that honour idempotency keys as Stripe does.
type FakeSubscription = {
  id: string;
  status: string;
  created: number;
  latest_invoice: string;
  metadata: Record<string, string>;
  items: {
    data: Array<{
      id: string;
      price: {
        unit_amount: number;
        currency: string;
        product: string;
        recurring: { interval: string };
      };
    }>;
  };
};
type Kind = "due" | "free_period" | "trialing" | "moved" | "other_product";

function fakeStripe() {
  const subscriptions: FakeSubscription[] = [];
  const invoices = new Map<string, number>();
  const changes: string[] = [];
  const requests: Array<{ id: string; key: string }> = [];
  const replies = new Map<string, unknown>();
  // Stripe's search index can lag behind updates. A frozen index keeps
  // returning what matched when it was frozen, as stored then or as now.
  let frozen: FakeSubscription[] | null = null;
  let staleObjects = false;
  // While the index catches up, a result can show up again on the next page.
  let repeatOnNextPage = false;
  const matches = (subscription: FakeSubscription) =>
    subscription.metadata.intro === "booking_99" && subscription.status === "active";
  const add = (kind: Kind, count = 1) => {
    for (let i = 0; i < count; i++) {
      const n = subscriptions.length + 1;
      const id = `sub_${kind}_${n}`;
      const invoice = `in_${n}`;
      invoices.set(invoice, kind === "due" ? 12_375 : 0);
      subscriptions.push({
        id,
        status: kind === "trialing" ? "trialing" : "active",
        created: 1_800_000_000 + n,
        latest_invoice: invoice,
        metadata: {
          ...(kind === "other_product" ? {} : { product: "stayboost" }),
          intro: "booking_99",
        },
        items: {
          data: [
            {
              id: `si_${n}`,
              price: {
                unit_amount: kind === "moved" ? 19_900 : 9_900,
                currency: "sek",
                product: "prod_booking",
                recurring: { interval: "month" },
              },
            },
          ],
        },
      });
    }
  };
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.pathname === "/v1/subscriptions/search") {
      expect(url.searchParams.get("query")).toBe(
        "metadata['intro']:'booking_99' AND status:'active'",
      );
      const limit = Number(url.searchParams.get("limit") ?? 10);
      const start = Number(url.searchParams.get("page") ?? 0);
      // Newest first, so new signups still in their free period come first.
      const hits = (
        frozen
          ? frozen.map((old) =>
              staleObjects ? old : subscriptions.find((now) => now.id === old.id)!,
            )
          : subscriptions.filter(matches)
      ).sort((a, b) => b.created - a.created);
      const end = start + limit;
      const page = hits.slice(start, end);
      if (repeatOnNextPage && start > 0) page.unshift(hits[start - 1]);
      return Response.json({
        object: "search_result",
        data: structuredClone(page),
        has_more: end < hits.length,
        next_page: end < hits.length ? String(end) : null,
      });
    }
    const invoice = url.pathname.match(/^\/v1\/invoices\/(.+)$/);
    if (invoice) return Response.json({ id: invoice[1], total: invoices.get(invoice[1]) ?? 0 });
    const update = url.pathname.match(/^\/v1\/subscriptions\/(.+)$/);
    if (update && init?.method === "POST") {
      const key = (init.headers as Record<string, string>)["Idempotency-Key"];
      requests.push({ id: update[1], key });
      if (key && replies.has(key)) return Response.json(replies.get(key));
      const subscription = subscriptions.find((candidate) => candidate.id === update[1])!;
      const body = new URLSearchParams(String(init.body));
      subscription.items.data[0].price.unit_amount = Number(
        body.get("items[0][price_data][unit_amount]"),
      );
      subscription.metadata.intro = body.get("metadata[intro]") ?? subscription.metadata.intro;
      changes.push(subscription.id);
      const reply = structuredClone(subscription);
      if (key) replies.set(key, reply);
      return Response.json(reply);
    }
    return Response.json({ error: { message: `unexpected ${url.pathname}` } }, { status: 404 });
  });
  vi.stubGlobal("fetch", fetch);
  const price = (id: string) =>
    subscriptions.find((subscription) => subscription.id === id)!.items.data[0].price.unit_amount;
  return {
    add,
    subscriptions,
    changes,
    requests,
    price,
    ids: (kind: Kind) =>
      subscriptions.filter((s) => s.id.startsWith(`sub_${kind}_`)).map((s) => s.id),
    repeatOnNextPage: () => (repeatOnNextPage = true),
    freezeIndex: (asStored = false) => {
      frozen = structuredClone(subscriptions.filter(matches));
      staleObjects = asStored;
    },
    /** The trial or free period has ended and the 99 kr month is invoiced. */
    invoiceFirstMonth: (id: string) => {
      const subscription = subscriptions.find((candidate) => candidate.id === id)!;
      subscription.status = "active";
      subscription.latest_invoice = `${subscription.latest_invoice}_99`;
      invoices.set(subscription.latest_invoice, 12_375);
    },
  };
}

describe("end-intro-prices with more than 20 subscriptions", () => {
  it("moves every invoiced 99 kr subscription in one run, also on the next result page", async () => {
    const stripe = fakeStripe();
    stripe.add("due", 25);
    expect(await endIntroPrices("sk_test_platform")).toEqual({ switched: 25 });
    expect(stripe.ids("due").map(stripe.price)).toEqual(Array(25).fill(19_900));
    expect(new Set(stripe.changes).size).toBe(25);
  });

  it("reaches due subscriptions behind a full first page of ones that must wait", async () => {
    const stripe = fakeStripe();
    stripe.add("due", 3);
    stripe.add("moved", 2);
    stripe.add("other_product", 2);
    // The newest 18: late signups still in their free period before the 99 kr month.
    stripe.add("free_period", 18);
    for (let run = 0; run < 2; run++) await endIntroPrices("sk_test_platform");
    expect(stripe.ids("due").map(stripe.price)).toEqual([19_900, 19_900, 19_900]);
    expect(stripe.ids("free_period").map(stripe.price)).toEqual(Array(18).fill(9_900));
    expect(stripe.changes.sort()).toEqual(stripe.ids("due").sort());
  });

  it("waits out a running trial and the free period, then moves once the 99 kr month is invoiced", async () => {
    const stripe = fakeStripe();
    stripe.add("due", 21);
    stripe.add("trialing", 1);
    stripe.add("free_period", 1);
    const [trialing] = stripe.ids("trialing");
    const [freePeriod] = stripe.ids("free_period");
    await endIntroPrices("sk_test_platform");
    expect([stripe.price(trialing), stripe.price(freePeriod)]).toEqual([9_900, 9_900]);
    expect(stripe.changes).not.toContain(trialing);
    expect(stripe.changes).not.toContain(freePeriod);
    stripe.invoiceFirstMonth(trialing);
    stripe.invoiceFirstMonth(freePeriod);
    await endIntroPrices("sk_test_platform");
    expect([stripe.price(trialing), stripe.price(freePeriod)]).toEqual([19_900, 19_900]);
    expect(stripe.changes.filter((id) => id === trialing || id === freePeriod)).toHaveLength(2);
  });

  it("changes no subscription twice when it runs again, even while search still lists them", async () => {
    const stripe = fakeStripe();
    stripe.add("due", 24);
    stripe.freezeIndex();
    await endIntroPrices("sk_test_platform");
    const firstRun = stripe.requests.length;
    expect(await endIntroPrices("sk_test_platform")).toEqual({ switched: 0 });
    expect(stripe.requests).toHaveLength(firstRun);
    expect(new Set(stripe.changes).size).toBe(stripe.changes.length);
  });

  it("changes and counts a subscription once when search lists it on two pages", async () => {
    const stripe = fakeStripe();
    stripe.add("due", 21);
    stripe.repeatOnNextPage();
    expect(await endIntroPrices("sk_test_platform")).toEqual({ switched: 21 });
    expect(stripe.requests).toHaveLength(21);
  });

  it("repeats a change only with the same idempotency key, so Stripe changes nothing twice", async () => {
    // Should search return the subscriptions as they were before the first run.
    const stripe = fakeStripe();
    stripe.add("due", 24);
    stripe.freezeIndex(true);
    await endIntroPrices("sk_test_platform");
    const first = new Map(stripe.requests.map(({ id, key }) => [id, key]));
    const firstRun = stripe.requests.length;
    await endIntroPrices("sk_test_platform");
    for (const { id, key } of stripe.requests.slice(firstRun)) expect(key).toBe(first.get(id));
    expect(new Set(stripe.changes).size).toBe(stripe.changes.length);
  });
});
