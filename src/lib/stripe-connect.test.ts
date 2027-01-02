import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { ScriptTarget, transpileModule } from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyCheckoutEvent,
  PaymentTransitionError,
  persistStripeRefund,
  refundAmountSek,
  stripeEventLedgerPatch,
  supabasePaymentStore,
  type PaymentStore,
  type PaymentBooking,
} from "../../supabase/functions/_shared/payment-lifecycle";
import {
  CONNECTED_ACCOUNT_ID,
  createCheckoutSession,
  retrieveRefund,
  stripeRequestHeaders,
  verifyStripeSignature,
} from "../../supabase/functions/_shared/stripe";
import {
  stripeConfigForProperty,
  stripeConnectConfig,
} from "../../supabase/functions/_shared/stripe-config";
import {
  connectedAccountBody,
  createConnectedAccount,
  createOnboardingLink,
  retrieveConnectedAccount,
} from "../../supabase/functions/_shared/stripe-connect";
import { refundStripeBooking } from "../../supabase/functions/_shared/stripe-refund-flow";
import { resumeCheckout } from "../../supabase/functions/_shared/guest-checkout";
import { readStripeConnectStatus } from "../components/app/StripeConnectCard";

type Row = Record<string, unknown>;
const PLACE = "11111111-1111-4111-8111-111111111111";
const OTHER_PLACE = "22222222-2222-4222-8222-222222222222";
const ACCOUNT = "acct_Place123";
const CONNECT_SECRET = "whsec_connect";
const env =
  (patch: Record<string, string | undefined> = {}) =>
  (name: string) =>
    (
      ({
        STRIPE_SECRET_KEY: "sk_test_platform",
        STRIPE_WEBHOOK_SECRET: "whsec_legacy",
        STRIPE_PROPERTY_ID: OTHER_PLACE,
        STRIPE_CONNECT_WEBHOOK_SECRET: CONNECT_SECRET,
        SUPABASE_URL: "https://db.example.test",
        SUPABASE_SERVICE_ROLE_KEY: "service",
        ...patch,
      }) as Record<string, string | undefined>
    )[name];

afterEach(() => vi.unstubAllGlobals());

