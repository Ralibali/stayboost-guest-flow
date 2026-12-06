import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { saasCheckoutBody } from "../../supabase/functions/_shared/saas-stripe";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const migration = read("supabase/migrations/20260831130000_saas_billing_foundation.sql");
const endpoint = read("supabase/functions/saas-billing/index.ts");
const webhook = read("supabase/functions/saas-stripe-webhook/index.ts");
const stripe = read("supabase/functions/_shared/saas-stripe.ts");
const checkout = read("supabase/functions/_shared/saas-checkout.ts");
const config = read("supabase/config.toml");
const env = read(".env.example");

describe("StayBoost SaaS billing activation", () => {
  it("keeps operator subscription state separate and server-owned", () => {
    expect(migration).toContain("create table if not exists public.account_subscriptions");
    expect(migration).toContain("references auth.users(id) on delete cascade");
    expect(migration).toContain("enable row level security");
    expect(migration).toContain('create policy "Owners read own subscription"');
    expect(migration).toContain("revoke insert, update, delete");
    expect(migration).toContain("public.saas_billing_events");
  });

  it("activates the published monthly and annual prices with Swedish VAT on top", () => {
    expect(endpoint).not.toContain("SAAS_BILLING_ENABLED");
    expect(endpoint).not.toContain("STAYBOOST_STRIPE_PRICE_MONTHLY");
    expect(stripe).toContain('body.set("mode", "subscription")');
    expect(stripe).toContain(
      'body.set("line_items[0][price_data][recurring][interval]", params.interval)',
    );
    expect(stripe).toContain('body.set("line_items[0][price_data][tax_behavior]", "exclusive")');
    expect(stripe).toContain('body.set("percentage", "25")');
    expect(stripe).toContain('body.set("tax_type", "vat")');
    expect(stripe).toContain('body.set("line_items[0][tax_rates][0]", params.taxRateId)');
  });

  it("uses authenticated owner actions and synchronizes status from Stripe on demand", () => {
    expect(config).toContain("[functions.saas-billing]\nverify_jwt = true");
    expect(endpoint).toContain("userClient.auth.getUser()");
    expect(endpoint).toContain("listOwnerSaasSubscriptions");
    expect(endpoint).toContain("persistSubscription");
    expect(endpoint).toContain("enabled: Boolean(stripeKey)");
    expect(env).toContain("Status synkas från Stripe när billingvyn används");
  });

  it("reuses customers and open checkout sessions instead of creating duplicates", () => {
    expect(stripe).toContain("stayboost-customer-${params.ownerId}");
    expect(stripe).toContain("listOwnerSaasCheckouts");
    expect(checkout).toContain("expireSaasCheckout");
    expect(endpoint).toContain("startSaasCheckout");
    expect(endpoint).toContain('error: "already_subscribed"');
  });

  it("provisions a self-service portal with card, invoices and period-end cancellation", () => {
    expect(stripe).toContain('body.set("features[invoice_history][enabled]", "true")');
    expect(stripe).toContain('body.set("features[payment_method_update][enabled]", "true")');
    expect(stripe).toContain('body.set("features[subscription_cancel][enabled]", "true")');
    expect(stripe).toContain('body.set("features[subscription_cancel][mode]", "at_period_end")');
    expect(endpoint).toContain("ensureSaasPortalConfiguration");
    expect(endpoint).toContain("createSaasPortal");
  });

  it("keeps the separately signed webhook as an idempotent realtime accelerator", () => {
    expect(config).toContain("[functions.saas-stripe-webhook]\nverify_jwt = false");
    expect(webhook).toContain('Deno.env.get("SAAS_STRIPE_WEBHOOK_SECRET")');
    expect(webhook).toContain("verifyStripeSignature");
    expect(webhook).toContain('from("saas_billing_events").insert');
    expect(webhook).toContain('object.mode !== "subscription" || metadata.product !== "stayboost"');
    expect(webhook).toContain("isAllowedSaasSubscriptionPrice");
    expect(webhook).toContain('error: "invalid_subscription_price"');
  });

  it.each([
    ["booking", "month", "19900"],
    ["booking", "year", "199000"],
    ["all", "month", "49900"],
    ["all", "year", "499000"],
  ] as const)("quotes %s per %s at the agreed amount and terms", (plan, interval, amount) => {
    const body = new URLSearchParams(
      saasCheckoutBody(
        {
          customerId: "cus_owner",
          ownerId: "owner",
          plan,
          interval,
          taxRateId: "txr_se",
          successUrl: "https://example.test/ok",
          cancelUrl: "https://example.test/cancel",
        },
        "attempt",
        2_000_000_000,
      ),
    );
    expect(body.get("line_items[0][price_data][unit_amount]")).toBe(amount);
    expect(body.get("line_items[0][price_data][currency]")).toBe("sek");
    expect(body.get("line_items[0][price_data][tax_behavior]")).toBe("exclusive");
    expect(body.get("line_items[0][tax_rates][0]")).toBe("txr_se");
    expect(body.get("line_items[0][price_data][recurring][interval]")).toBe(interval);
    expect(body.get("subscription_data[metadata][sms_terms]")).toBe(
      plan === "booking" ? "optional_2sek_v1" : null,
    );
    expect(body.get("metadata[sms_terms]")).toBe(plan === "booking" ? "optional_2sek_v1" : null);
    for (const key of [
      "line_items[0][price_data][product_data][description]",
      "subscription_data[description]",
    ]) {
      expect(body.get(key)).toContain(
        plan === "booking" ? "varje levererat SMS 2 kr exkl. moms" : "SMS ingår",
      );
    }
    expect([...body.keys()].some((key) => key.startsWith("line_items[1]"))).toBe(false);
  });
});
