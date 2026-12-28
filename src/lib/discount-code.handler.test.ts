import { bookingForm, readGuestFields } from "../../supabase/functions/_shared/booking-form";
import { readFileSync } from "node:fs";
import { ScriptTarget, transpileModule } from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as discount from "../../supabase/functions/_shared/discount";
import { icalUnitFresh } from "../../supabase/functions/_shared/ical-freshness";
import { stripeConfigForProperty } from "../../supabase/functions/_shared/stripe-config";
import * as pricing from "../../supabase/functions/_shared/pricing";
import * as rules from "../../supabase/functions/_shared/rate-rules";
import * as addons from "../../supabase/functions/_shared/addons";
import { appBaseUrl } from "../../supabase/functions/_shared/app-url";
import { normalizeGuestPhone } from "../../supabase/functions/_shared/guest-contact";
import { protectionDeadline, stockholmDay } from "../../supabase/functions/_shared/guest-stay";
import { collectPages } from "../../supabase/functions/_shared/pagination";
import {
  guestAgreementLinks,
  termsHaveChanged,
} from "../../supabase/functions/_shared/guest-agreement";
import { sanitizedHttpsUrl } from "../../supabase/functions/_shared/public-links";
import {
  bookingPausedByBilling,
  trialEnded,
} from "../../supabase/functions/_shared/billing-access";
import { channelInventoryFresh } from "../../supabase/functions/_shared/channel-freshness";
import { projectUnitContent } from "../../supabase/functions/_shared/unit-content";
import {
  localizedAddonText,
  projectAddonContent,
} from "../../supabase/functions/_shared/addon-content";
import { buildReceipt } from "../../supabase/functions/_shared/receipt";
import { isBookingEngineResponse } from "./public-response";

type Row = Record<string, unknown>;
const source = readFileSync(
  new URL("../../supabase/functions/booking-engine/index.ts", import.meta.url),
  "utf8",
).replace(/import[\s\S]*?from\s+["'][^"']+["'];\s*/g, "");
const compiled = transpileModule(source, {
  compilerOptions: { target: ScriptTarget.ES2022 },
}).outputText;
const PROPERTY = "11111111-1111-4111-8111-111111111111";

function code(patch: Row = {}): Row {
  return {
    id: "code-1",
    property_id: PROPERTY,
    code: "SOMMAR10",
    kind: "percent",
    value: 10,
    valid_from: null,
    valid_to: null,
    min_nights: null,
    max_uses: null,
    uses: 0,
    active: true,
    ...patch,
  };
}