describe("where a place's card payments go", () => {
  it("acts on the place's own account with StayBoost's key once Connect is set up", () => {
    expect(stripeConnectConfig(env())).toEqual({
      secretKey: "sk_test_platform",
      webhookSecret: CONNECT_SECRET,
      livemode: false,
    });
    expect(stripeConfigForProperty(PLACE, env(), ACCOUNT)).toEqual({
      propertyId: PLACE,
      secretKey: "sk_test_platform",
      webhookSecret: CONNECT_SECRET,
      livemode: false,
      paymentMethodConfiguration: undefined,
      stripeAccount: ACCOUNT,
    });
  });

  it("refuses a connected account without the Connect webhook or with a malformed id", () => {
    const withoutWebhook = env({ STRIPE_CONNECT_WEBHOOK_SECRET: undefined });
    expect(stripeConnectConfig(withoutWebhook)).toBeNull();
    expect(stripeConfigForProperty(PLACE, withoutWebhook, ACCOUNT)).toBeNull();
    expect(stripeConfigForProperty(PLACE, env(), "acct_x/../../v1/charges")).toBeNull();
    expect(stripeConfigForProperty(PLACE, env({ STRIPE_SECRET_KEY: "pk_test_x" }), ACCOUNT)).toBe(
      null,
    );
  });

  it("keeps StayBoost's own account for the one place set up with it", () => {
    expect(stripeConfigForProperty(OTHER_PLACE, env())?.stripeAccount).toBeNull();
    expect(stripeConfigForProperty(PLACE, env())).toBeNull();
  });

  it("sends the account in the Stripe-Account header and nothing else", async () => {
    expect(stripeRequestHeaders("sk_test_platform", ACCOUNT)).toMatchObject({
      Authorization: "Bearer sk_test_platform",
      "Stripe-Account": ACCOUNT,
    });
    expect(stripeRequestHeaders("sk_test_platform")).not.toHaveProperty("Stripe-Account");
    expect(() => stripeRequestHeaders("sk_test_platform", "acct_1\nX-Other: 1")).toThrow(
      "invalid_stripe_account",
    );
    const fetch = vi.fn(async () =>
      Response.json({ id: "cs_1", url: "https://checkout.stripe.com/c" }),
    );
    vi.stubGlobal("fetch", fetch);
    await createCheckoutSession({
      secretKey: "sk_test_platform",
      stripeAccount: ACCOUNT,
      amountSek: 1495,
      description: "Tält",
      paymentRef: "SB-ABC123",
      bookingId: "booking-1",
      successUrl: "https://stayboost.se/g/t",
      cancelUrl: "https://stayboost.se/g/t",
    });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toMatchObject({ "Stripe-Account": ACCOUNT });
    expect(String(init.body)).not.toContain("application_fee");
  });

  it("creates the account with its own Stripe Dashboard, fees and losses", () => {
    const body = connectedAccountBody({
      propertyId: PLACE,
      ownerId: "owner-1",
      email: "owner@example.test",
      businessName: "Bergs Slussar Glamping",
    });
    expect(Object.fromEntries(body)).toEqual({
      "controller[stripe_dashboard][type]": "full",
      "controller[fees][payer]": "account",
      "controller[losses][payments]": "stripe",
      "controller[requirement_collection]": "stripe",
      email: "owner@example.test",
      "business_profile[name]": "Bergs Slussar Glamping",
      "metadata[product]": "stayboost",
      "metadata[property_id]": PLACE,
      "metadata[owner_id]": "owner-1",
    });
  });

  it("only sends the owner to Stripe's own onboarding page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ url: "https://connect.stripe.com/setup/s/acct_1/abc" })),
    );
    const params = {
      secretKey: "sk_test_platform",
      accountId: ACCOUNT,
      refreshUrl: "https://stayboost.se/app/installningar?stripe=refresh",
      returnUrl: "https://stayboost.se/app/installningar?stripe=return",
    };
    await expect(createOnboardingLink(params)).resolves.toBe(
      "https://connect.stripe.com/setup/s/acct_1/abc",
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ url: "https://stripe.com.example.test/phish" })),
    );
    await expect(createOnboardingLink(params)).rejects.toThrow("Stripe-svar saknade länk");
    await expect(createOnboardingLink({ ...params, accountId: "acct_1/x" })).rejects.toThrow(
      "invalid_stripe_account",
    );
  });

  it("reads the status the settings card shows", () => {
    expect(
      readStripeConnectStatus({
        available: true,
        legacy: false,
        account: { chargesEnabled: true, detailsSubmitted: true, payoutsEnabled: false },
      }),
    ).toEqual({
      available: true,
      legacy: false,
      account: { chargesEnabled: true, detailsSubmitted: true, payoutsEnabled: false },
    });
    expect(readStripeConnectStatus({ available: true, account: null })?.account).toBeNull();
    expect(readStripeConnectStatus({ error: "unauthorized" })).toBeNull();
  });
});

