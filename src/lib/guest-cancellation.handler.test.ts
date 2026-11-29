import { readFileSync } from "node:fs";
import { ScriptTarget, transpileModule } from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as guestStay from "../../supabase/functions/_shared/guest-stay";
import * as guestCheckout from "../../supabase/functions/_shared/guest-checkout";
import * as receipt from "../../supabase/functions/_shared/receipt";
import * as cancellation from "../../supabase/functions/_shared/cancellation";
import * as cancellationEmail from "../../supabase/functions/_shared/cancellation-email";
import * as emailProvider from "../../supabase/functions/_shared/email-provider";
import * as stripe from "../../supabase/functions/_shared/stripe";
import * as lifecycle from "../../supabase/functions/_shared/payment-lifecycle";
import * as refundFlow from "../../supabase/functions/_shared/stripe-refund-flow";
import { appBaseUrl } from "../../supabase/functions/_shared/app-url";
import {
  normalizeStripeSecret,
  stripeConfigForProperty,
} from "../../supabase/functions/_shared/stripe-config";
import { projectPropertyGuestInfo } from "../../supabase/functions/_shared/property-guest-info";
import { isGuestResponse } from "./public-response";

const PROPERTY = "11111111-1111-4111-8111-111111111111";
const TOKEN = "0123456789abcdef01234567";
const TERMS = {
  version: 1,
  tiers: [
    { minDays: 6, refundPercent: 100 },
    { minDays: 3, refundPercent: 50 },
  ],
  protection: null,
};
type Row = Record<string, unknown>;

const source = readFileSync(
  new URL("../../supabase/functions/guest-page/index.ts", import.meta.url),
  "utf8",
).replace(/import[\s\S]*?from\s+["'][^"']+["'];\s*/g, "");
const code = transpileModule(source, {
  compilerOptions: { target: ScriptTarget.ES2022 },
}).outputText;

function runtime(options: { booking?: Row; policy?: unknown; missingColumns?: boolean } = {}) {
  const booking: Row = {
    id: "booking-1",
    external_id: null,
    unit_id: "unit-1",
    property_id: PROPERTY,
    source: "direct",
    stay_status: "expected",
    guest_name: "Anna Andersson",
    guest_email: "anna@example.se",
    checkin_date: "2027-06-10",
    checkout_date: "2027-06-12",
    created_at: "2027-05-01T10:00:00.000Z",
    status: "confirmed",
    payment_method: "stripe",
    payment_status: "paid",
    payment_amount: 2000,
    payment_ref: "SB-ABC123",
    payment_expires_at: null,
    payment_paid_at: "2027-05-01T10:05:00.000Z",
    payment_refunded_at: null,
    payment_refund_amount: null,
    guest_cancelled_at: null,
    quote_snapshot: { language: "en", addons: [] },
    stripe_session_id: "cs_1",
    stripe_payment_intent_id: "pi_1",
    stripe_refund_id: null,
    ...options.booking,
  };
  const property: Row = {
    name: "Bergs Slussar Glamping",
    slug: "bergs-slussar",
    checkin_time: "15:00",
    checkout_time: "11:00",
    directions: null,
    guest_info_translations: {},
    wifi_name: null,
    wifi_password: null,
    house_rules: null,
    contact_phone: "070-000 00 00",
    contact_email: "host@example.se",
    chat_email: null,
    swish_number: null,
    cancellation_policy: options.policy === undefined ? TERMS : options.policy,
  };
  const writes: Row[] = [];
  const selects: string[] = [];
  const client = {
    from(table: string) {
      if (table === "stay_operations") {
        const operations = {
          select: () => operations,
          eq: () => operations,
          order: async () => ({ data: [], error: null }),
        };
        return operations;
      }
      expect(table).toBe("bookings");
      const eq: Row = {};
      const isNull: string[] = [];
      let columns = "";
      let patch: Row | null = null;
      const query = {
        select: (value: string) => ((columns = value), selects.push(value), query),
        update: (value: Row) => ((patch = value), query),
        eq: (key: string, value: unknown) => ((eq[key] = value), query),
        is: (key: string) => (isNull.push(key), query),
        maybeSingle: async () => {
          if (
            options.missingColumns &&
            (columns.includes("cancellation_policy") || columns.includes("payment_refund_amount"))
          )
            return { data: null, error: { code: "42703", message: "column does not exist" } };
          if ("guest_token" in eq) {
            if (eq.guest_token !== TOKEN) return { data: null, error: null };
            const row: Row = {
              ...booking,
              unit: { name: "Tält Ekbacken" },
              property: { ...property },
            };
            // An older database simply has no such columns.
            if (options.missingColumns) {
              delete row.payment_refund_amount;
              delete row.guest_cancelled_at;
              delete (row.property as Row).cancellation_policy;
            }
            return { data: row, error: null };
          }
          const matches =
            Object.entries(eq).every(([key, value]) => booking[key] === value) &&
            isNull.every((key) => booking[key] === null);
          if (!matches) return { data: null, error: null };
          if (patch) {
            writes.push(patch);
            Object.assign(booking, patch);
          }
          return { data: { ...booking }, error: null };
        },
      };
      return query;
    },
  };
  const calls: { url: string; body: string; key: string | null }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({
        url,
        body: String(init?.body ?? ""),
        key: new Headers(init?.headers).get("Idempotency-Key"),
      });
      if (url === "https://api.stripe.com/v1/refunds")
        return Response.json({ id: "re_1", status: "succeeded" });
      if (url === "https://api.brevo.com/v3/smtp/email") return Response.json({ messageId: "m" });
      throw new Error(`unexpected ${url}`);
    }),
  );
  const env: Record<string, string> = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service",
    STRIPE_SECRET_KEY: "sk_test_synthetic",
    STRIPE_WEBHOOK_SECRET: "whsec_synthetic",
    STRIPE_PROPERTY_ID: PROPERTY,
    BREVO_API_KEY: "xkeysib-synthetic",
    BREVO_SENDER_EMAIL: "bokning@example.se",
    GUEST_PAGE_BASE_URL: "https://stayboost.se",
  };
  const bindings = {
    createClient: () => client,
    ...guestStay,
    ...guestCheckout,
    normalizeStripeSecret,
    stripeConfigForProperty,
    projectPropertyGuestInfo,
    ...receipt,
    ...cancellation,
    ...cancellationEmail,
    ...emailProvider,
    appBaseUrl,
    ...stripe,
    ...lifecycle,
    ...refundFlow,
  };
  let handler!: (request: Request) => Promise<Response>;
  new Function("Deno", ...Object.keys(bindings), code)(
    {
      serve: (callback: typeof handler) => {
        handler = callback;
      },
      env: { get: (key: string) => env[key] },
    },
    ...Object.values(bindings),
  );
  const post = (body: Row) =>
    handler(
      new Request("https://example.test/guest-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: TOKEN, ...body }),
      }),
    );
  return { booking, writes, calls, selects, post };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Five days before arrival: the 50 % tier.