function fixture(
  codes: Row[] = [code()],
  options: {
    refuseClaim?: boolean;
    cancellationPolicy?: unknown;
    withoutStripe?: boolean;
    connect?: boolean;
    connectReadError?: boolean;
  } = {},
) {
  const tables: Record<string, Row[]> = {
    properties: [
      {
        id: PROPERTY,
        name: "Glamping",
        slug: "glamping",
        booking_enabled: true,
        max_stay: 30,
        booking_terms_url: "https://example.test/terms",
        checkin_time: "15:00",
        checkout_time: "11:00",
        cancellation_policy: options.cancellationPolicy ?? null,
      },
    ],
    units: [
      {
        id: "tent1",
        name: "Tält 1",
        property_id: PROPERTY,
        active: true,
        max_guests: 2,
        base_price: 1000,
        weekend_pct: 0,
        min_stay: 1,
        cleaning_fee: 0,
        monthly_mult: Array(12).fill(100),
        amenities: [],
      },
    ],
    addons: [
      {
        id: "pet",
        property_id: PROPERTY,
        name: "Husdjur",
        price: 499,
        price_type: "per_booking",
        active: true,
        max_quantity: 1,
        unit_scope: "all",
        addon_units: [],
      },
    ],
    discount_codes: codes,
    bookings: [],
    booking_addons: [],
  };
  const client = {
    rpc: async (name: string) => {
      expect(name).toBe("consume_booking_attempt");
      return { data: true, error: null };
    },
    from(table: string) {
      let operation = "select";
      let patch: Row | Row[] = {};
      const filters: ((row: Row) => boolean)[] = [];
      const run = (single: boolean) => {
        if (table === "stripe_accounts" && options.connectReadError)
          return { data: null, error: { code: "08006", message: "unavailable" } };
        const rows = tables[table] ?? [];
        if (operation === "insert") {
          if (table === "bookings" && options.refuseClaim && (patch as Row).discount_code_id)
            return { data: null, error: { message: "discount_code_unavailable" } };
          const inserted = (Array.isArray(patch) ? patch : [patch]).map((row) =>
            table === "bookings"
              ? { id: "booking", guest_token: "token", status: "confirmed", ...row }
              : row,
          );
          rows.push(...inserted);
          return { data: single ? inserted[0] : inserted, error: null };
        }
        const matching = rows.filter((row) => filters.every((filter) => filter(row)));
        if (operation === "update") matching.forEach((row) => Object.assign(row, patch));
        return {
          data: single ? (matching[0] ?? null) : matching,
          error: null,
          count: matching.length,
        };
      };
      const query = {
        select: () => query,
        insert: (value: Row | Row[]) => ((operation = "insert"), (patch = value), query),
        update: (value: Row) => ((operation = "update"), (patch = value), query),
        delete: () => ((operation = "delete"), query),
        eq: (key: string, value: unknown) => (filters.push((row) => row[key] === value), query),
        is: (key: string, value: unknown) => (
          filters.push((row) => (row[key] ?? null) === value),
          query
        ),
        gte: () => query,
        lte: () => query,
        lt: () => query,
        gt: () => query,
        order: () => query,
        limit: () => query,
        range: () => query,
        maybeSingle: () => Promise.resolve(run(true)),
        single: () => Promise.resolve(run(true)),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(run(false)).then(resolve),
      };
      return query;
    },
  };
  const createCheckoutSession = vi.fn(async (_params: Record<string, unknown>) => ({
    id: "cs_mock",
    url: "https://checkout.stripe.com/mock",
  }));
  const bindings = {
    stripeConfigForProperty,
    createClient: () => client,
    ...pricing,
    ...rules,
    ...addons,
    ...discount,
    createCheckoutSession,
    expireCheckoutSession: vi.fn(),
    appBaseUrl,
    normalizeGuestPhone,
    bookingForm,
    readGuestFields,
    stockholmDay,
    protectionDeadline,
    collectPages,
    sanitizedHttpsUrl,
    guestAgreementLinks,
    termsHaveChanged,
    trialEnded,
    bookingPausedByBilling,
    channelInventoryFresh,
    icalUnitFresh,
    projectUnitContent,
    localizedAddonText,
    projectAddonContent,
  };
  let handler!: (request: Request) => Promise<Response>;
  new Function("Deno", ...Object.keys(bindings), compiled)(
    {
      serve: (callback: typeof handler) => {
        handler = callback;
      },
      env: {
        get: (key: string) =>
          (options.withoutStripe
            ? ({} as Record<string, string>)
            : ({
                STRIPE_SECRET_KEY: "sk_test_mock",
                STRIPE_WEBHOOK_SECRET: "whsec_test",
                STRIPE_PROPERTY_ID: PROPERTY,
                ...(options.connect ? { STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_connect" } : {}),
              } as Record<string, string>))[key],
      },
    },
    ...Object.values(bindings),
  );
  const post = (body: Row) =>
    handler(
      new Request("https://example.test/booking-engine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  return {
    tables,
    createCheckoutSession,
    get: () => handler(new Request("https://example.test/booking-engine?slug=glamping")),
    check: (codeText: string, extra: Row = {}) =>
      post({ action: "discount", slug: "glamping", code: codeText, ...extra }),
    book: (extra: Row = {}) =>
      post({
        slug: "glamping",
        unitId: "tent1",
        checkin: "2026-10-07",
        checkout: "2026-10-08",
        guests: 2,
        guest_name: "Synthetic Guest",
        guest_email: "guest@example.test",
        address: { street: "Testvägen 1", postal: "582 20", city: "Linköping", country: "Sverige" },
        guest_phone: "+46701234567",
        termsAccepted: true,
        paymentMethod: "stripe",
        addons: [{ id: "pet", quantity: 1 }],
        ...extra,
      }),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime("2026-10-06T12:00:00Z");
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("No external services in tests");
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("discount codes in the booking engine", () => {
  it("shows the code field only when the property has an active code", async () => {
    const offer = await (await fixture().get()).json();
    expect(isBookingEngineResponse(offer)).toBe(true);
    expect(offer.property.discountCodes).toBe(true);
    expect(
      (await (await fixture([code({ active: false })]).get()).json()).property.discountCodes,
    ).toBe(false);
  });

  it("tells the booking page the cancellation terms a guest would book under", async () => {
    expect((await (await fixture().get()).json()).property.cancellationPolicy).toBeNull();
    const policy = { version: 1, tiers: [{ minDays: 5, refundPercent: 100 }], protection: null };
    const offer = await (await fixture([code()], { cancellationPolicy: policy }).get()).json();
    expect(isBookingEngineResponse(offer)).toBe(true);
    expect(offer.property.cancellationPolicy).toEqual(policy);
  });

  it("checks a code the way a guest types it", async () => {
    const response = await fixture().check(" sommar10 ");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      discount: { code: "SOMMAR10", kind: "percent", value: 10, minNights: null },
    });
  });

  it("does not reveal whether an unusable code exists", async () => {
    for (const codes of [
      [],
      [code({ active: false })],
      [code({ valid_to: "2026-10-05" })],
      [code({ valid_from: "2026-10-07" })],
    ]) {
      const response = await fixture(codes).check("SOMMAR10");
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "discount_invalid" });
    }
    expect((await fixture().check("<script>")).status).toBe(404);
  });

  it("explains a used-up code and a too-short stay", async () => {
    const used = await fixture([code({ max_uses: 3, uses: 3 })]).check("SOMMAR10");
    expect(used.status).toBe(409);
    expect(await used.json()).toEqual({ error: "discount_used_up" });
    const short = await fixture([code({ min_nights: 2 })]).check("SOMMAR10", {
      checkin: "2026-10-07",
      checkout: "2026-10-08",
    });
    expect(await short.json()).toEqual({ error: "discount_min_nights", minNights: 2 });
  });

  it("takes the discount off the accommodation only and keeps it on the booking", async () => {
    const f = fixture();
    // 1 000 kr night − 10 % + 499 kr add-on.
    const response = await f.book({ discountCode: "sommar10", expectedTotal: 1399 });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ grandTotal: 1399, discount: { code: "SOMMAR10", amount: 100 } });
    const booking = f.tables.bookings[0];
    expect(booking).toMatchObject({
      payment_amount: 1399,
      discount_code_id: "code-1",
      notes: expect.stringContaining("Rabattkod SOMMAR10 −100 kr"),
    });
    expect((booking.quote_snapshot as Row).discount).toEqual({
      code: "SOMMAR10",
      kind: "percent",
      value: 10,
      amount: 100,
    });
    expect(f.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ amountSek: 1399 }),
    );
    // The receipt shows the discount at the accommodation VAT rate.
    const receipt = buildReceipt({
      booking: {
        guest_name: "Synthetic Guest",
        checkin_date: "2026-10-07",
        checkout_date: "2026-10-08",
        payment_method: "stripe",
        payment_status: "paid",
        payment_amount: 1399,
        payment_ref: "SB-TEST",
        payment_paid_at: "2026-10-06T12:00:00.000Z",
        quote_snapshot: booking.quote_snapshot,
      },
      unitName: "Tält 1",
      property: {
        legal_name: "Aurora Media AB",
        org_number: "559272-0220",
        vat_number: "SE559272022001",
        accommodation_vat_rate: 12,
      },
    });
    expect(receipt?.lines).toContainEqual({
      kind: "discount",
      code: "SOMMAR10",
      amount: -100,
      vatRate: 12,
    });
    expect(receipt?.vat).toEqual([
      { rate: 25, gross: 499, vat: 99.8, net: 399.2 },
      { rate: 12, gross: 900, vat: 96.43, net: 803.57 },
    ]);
  });

  it("refuses a total that leaves out the discount, and a booking without a valid code", async () => {
    const f = fixture();
    const changed = await f.book({ discountCode: "SOMMAR10", expectedTotal: 1499 });
    expect(changed.status).toBe(409);
    expect(await changed.json()).toEqual({ error: "price_changed", grandTotal: 1399 });
    expect((await (await fixture([]).book({ discountCode: "SOMMAR10" })).json()).error).toBe(
      "discount_invalid",
    );
    expect((await (await f.book({ discountCode: "!!" })).json()).error).toBe("discount_invalid");
    expect(f.tables.bookings).toEqual([]);
  });

  it("reports the last use taken by someone else at the same moment", async () => {
    const response = await fixture([code()], { refuseClaim: true }).book({
      discountCode: "SOMMAR10",
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "discount_used_up" });
  });

  it("confirms a fully discounted stay without payment", async () => {
    const f = fixture([code({ kind: "percent", value: 100 })]);
    const response = await f.book({ discountCode: "SOMMAR10", addons: [], expectedTotal: 0 });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ grandTotal: 0, discount: { amount: 1000 } });
    expect(f.tables.bookings[0]).toMatchObject({ payment_method: "none", payment_amount: 0 });
    expect(f.createCheckoutSession).not.toHaveBeenCalled();
  });

  it("caps a fixed amount at the accommodation price", async () => {
    const f = fixture([code({ kind: "amount", value: 5000 })]);
    const response = await f.book({ discountCode: "SOMMAR10", expectedTotal: 499 });
    expect(await response.json()).toMatchObject({ grandTotal: 499, discount: { amount: 1000 } });
  });
});