describe("follow-up calls use the account the guest paid on", () => {
  const paid: PaymentBooking = {
    id: "booking-1",
    source: "direct",
    status: "confirmed",
    payment_method: "stripe",
    payment_status: "paid",
    payment_amount: 1495,
    payment_ref: "SB-ABC123",
    payment_expires_at: null,
    stripe_session_id: "cs_test_1",
    stripe_payment_intent_id: null,
    stripe_refund_id: null,
  };

  it("refunds on the place's own account", async () => {
    let state: PaymentBooking = { ...paid };
    const store: PaymentStore = {
      read: async () => ({ ...state }),
      compareAndSet: async (_expected, patch) => {
        state = { ...state, ...patch } as PaymentBooking;
        return { ...state };
      },
    };
    const fetch = vi.fn(async (url: string) =>
      url.includes("/checkout/sessions/")
        ? Response.json({
            id: "cs_test_1",
            client_reference_id: "booking-1",
            metadata: { booking_id: "booking-1", payment_ref: "SB-ABC123" },
            currency: "sek",
            payment_status: "paid",
            amount_total: 149500,
            payment_intent: "pi_1",
          })
        : Response.json({ id: "re_1", status: "succeeded" }),
    );
    vi.stubGlobal("fetch", fetch);
    const outcome = await refundStripeBooking({
      store,
      booking: { ...paid, stripe_account_id: ACCOUNT },
      stripeKey: "sk_test_platform",
    });
    expect(outcome.status).toBe(200);
    expect(state.payment_status).toBe("refunded");
    for (const [, init] of fetch.mock.calls as unknown as [string, RequestInit][])
      expect(init.headers).toMatchObject({
        Authorization: "Bearer sk_test_platform",
        "Stripe-Account": ACCOUNT,
      });
  });

  it("resumes an open checkout on the place's own account", async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        id: "cs_test_1",
        client_reference_id: "booking-1",
        metadata: { booking_id: "booking-1", payment_ref: "SB-ABC123" },
        currency: "sek",
        amount_total: 149500,
        status: "open",
        payment_status: "unpaid",
        expires_at: Math.floor(Date.now() / 1000) + 1800,
        url: "https://checkout.stripe.com/c/pay/abc",
      }),
    );
    const booking = {
      ...paid,
      payment_status: "pending",
      payment_expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
      stripe_account_id: ACCOUNT,
    };
    await expect(resumeCheckout(booking, "sk_test_platform", fetch)).resolves.toBe(
      "https://checkout.stripe.com/c/pay/abc",
    );
    expect((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toMatchObject({
      "Stripe-Account": ACCOUNT,
    });
    await expect(
      resumeCheckout({ ...booking, stripe_account_id: "acct_1/x" }, "sk_test_platform", fetch),
    ).resolves.toBeNull();
  });
});

function memoryDb(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = Object.fromEntries(
    Object.entries(seed).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))]),
  );
  const client = {
    from(table: string) {
      const rows = (tables[table] ??= []);
      const filters: [string, unknown][] = [];
      let operation: "select" | "update" | "insert" = "select";
      let values: Row = {};
      const execute = () => {
        if (operation === "insert") {
          if (
            rows.some((row) =>
              table === "stripe_accounts"
                ? row.property_id === values.property_id ||
                  row.stripe_account_id === values.stripe_account_id
                : row.event_id === values.event_id,
            )
          )
            return { data: null, error: { code: "23505", message: "duplicate" } };
          rows.push({ ...values, processed_at: null });
          return { data: null, error: null };
        }
        const matches = rows.filter((row) =>
          filters.every(([key, value]) => (row[key] ?? null) === value),
        );
        if (operation === "update") matches.forEach((row) => Object.assign(row, values));
        return { data: matches[0] ? { ...matches[0] } : null, error: null };
      };
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => (filters.push([key, value]), query),
        is: (key: string, value: unknown) => (filters.push([key, value]), query),
        update: (patch: Row) => ((operation = "update"), (values = patch), query),
        insert: (row: Row) => ((operation = "insert"), (values = row), query),
        upsert: async (row: Row, { onConflict }: { onConflict: string }) => {
          const existing = rows.find((item) => item[onConflict] === row[onConflict]);
          if (existing) Object.assign(existing, row);
          else rows.push({ ...row });
          return { error: null };
        },
        maybeSingle: async () => execute(),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(execute()).then(resolve),
      };
      return query;
    },
  };
  return { client, tables };
}