const fiveDaysBefore = () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-06-05T10:00:00.000Z"));
};

describe("guest self-cancellation on the actual guest page", () => {
  it("shows what cancelling would do now", async () => {
    fiveDaysBefore();
    const page = runtime();
    const response = await page.post({});
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(isGuestResponse(body)).toBe(true);
    expect(body.cancellation).toMatchObject({
      available: true,
      daysBefore: 5,
      refundPercent: 50,
      refundAmount: 1000,
      paidAmount: 2000,
      method: "stripe",
    });
    expect(body.property.contact_email).toBe("host@example.se");
    expect(JSON.stringify(body)).not.toContain("anna@example.se");
  });

  it("cancels, refunds half by card and confirms by mail", async () => {
    fiveDaysBefore();
    const page = runtime();
    const response = await page.post({ action: "cancel", expectedRefund: 1000 });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      duplicate: false,
      refundAmount: 1000,
      refund: "refunded",
    });
    expect(page.booking).toMatchObject({
      status: "cancelled",
      payment_status: "refunded",
      payment_refund_amount: 1000,
      stripe_refund_id: "re_1",
    });
    expect(page.booking.guest_cancelled_at).toEqual(expect.any(String));
    const refund = page.calls.find((call) => call.url.endsWith("/v1/refunds"))!;
    expect(new URLSearchParams(refund.body).get("amount")).toBe("100000");
    expect(refund.key).toBe("stayboost-refund-booking-1-100000");
    const mails = page.calls
      .filter((call) => call.url.includes("brevo"))
      .map((call) => JSON.parse(call.body));
    expect(mails.map((mail) => mail.to[0].email)).toEqual(["anna@example.se", "host@example.se"]);
    expect(mails[0].subject).toBe("Cancellation confirmed – Bergs Slussar Glamping");
    expect(mails[0].textContent).toContain("1,000 kr has been refunded to the card you paid with.");
    expect(mails[0].textContent).toContain(`https://stayboost.se/g/${TOKEN}`);
    expect(mails[0].replyTo).toEqual({ email: "host@example.se" });
    expect(mails[1].textContent.replace(/\u00a0/g, " ")).toContain(
      "1 000 kr har återbetalats automatiskt via Stripe",
    );
  });

  it("asks the guest to confirm again when the amount has changed", async () => {
    fiveDaysBefore();
    const page = runtime();
    const response = await page.post({ action: "cancel", expectedRefund: 2000 });
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error).toBe("cancellation_changed");
    expect(body.cancellation.refundAmount).toBe(1000);
    expect(page.writes).toEqual([]);
    expect(page.calls).toEqual([]);
  });

  it("leaves a Swish refund for the host to send", async () => {
    fiveDaysBefore();
    const page = runtime({ booking: { payment_method: "swish", stripe_session_id: null } });
    const response = await page.post({ action: "cancel", expectedRefund: 1000 });
    expect(await response.json()).toMatchObject({ ok: true, refund: "pending" });
    expect(page.booking).toMatchObject({
      status: "cancelled",
      payment_status: "refund_pending",
      payment_refund_amount: 1000,
    });
    expect(page.calls.some((call) => call.url.includes("stripe"))).toBe(false);
    const host = page.calls
      .filter((call) => call.url.includes("brevo"))
      .map((call) => JSON.parse(call.body))
      .find((mail) => mail.to[0].email === "host@example.se");
    expect(host.textContent.replace(/\u00a0/g, " ")).toContain("Swisha tillbaka 1 000 kr");
  });

  it("does nothing when self-service is off or the stay has begun", async () => {
    fiveDaysBefore();
    const off = runtime({ policy: null });
    const response = await off.post({ action: "cancel", expectedRefund: 1000 });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "cancellation_unavailable",
      reason: "disabled",
    });
    const begun = runtime({ booking: { checkin_date: "2027-06-04" } });
    expect((await (await begun.post({ action: "cancel", expectedRefund: 0 })).json()).reason).toBe(
      "too_late",
    );
    expect([...off.writes, ...begun.writes]).toEqual([]);
  });

  it("keeps working, without self-service, before the migration has run", async () => {
    fiveDaysBefore();
    const page = runtime({ missingColumns: true });
    const response = await page.post({});
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.cancellation).toEqual({ available: false, reason: "disabled" });
    expect(isGuestResponse(body)).toBe(true);
    expect(page.selects).toHaveLength(2);
  });
});
