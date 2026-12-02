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