function ownerConnect(envPatch = {}, accounts: Row[] = []) {
  const db = memoryDb({
    stripe_accounts: accounts,
    properties: [
      { id: PLACE, owner_id: "owner", name: "Testlunden" },
      { id: OTHER_PLACE, owner_id: "someone-else" },
    ],
  });
  const source = readFileSync(
    new URL("../../supabase/functions/stripe-connect/index.ts", import.meta.url),
    "utf8",
  ).replace(/import[\s\S]*?from\s+["'][^"']+["'];\s*/g, "");
  const code = transpileModule(source, {
    compilerOptions: { target: ScriptTarget.ES2022 },
  }).outputText;
  const bindings = {
    createClient: () => ({
      ...db.client,
      auth: { getUser: async () => ({ data: { user: { id: "owner" } }, error: null }) },
    }),
    stripeConfigForProperty,
    stripeConnectConfig,
    createConnectedAccount,
    createOnboardingLink,
    retrieveConnectedAccount,
  };
  let handler!: (request: Request) => Promise<Response>;
  new Function("Deno", ...Object.keys(bindings), code)(
    { serve: (fn: typeof handler) => (handler = fn), env: { get: env(envPatch) } },
    ...Object.values(bindings),
  );
  const call = (action: string, propertyId = PLACE) =>
    handler(
      new Request("https://example.test/stripe-connect", {
        method: "POST",
        headers: { Authorization: "Bearer owner" },
        body: JSON.stringify({ action, propertyId }),
      }),
    );
  return { call, tables: db.tables };
}

describe("owner onboarding through the deployed Stripe Connect handler code", () => {
  it("blocks another owner's place and stops before Stripe if Connect is unavailable", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { call } = ownerConnect({ STRIPE_CONNECT_WEBHOOK_SECRET: undefined });
    expect((await call("onboard", OTHER_PLACE)).status).toBe(404);
    expect(await (await call("status")).json()).toEqual({
      available: false,
      legacy: false,
      account: null,
    });
    expect((await call("onboard")).status).toBe(503);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not report legacy availability for a mapped property when Connect configuration is missing", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { call } = ownerConnect(
      { STRIPE_CONNECT_WEBHOOK_SECRET: undefined, STRIPE_PROPERTY_ID: PLACE },
      [{ property_id: PLACE, stripe_account_id: ACCOUNT, livemode: false, charges_enabled: true }],
    );
    expect(await (await call("status")).json()).toEqual({
      available: false,
      legacy: false,
      account: null,
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects an account response belonging to a different Stripe business", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ id: "acct_Other", charges_enabled: true, payouts_enabled: true }),
        ),
    );
    await expect(retrieveConnectedAccount("sk_test_platform", ACCOUNT)).rejects.toThrow(
      "stripe_account_mismatch",
    );
  });

  it("rejects test/live mismatch without overwriting the connected account", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const row = {
      property_id: PLACE,
      stripe_account_id: ACCOUNT,
      livemode: true,
      charges_enabled: true,
      payouts_enabled: true,
    };
    const { call, tables } = ownerConnect({}, [row]);
    expect((await call("status")).status).toBe(409);
    expect((await call("onboard")).status).toBe(409);
    expect(fetch).not.toHaveBeenCalled();
    expect(tables.stripe_accounts).toEqual([row]);
  });

  it("never advertises cached payment and payout flags after a failed Stripe lookup", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ error: { message: "unavailable" } }, { status: 503 }));
    vi.stubGlobal("fetch", fetch);
    const { call } = ownerConnect({}, [
      {
        property_id: PLACE,
        stripe_account_id: ACCOUNT,
        livemode: false,
        charges_enabled: true,
        payouts_enabled: true,
      },
    ]);
    const response = await call("status");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "account_state_unavailable" });
  });

  it("creates one account, renews only the link and checks payouts on return", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { call, tables } = ownerConnect();
    const active = { id: ACCOUNT, details_submitted: true, charges_enabled: true };
    const first = "https://connect.stripe.com/setup/s/first";
    const next = "https://connect.stripe.com/setup/s/next";
    fetch
      .mockResolvedValueOnce(Response.json({ id: ACCOUNT }))
      .mockResolvedValueOnce(Response.json({ url: first }))
      .mockResolvedValueOnce(Response.json({ url: next }))
      .mockResolvedValueOnce(Response.json({ ...active, payouts_enabled: false }));
    expect(await (await call("onboard")).json()).toEqual({ url: first });
    expect(await (await call("onboard")).json()).toEqual({ url: next });
    expect(await (await call("status")).json()).toEqual({
      available: true,
      legacy: false,
      account: { chargesEnabled: true, payoutsEnabled: false, detailsSubmitted: true },
    });
    expect(tables.stripe_accounts).toHaveLength(1);
    expect(tables.stripe_accounts[0]).toMatchObject({
      property_id: PLACE,
      stripe_account_id: ACCOUNT,
      charges_enabled: true,
      payouts_enabled: false,
    });
    expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      "/v1/accounts",
      "/v1/account_links",
      "/v1/account_links",
      "/v1/accounts/" + ACCOUNT,
    ]);
    for (const [, init] of fetch.mock.calls.slice(1, 3)) {
      expect(Object.fromEntries(new URLSearchParams(init.body))).toMatchObject({
        account: ACCOUNT,
        type: "account_onboarding",
        return_url: "https://stayboost.se/app/installningar?stripe=return",
        refresh_url: "https://stayboost.se/app/installningar?stripe=refresh",
      });
    }
  });
});