describe("free trial in the booking engine", () => {
  const OWNER = "owner-1";
  const trialPlace = (trialEndsAt: string, status?: string, withoutStripe = false) => {
    const f = fixture(undefined, { withoutStripe });
    Object.assign(f.tables.properties[0], { owner_id: OWNER, trial_ends_at: trialEndsAt });
    f.tables.account_subscriptions = status ? [{ owner_id: OWNER, status }] : [];
    return f;
  };

  it("pauses new bookings when the trial has ended without a paying plan", async () => {
    const ended = trialPlace("2026-10-05T12:00:00Z");
    const offer = await (await ended.get()).json();
    expect(offer.property.bookingEnabled).toBe(false);
    expect(offer.units).toEqual([]);
    const response = await ended.book();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "booking_paused" });
    expect(ended.tables.bookings ?? []).toHaveLength(0);
  });

  it("keeps bookings open during the trial and for paying places", async () => {
    for (const f of [
      trialPlace("2026-10-20T12:00:00Z"),
      trialPlace("2026-10-05T12:00:00Z", "active"),
      trialPlace("2026-10-05T12:00:00Z", "past_due"),
      // Without Stripe the owner has no way to pay, so nothing pauses.
      trialPlace("2026-10-05T12:00:00Z", undefined, true),
    ]) {
      const offer = await (await f.get()).json();
      expect(offer.property.bookingEnabled).toBe(true);
      expect(offer.units.length).toBeGreaterThan(0);
    }
  });
});