function connectWebhook(db: ReturnType<typeof memoryDb>, envPatch = {}) {
  const source = readFileSync(
    new URL("../../supabase/functions/stripe-connect-webhook/index.ts", import.meta.url),
    "utf8",
  ).replace(/import[\s\S]*?from\s+["'][^"']+["'];\s*/g, "");
  const code = transpileModule(source, {
    compilerOptions: { target: ScriptTarget.ES2022 },
  }).outputText;
  const bindings = {
    createClient: () => db.client,
    stripeConnectConfig,
    CONNECTED_ACCOUNT_ID,
    retrieveRefund,
    verifyStripeSignature,
    retrieveConnectedAccount,
    applyCheckoutEvent,
    PaymentTransitionError,
    persistStripeRefund,
    refundAmountSek,
    stripeEventLedgerPatch,
    supabasePaymentStore,
  };
  let handler!: (request: Request) => Promise<Response>;
  new Function("Deno", ...Object.keys(bindings), code)(
    { serve: (fn: typeof handler) => (handler = fn), env: { get: env(envPatch) } },
    ...Object.values(bindings),
  );
  return handler;
}

function signed(event: Row, secret = CONNECT_SECRET) {
  const body = JSON.stringify({
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    ...event,
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return new Request("https://example.test/stripe-connect-webhook", {
    method: "POST",
    headers: { "stripe-signature": `t=${timestamp},v1=${signature}` },
    body,
  });
}

describe("events from places' own Stripe accounts", () => {
  const booking = () => ({
    id: "booking-1",
    property_id: PLACE,
    source: "direct",
    status: "confirmed",
    payment_method: "stripe",
    payment_status: "pending",
    payment_amount: 1495,
    payment_ref: "SB-ABC123",
    payment_expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    stripe_session_id: "cs_test_1",
    stripe_payment_intent_id: null,
    stripe_refund_id: null,
    stripe_account_id: ACCOUNT,
  });
  const completed = (account: string | null = ACCOUNT, id = "evt_1") => ({
    id,
    type: "checkout.session.completed",
    ...(account ? { account } : {}),
    data: {
      object: {
        id: "cs_test_1",
        client_reference_id: "booking-1",
        metadata: { booking_id: "booking-1", payment_ref: "SB-ABC123" },
        payment_status: "paid",
        amount_total: 149500,
        currency: "sek",
        payment_intent: "pi_1",
      },
    },
  });

  it("marks the booking paid when the event comes from the account it was paid on", async () => {
    const db = memoryDb({ bookings: [booking()] });
    const response = await connectWebhook(db)(signed(completed()));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, paymentStatus: "paid" });
    expect(db.tables.bookings[0]).toMatchObject({
      payment_status: "paid",
      stripe_payment_intent_id: "pi_1",
    });
    expect(db.tables.stripe_webhook_events[0]).toMatchObject({
      event_id: "evt_1",
      booking_id: "booking-1",
      outcome: "paid",
    });
  });

  it("leaves a booking alone when the event comes from another account", async () => {
    const db = memoryDb({ bookings: [booking()] });
    const response = await connectWebhook(db)(signed(completed("acct_Other999")));
    expect(await response.json()).toEqual({ ok: true, ignored: "account_mismatch" });
    expect(db.tables.bookings[0]).toMatchObject({ payment_status: "pending" });
    const legacyBooking = memoryDb({ bookings: [{ ...booking(), stripe_account_id: null }] });
    await connectWebhook(legacyBooking)(signed(completed()));
    expect(legacyBooking.tables.bookings[0]).toMatchObject({ payment_status: "pending" });
  });

  it("settles just the matching business and deduplicates delivery, even with two booked businesses", async () => {
    const db = memoryDb({
      bookings: [
        booking(),
        {
          ...booking(),
          id: "booking-2",
          property_id: OTHER_PLACE,
          stripe_account_id: "acct_Other999",
          stripe_session_id: "cs_test_2",
        },
      ],
    });
    const handler = connectWebhook(db);
    expect((await handler(signed(completed()))).status).toBe(200);
    expect(await (await handler(signed(completed()))).json()).toMatchObject({ duplicate: true });
    expect(db.tables.bookings.map((row) => row.payment_status)).toEqual(["paid", "pending"]);
    const otherEvent = completed("acct_Other999", "evt_other");
    otherEvent.data.object.id = "cs_test_2";
    otherEvent.data.object.client_reference_id = "booking-2";
    otherEvent.data.object.metadata.booking_id = "booking-2";
    expect((await handler(signed(otherEvent))).status).toBe(200);
    expect(db.tables.bookings.map((row) => row.payment_status)).toEqual(["paid", "paid"]);
  });

  it("keeps unpaid and expired direct checkout out of fulfillment and handles later success", async () => {
    const db = memoryDb({ bookings: [booking()] });
    const handler = connectWebhook(db);
    const unpaid = completed(ACCOUNT, "evt_unpaid");
    unpaid.data.object.payment_status = "unpaid";
    expect(await (await handler(signed(unpaid))).json()).toMatchObject({
      outcome: "awaiting_payment",
    });
    expect(db.tables.bookings[0].payment_status).toBe("pending");
    const expired = { ...unpaid, id: "evt_expired", type: "checkout.session.expired" };
    expect(await (await handler(signed(expired))).json()).toMatchObject({
      paymentStatus: "expired",
    });
    expect(
      await (
        await handler(
          signed({
            ...completed(ACCOUNT, "evt_late"),
            type: "checkout.session.async_payment_succeeded",
          }),
        )
      ).json(),
    ).toMatchObject({ paymentStatus: "refund_pending" });
    expect(db.tables.bookings[0].status).toBe("cancelled");
  });

  it("retrieves refund state on the original business, checks amount, and ignores foreign-account refunds", async () => {
    const db = memoryDb({
      bookings: [
        {
          ...booking(),
          payment_status: "refund_pending",
          stripe_payment_intent_id: "pi_1",
          payment_refund_amount: 500,
        },
      ],
    });
    const provider = (status: string, amount = 50000) =>
      Response.json({
        id: "re_1",
        status,
        amount,
        currency: "sek",
        payment_intent: "pi_1",
        metadata: { booking_id: "booking-1", payment_ref: "SB-ABC123" },
      });
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(provider("pending", 1))
      .mockResolvedValueOnce(provider("pending"))
      .mockResolvedValueOnce(provider("succeeded"))
      .mockResolvedValueOnce(provider("succeeded"));
    vi.stubGlobal("fetch", fetch);
    const event = (id: string, account = ACCOUNT) => ({
      id,
      account,
      type: "refund.updated",
      data: { object: { id: "re_1", metadata: { booking_id: "booking-1" } } },
    });
    const handler = connectWebhook(db);
    expect(
      await (await handler(signed(event("evt_foreign", "acct_Other999")))).json(),
    ).toMatchObject({ ignored: "account_mismatch" });
    expect(fetch).not.toHaveBeenCalled();
    expect((await handler(signed(event("evt_amount")))).status).toBe(400);
    expect(await (await handler(signed(event("evt_pending")))).json()).toMatchObject({
      paymentStatus: "refund_pending",
    });
    expect(await (await handler(signed(event("evt_success")))).json()).toMatchObject({
      paymentStatus: "refunded",
    });
    expect(await (await handler(signed(event("evt_success")))).json()).toMatchObject({
      duplicate: true,
    });
    expect(await (await handler(signed(event("evt_delayed")))).json()).toMatchObject({
      paymentStatus: "refunded",
    });
    expect(fetch).toHaveBeenCalledTimes(4);
    for (const [url, init] of fetch.mock.calls) {
      expect(url).toBe("https://api.stripe.com/v1/refunds/re_1");
      expect(init.headers).toMatchObject({ "Stripe-Account": ACCOUNT });
    }
  });

  it("refuses events without a connected account, from the wrong mode or wrongly signed", async () => {
    const db = memoryDb({ bookings: [booking()] });
    const handler = connectWebhook(db);
    expect((await handler(signed(completed(null)))).status).toBe(400);
    expect((await handler(signed({ ...completed(), livemode: true }))).status).toBe(400);
    expect((await handler(signed(completed(), "whsec_legacy"))).status).toBe(400);
    expect(db.tables.bookings[0]).toMatchObject({ payment_status: "pending" });
    const unset = connectWebhook(db, { STRIPE_CONNECT_WEBHOOK_SECRET: undefined });
    expect((await unset(signed(completed()))).status).toBe(503);
  });

  it("never updates a stored account from the opposite mode", async () => {
    const row = {
      property_id: PLACE,
      stripe_account_id: ACCOUNT,
      livemode: true,
      charges_enabled: true,
      payouts_enabled: true,
    };
    const db = memoryDb({ stripe_accounts: [row] });
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const handler = connectWebhook(db);
    for (const type of ["account.updated", "account.application.deauthorized"]) {
      const response = await handler(signed({ id: "evt_wrong", type, account: ACCOUNT }));
      expect(await response.json()).toEqual({ ok: true, ignored: "unknown_account" });
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(db.tables.stripe_accounts).toEqual([row]);
  });

  it("keeps the account's state up to date from Stripe", async () => {
    const db = memoryDb({
      stripe_accounts: [
        {
          property_id: PLACE,
          stripe_account_id: ACCOUNT,
          livemode: false,
          charges_enabled: false,
          payouts_enabled: false,
        },
      ],
    });
    const fetch = vi.fn(async () =>
      Response.json({
        id: ACCOUNT,
        charges_enabled: true,
        details_submitted: true,
        payouts_enabled: true,
      }),
    );
    vi.stubGlobal("fetch", fetch);
    const handler = connectWebhook(db);
    const updated = await handler(
      signed({ id: "evt_a", type: "account.updated", account: ACCOUNT }),
    );
    expect(updated.status).toBe(200);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.stripe.com/v1/accounts/${ACCOUNT}`);
    // The platform reads the account itself; no Stripe-Account header is needed.
    expect(init.headers).toMatchObject({ Authorization: "Bearer sk_test_platform" });
    expect(init.headers).not.toHaveProperty("Stripe-Account");
    expect(db.tables.stripe_accounts[0]).toMatchObject({
      charges_enabled: true,
      details_submitted: true,
      payouts_enabled: true,
    });
    await handler(
      signed({ id: "evt_b", type: "account.application.deauthorized", account: ACCOUNT }),
    );
    expect(db.tables.stripe_accounts[0]).toMatchObject({
      charges_enabled: false,
      payouts_enabled: false,
    });
    const unknown = await handler(
      signed({ id: "evt_c", type: "account.updated", account: "acct_Unknown1" }),
    );
    expect(await unknown.json()).toEqual({ ok: true, ignored: "unknown_account" });
  });
});