describe("a place's own Stripe account (Stripe Connect)", () => {
  const account = (patch: Row = {}) => ({
    property_id: PROPERTY,
    stripe_account_id: "acct_Place123",
    livemode: false,
    charges_enabled: true,
    ...patch,
  });

  it("charges the place's own account and remembers it on the booking", async () => {
    const f = fixture(undefined, { connect: true });
    f.tables.stripe_accounts = [account()];
    const offer = await (await f.get()).json();
    expect(offer.property.stripeAvailable).toBe(true);
    const response = await f.book();
    expect(response.status).toBe(200);
    expect(f.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        secretKey: "sk_test_mock",
        stripeAccount: "acct_Place123",
        paymentMethodConfiguration: undefined,
      }),
    );
    expect(f.tables.bookings[0]).toMatchObject({
      payment_method: "stripe",
      stripe_account_id: "acct_Place123",
      stripe_session_id: "cs_mock",
    });
  });

  it("never falls back to StayBoost when a Connect mapping cannot accept payments", async () => {
    const notReady = fixture(undefined, { connect: true });
    notReady.tables.stripe_accounts = [account({ charges_enabled: false })];
    const noConnectWebhook = fixture();
    noConnectWebhook.tables.stripe_accounts = [account()];
    const otherMode = fixture(undefined, { connect: true });
    otherMode.tables.stripe_accounts = [account({ livemode: true })];
    const readError = fixture(undefined, { connect: true, connectReadError: true });
    for (const f of [notReady, noConnectWebhook, otherMode, readError]) {
      expect((await f.get()).status).toBe(200);
      const offer = await (await f.get()).json();
      expect(offer.property.stripeAvailable).toBe(false);
      const response = await f.book();
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "payment_method_unavailable" });
      expect(f.createCheckoutSession).not.toHaveBeenCalled();
      expect(f.tables.bookings).toHaveLength(0);
    }
    // The existing explicitly configured property still uses the platform
    // when it has no connected-account mapping.
    const legacy = fixture();
    expect((await legacy.book()).status).toBe(200);
    expect(legacy.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ stripeAccount: null }),
    );
  });
});
