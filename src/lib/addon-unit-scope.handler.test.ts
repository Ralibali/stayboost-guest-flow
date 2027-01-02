import { bookingForm, readGuestFields } from "../../supabase/functions/_shared/booking-form";
import { icalUnitFresh } from "../../supabase/functions/_shared/ical-freshness";
import { stripeConfigForProperty } from "../../supabase/functions/_shared/stripe-config";
import { readFileSync } from "node:fs";
import { ScriptTarget, transpileModule } from "typescript";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as discount from "../../supabase/functions/_shared/discount";
import * as pricing from "../../supabase/functions/_shared/pricing";
import * as rules from "../../supabase/functions/_shared/rate-rules";
import * as addons from "../../supabase/functions/_shared/addons";
import { appBaseUrl } from "../../supabase/functions/_shared/app-url";
import {
  resumeCheckout,
  type ResumeBooking,
} from "../../supabase/functions/_shared/guest-checkout";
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

type Row = Record<string, unknown>;
const source = readFileSync(
  new URL("../../supabase/functions/booking-engine/index.ts", import.meta.url),
  "utf8",
).replace(/import[\s\S]*?from\s+["'][^"']+["'];\s*/g, "");
const compiled = transpileModule(source, {
  compilerOptions: { target: ScriptTarget.ES2022 },
}).outputText;

function fixture(
  scope: "all" | "selected" = "selected",
  unitIds = ["tent3"],
  envPatch: Record<string, string | undefined> = {},
) {
  const property = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Glamping",
    slug: "glamping",
    booking_enabled: true,
    max_stay: 30,
    booking_terms_url: "https://example.test/terms",
    checkin_time: "15:00",
    checkout_time: "11:00",
  };
  const units = ["tent1", "tent3"].map((id) => ({
    id,
    name: id,
    property_id: property.id,
    active: true,
    max_guests: 2,
    base_price: 1000,
    weekend_pct: 0,
    min_stay: 1,
    cleaning_fee: 0,
    monthly_mult: Array(12).fill(100),
    amenities: [],
  }));
  const catalog = [
    {
      id: "pet",
      property_id: property.id,
      name: "Pet",
      price: 499,
      price_type: "per_booking",
      active: true,
      max_quantity: 1,
      unit_scope: scope,
      addon_units: unitIds.map((unit_id) => ({ unit_id })),
    },
  ];
  const tables: Record<string, Row[]> = {
    properties: [property],
    units,
    addons: catalog,
    bookings: [],
    booking_addons: [],
  };
  const state = { failAddons: false };
  const client = {
    rpc: async (name: string) => {
      expect(name).toBe("consume_booking_attempt");
      return { data: true, error: null };
    },
    from(table: string) {
      let operation = "select",
        patch: Row | Row[] = {};
      const filters: ((row: Row) => boolean)[] = [];
      const run = (single: boolean) => {
        if (table === "addons" && state.failAddons)
          return { data: null, error: { message: "relation unavailable" } };
        const rows = tables[table] ?? [];
        if (operation === "insert") {
          const inserted = (Array.isArray(patch) ? patch : [patch]).map((row) =>
            table === "bookings"
              ? { id: "booking", guest_token: "token", status: "confirmed", ...row }
              : row,
          );
          if (tables[table]) rows.push(...inserted);
          return { data: single ? inserted[0] : inserted, error: null };
        }
        const matching = rows.filter((row) => filters.every((filter) => filter(row)));
        if (operation === "update") matching.forEach((row) => Object.assign(row, patch));
        return { data: single ? (matching[0] ?? null) : matching, error: null, count: 0 };
      };
      const query = {
        select() {
          return this;
        },
        insert(value: Row | Row[]) {
          operation = "insert";
          patch = value;
          return this;
        },
        update(value: Row) {
          operation = "update";
          patch = value;
          return this;
        },
        delete() {
          operation = "delete";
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
        gte() {
          return this;
        },
        lte() {
          return this;
        },
        lt() {
          return this;
        },
        gt() {
          return this;
        },
        order() {
          return this;
        },
        limit() {
          return this;
        },
        range() {
          return this;
        },
        maybeSingle() {
          return Promise.resolve(run(true));
        },
        single() {
          return Promise.resolve(run(true));
        },
        then(onFulfilled: (value: unknown) => unknown) {
          return Promise.resolve(run(false)).then(onFulfilled);
        },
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
    createCheckoutSession,
    expireCheckoutSession: vi.fn(),
    appBaseUrl,
    normalizeGuestPhone,
    bookingForm,
    readGuestFields,
    stockholmDay,
    protectionDeadline,
    ...discount,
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
          (
            ({
              STRIPE_SECRET_KEY: "sk_test_mock",
              STRIPE_WEBHOOK_SECRET: "whsec_test",
              STRIPE_PROPERTY_ID: "11111111-1111-4111-8111-111111111111",
              ...envPatch,
            }) as Record<string, string | undefined>
          )[key],
      },
    },
    ...Object.values(bindings),
  );
  return {
    tables,
    state,
    createCheckoutSession,
    get: () => handler(new Request("https://example.test/booking-engine?slug=glamping")),
    post: (unitId: string, extra: Row = {}) =>
      handler(
        new Request("https://example.test/booking-engine", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slug: "glamping",
            unitId,
            checkin: "2026-10-07",
            checkout: "2026-10-08",
            guests: 2,
            guest_name: "Synthetic Guest",
            guest_email: "guest@example.test",
            address: {
              street: "Testvägen 1",
              postal: "582 20",
              city: "Linköping",
              country: "Sverige",
            },
            guest_phone: "+46701234567",
            termsAccepted: true,
            paymentMethod: "stripe",
            addons: [{ id: "pet", quantity: 1 }],
            ...extra,
          }),
        }),
      ),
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

function partyFixture(basis: "per_booking" | "per_night" = "per_booking") {
  const f = fixture("all");
  Object.assign(f.tables.units[0], {
    max_guests: 4,
    party_pricing_enabled: true,
    adult_prices: [995, 1995, 2895, 3495],
    child_price_per_night: 329,
    child_price_basis: basis,
    child_price_per_booking: 329,
    child_free_through_age: 1,
    child_max_age: 9,
  });
  return f;
}

it("uses the same once-per-booking child total in the public offer, immutable quote and checkout", async () => {
  const f = partyFixture();
  const offer = await (await f.get()).json();
  expect(offer.units[0]).toMatchObject({
    childPriceBasis: "per_booking",
    childPricePerBooking: 329,
    childPricePerNight: 329,
  });
  const response = await f.post("tent1", {
    checkin: "2027-05-31",
    checkout: "2027-06-02",
    adults: 2,
    childrenAges: [6],
    addons: [],
    expectedTotal: 4319,
  });
  expect(response.status).toBe(200);
  expect(f.tables.bookings[0]).toMatchObject({
    guests: 3,
    adults: 2,
    children_ages: [6],
    payment_amount: 4319,
    quote_snapshot: {
      partyPricingEnabled: true,
      adultSubtotal: 3990,
      childrenSubtotal: 329,
      childrenPerBookingSubtotal: 329,
      childrenPriceBasis: "per_booking",
      grandTotal: 4319,
    },
  });
  expect(f.createCheckoutSession).toHaveBeenCalledOnce();
});

it("retains nightly 658 pricing and rejects a stale once-only client total before any booking", async () => {
  const f = partyFixture("per_night");
  const args = {
    checkin: "2027-05-31",
    checkout: "2027-06-02",
    adults: 2,
    childrenAges: [6],
    addons: [],
  };
  expect((await f.post("tent1", { ...args, expectedTotal: 4319 })).status).toBe(409);
  expect(f.tables.bookings).toEqual([]);
  expect((await f.post("tent1", { ...args, expectedTotal: 4648 })).status).toBe(200);
  expect(f.tables.bookings[0]).toMatchObject({
    quote_snapshot: { childrenSubtotal: 658, childrenPerBookingSubtotal: 0 },
  });
});

it("rejects direct API attempts to buy a marked manual child price with party pricing, even without children", async () => {
  for (const childrenAges of [[6], []]) {
    const f = partyFixture();
    Object.assign(f.tables.addons[0], { pricing_role: "manual_child_price", price: 329 });
    const offer = await (await f.get()).json();
    expect(offer.addons[0].pricingRole).toBe("manual_child_price");
    const response = await f.post("tent1", { adults: 2, childrenAges, pricing_role: "extra" });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_addons" });
    expect(f.tables.bookings).toEqual([]);
    expect(f.createCheckoutSession).not.toHaveBeenCalled();
  }
});

it("counts free children against capacity before attempting payment", async () => {
  const f = partyFixture();
  const response = await f.post("tent1", { adults: 2, childrenAges: [0, 1, 6], addons: [] });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ error: "capacity_exceeded", maxGuests: 4 });
  expect(f.tables.bookings).toEqual([]);
  expect(f.createCheckoutSession).not.toHaveBeenCalled();
});

it("publishes the unit restriction without exposing storage joins", async () => {
  const f = fixture();
  const response = await f.get();
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.addons[0]).toMatchObject({ id: "pet", allowedUnitIds: ["tent3"] });
  expect(body.addons[0]).not.toHaveProperty("addon_units");
  expect(body.addons[0]).not.toHaveProperty("property_id");
});

it("rejects a forged direct API selection on another tent before booking or payment writes", async () => {
  const f = fixture();
  const response = await f.post("tent1", {
    allowedUnitIds: ["tent1"],
    addons: [{ id: "pet", quantity: 1, unitId: "tent3" }],
  });
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "invalid_addons" });
  expect(f.tables.bookings).toEqual([]);
  expect(f.tables.booking_addons).toEqual([]);
  expect(f.createCheckoutSession).not.toHaveBeenCalled();
});

it("creates the purchase and checkout only on an allowed tent", async () => {
  const f = fixture();
  const response = await f.post("tent3");
  expect(response.status).toBe(200);
  expect(f.tables.bookings[0]).toMatchObject({ unit_id: "tent3", payment_amount: 1499 });
  expect(f.tables.booking_addons).toEqual([
    { booking_id: "booking", addon_id: "pet", quantity: 1, unit_price: 499 },
  ]);
  expect(f.createCheckoutSession).toHaveBeenCalledWith(
    expect.objectContaining({ amountSek: 1499 }),
  );
});

it("keeps unrestricted legacy add-ons valid for another tent", async () => {
  const f = fixture("all", []);
  expect((await f.post("tent1")).status).toBe(200);
  expect(f.tables.bookings[0].unit_id).toBe("tent1");
});

it("does not broaden an empty selected scope or a failed scope load", async () => {
  const empty = fixture("selected", []);
  expect((await empty.get()).status).toBe(200);
  expect((await empty.post("tent3")).status).toBe(400);
  const broken = fixture();
  broken.state.failAddons = true;
  const response = await broken.post("tent3");
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "addons_unavailable" });
  expect(broken.createCheckoutSession).not.toHaveBeenCalled();
});

it("rejects a catalog ID belonging to another property", async () => {
  const f = fixture();
  f.tables.addons[0].property_id = "other-property";
  expect((await f.post("tent3")).status).toBe(400);
  expect(f.tables.bookings).toEqual([]);
  expect(f.createCheckoutSession).not.toHaveBeenCalled();
});

it("projects exact localized catalog content without private metadata and snapshots included VAT without raising the price", async () => {
  const f = fixture();
  const description = "  Whole description 💚\n\nLast line.  ";
  f.tables.addons[0].content_translations = {
    sv: { name: "Husdjur", description: "Svensk text" },
    en: { name: "Pet companion", description, source_archive: "PRIVATE" },
    da: { name: "Kæledyr", description: "Dansk tekst" },
  };
  f.tables.addons[0].vat_rate = 12;
  f.tables.addons[0].source_archive = "PRIVATE";
  const catalog = await (await f.get()).json();
  expect(catalog.addons[0]).toMatchObject({
    contentTranslations: { en: { name: "Pet companion", description }, da: { name: "Kæledyr" } },
    vatRate: 12,
  });
  expect(JSON.stringify(catalog)).not.toContain("PRIVATE");
  const response = await f.post("tent3", {
    language: "en",
    vatRate: 0,
    contentTranslations: { en: { name: "FORGED" } },
  });
  expect(response.status).toBe(200);
  const quote = f.tables.bookings[0].quote_snapshot as { addons: Row[]; grandTotal: number };
  expect(quote.addons[0]).toMatchObject({
    name: "Pet companion",
    description,
    vatRate: 12,
    taxInclusive: true,
    unitPrice: 499,
    priceType: "per_booking",
    lineTotal: 499,
  });
  expect(quote.grandTotal).toBe(1499);
  expect(f.createCheckoutSession).toHaveBeenCalledWith(
    expect.objectContaining({ amountSek: 1499 }),
  );
  f.tables.addons[0].vat_rate = 25;
  f.tables.addons[0].content_translations = {};
  expect(quote.addons[0]).toMatchObject({ name: "Pet companion", vatRate: 12 });
});

it.each([
  { STRIPE_PROPERTY_ID: undefined },
  { STRIPE_PROPERTY_ID: "22222222-2222-4222-8222-222222222222" },
  { STRIPE_WEBHOOK_SECRET: undefined },
  { STRIPE_SECRET_KEY: undefined },
])(
  "hides and rejects Stripe before reservation writes for incomplete/wrong merchant scope %j",
  async (env) => {
    const f = fixture("all", [], env);
    expect((await (await f.get()).json()).property.stripeAvailable).toBe(false);
    const response = await f.post("tent1");
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "payment_method_unavailable" });
    expect(f.tables.bookings).toHaveLength(0);
    expect(f.tables.booking_addons).toHaveLength(0);
    expect(f.createCheckoutSession).not.toHaveBeenCalled();
  },
);

it("offers Stripe when the exact merchant property has both server credentials", async () => {
  const f = fixture("all", []);
  expect((await (await f.get()).json()).property.stripeAvailable).toBe(true);
});

it.each(["da", "no"])(
  "preserves %s in the frozen addon quote and Stripe return URLs",
  async (language) => {
    const f = fixture("all", []);
    f.tables.addons[0].content_translations = {
      sv: { name: "Svenska", description: "Original" },
      [language]: { name: "Translated pet", description: "Localized description" },
    };
    const response = await f.post("tent1", { language });
    expect(response.status).toBe(200);
    expect(f.tables.bookings[0]).toMatchObject({
      quote_snapshot: {
        language,
        addons: [{ name: "Translated pet", description: "Localized description" }],
      },
    });
    const params = f.createCheckoutSession.mock.calls[0][0];
    expect(new URL(String(params.successUrl)).searchParams.get("lang")).toBe(language);
    expect(new URL(String(params.cancelUrl)).searchParams.get("lang")).toBe(language);
  },
);

it("brands glamping checkout", async () => {
  const f = fixture("all");
  f.tables.properties[0].slug = "anlaggning-c96440";
  const response = await f.post("tent1", { slug: "anlaggning-c96440", language: "en" });
  expect(response.status).toBe(200);
  expect(f.createCheckoutSession).toHaveBeenCalledWith(
    expect.objectContaining({
      locale: "en",
      displayName: "Bergs Slussar Glamping",
    }),
  );
});

it.each([
  { slug: "glamping", language: "sv", returnTo: undefined },
  { slug: "anlaggning-c96440", language: "en", returnTo: undefined },
  { slug: "anlaggning-c96440", language: "de", returnTo: "goglamping" },
  { slug: "anlaggning-c96440", language: "sv", returnTo: "goglamping", returnOnCancel: "true" },
  { slug: "anlaggning-c96440", language: "sv", returnOnCancel: true },
  { slug: "other", language: "en", returnTo: "goglamping", returnOnCancel: true },
])("keeps cancelled checkout resumable for $slug in $language", async (request) => {
  const appBase = "https://booking.example.test";
  const f = fixture("all", [], { PUBLIC_APP_URL: appBase });
  f.tables.properties[0].slug = request.slug;
  const response = await f.post("tent1", { ...request, expectedTotal: 1499 });
  expect(response.status).toBe(200);
  const payload = await response.json();
  const params = f.createCheckoutSession.mock.calls[0][0];

  // The cancel destination must retain the booking token and reach the existing
  // guest-page recovery flow, even when paid guests return to the host's site.
  expect(params.cancelUrl).toBe(
    `${appBase}/g/${payload.guestToken}?cancelled=1&lang=${request.language}`,
  );
  const booking = f.tables.bookings[0] as unknown as ResumeBooking;
  expect(booking).toMatchObject({
    id: payload.bookingId,
    status: "confirmed",
    payment_status: "pending",
    payment_amount: 1499,
    stripe_session_id: "cs_mock",
  });
  const fetchSession = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      JSON.stringify({
        id: booking.stripe_session_id,
        client_reference_id: booking.id,
        metadata: { booking_id: booking.id, payment_ref: booking.payment_ref },
        currency: "sek",
        amount_total: 149900,
        status: "open",
        payment_status: "unpaid",
        expires_at: Date.parse(booking.payment_expires_at!) / 1000,
        url: payload.checkoutUrl,
      }),
    ),
  );
  await expect(resumeCheckout(booking, "sk_test_mock", fetchSession)).resolves.toBe(
    payload.checkoutUrl,
  );
  expect(fetchSession.mock.calls[0][0]).toBe("https://api.stripe.com/v1/checkout/sessions/cs_mock");
  expect(f.tables.bookings).toHaveLength(1);
  expect(f.tables.booking_addons).toHaveLength(1);
  expect(f.createCheckoutSession).toHaveBeenCalledTimes(1);
});

it.each([
  ["sv", ""],
  ["en", "/en"],
  ["de", "/de"],
])(
  "keeps a resumable %s hold on the site with no token in the Stripe return URLs",
  async (language, prefix) => {
    const f = fixture("all");
    f.tables.properties[0].slug = "anlaggning-c96440";
    const response = await f.post("tent1", {
      slug: "anlaggning-c96440",
      language,
      returnTo: "goglamping",
      returnOnCancel: true,
    });
    expect(response.status).toBe(200);
    const { guestToken } = await response.json();
    const params = f.createCheckoutSession.mock.calls[0][0];
    const base = `https://goglampingsweden.se${prefix}/boka?payment=`;
    expect(params.successUrl).toBe(base + "paid#boka");
    expect(params.cancelUrl).toBe(base + "cancelled#boka");
    expect(String(params.cancelUrl)).not.toContain(guestToken);
    expect(f.tables.bookings).toHaveLength(1);
    expect(f.tables.bookings[0]).toMatchObject({
      status: "confirmed",
      payment_status: "pending",
      stripe_session_id: "cs_mock",
    });
  },
);

it("sends a guest from the glamping frame back to the site after payment", async () => {
  const f = fixture("all");
  f.tables.properties[0].slug = "anlaggning-c96440";
  const framed = await f.post("tent1", {
    slug: "anlaggning-c96440",
    language: "de",
    returnTo: "goglamping",
  });
  expect(framed.status).toBe(200);
  const { guestToken } = await framed.json();
  const params = f.createCheckoutSession.mock.calls[0][0];
  expect(params.successUrl).toBe("https://goglampingsweden.se/de/boka?payment=paid#boka");
  expect(String(params.successUrl)).not.toContain(guestToken);
});

it("keeps the guest page as the paid address outside the glamping frame", async () => {
  const glamping = fixture("all");
  glamping.tables.properties[0].slug = "anlaggning-c96440";
  expect((await glamping.post("tent1", { slug: "anlaggning-c96440" })).status).toBe(200);
  const other = fixture("all");
  expect((await other.post("tent1", { returnTo: "goglamping" })).status).toBe(200);
  for (const f of [glamping, other]) {
    const params = f.createCheckoutSession.mock.calls[0][0];
    expect(String(params.successUrl)).toMatch(/\/g\/token\?paid=1&lang=sv$/);
  }
});

it("requires every guest address component by default before creating a reservation", async () => {
  const f = fixture();
  const offer = await (await f.get()).json();
  expect(Object.values(offer.property.bookingForm.fields)).toEqual(Array(7).fill("required"));
  const rejected = await f.post("tent3", {
    address: { street: "Main Street", city: "Town", country: "SE" },
  });
  expect(rejected.status).toBe(400);
  expect(await rejected.json()).toMatchObject({ error: "guest_field_required", field: "postal" });
  expect(f.tables.bookings).toHaveLength(0);
  expect(f.createCheckoutSession).not.toHaveBeenCalled();
});

it("enforces the property's current questions, ignores hidden fields and preserves the booked wording", async () => {
  const f = fixture();
  f.tables.properties[0].booking_form = {
    fields: {
      name: "hidden",
      email: "hidden",
      phone: "optional",
      street: "hidden",
      postal: "optional",
      city: "hidden",
      country: "hidden",
    },
    questions: [{ id: "arrival", label: "Ankomsttid?", required: true }],
  };
  const args = { guest_phone: "", address: { street: "hidden", postal: "582 20" } };
  const missing = await f.post("tent3", args);
  expect(missing.status).toBe(400);
  expect(await missing.json()).toEqual({ error: "guest_field_required", field: "arrival" });
  expect(f.tables.bookings).toHaveLength(0);
  const response = await f.post("tent3", {
    ...args,
    answers: { arrival: " 16:00 ", other: "ignored" },
  });
  expect(response.status).toBe(200);
  expect(f.tables.bookings[0]).toMatchObject({
    guest_email: null,
    guest_name: null,
    guest_phone: null,
    guest_address: "582 20",
    form_answers: [{ id: "arrival", label: "Ankomsttid?", value: "16:00" }],
  });
});

it("requires a phone for manual Swish even if the owner hides phone", async () => {
  const f = fixture();
  Object.assign(f.tables.properties[0], {
    booking_form: { fields: { phone: "hidden" } },
    swish_number: "1234567890",
  });
  const result = await f.post("tent3", { guest_phone: "", paymentMethod: "swish" });
  expect(result.status).toBe(400);
  expect(await result.json()).toEqual({ error: "phone_required_for_swish" });
  expect(f.tables.bookings).toHaveLength(0);
});

it.each([false, true])(
  "saves the check-in deadline from purchased extras, early=%s",
  async (early) => {
    const f = fixture("all");
    const slug = "anlaggning-c96440";
    const addonId = "7ab82d8a-3546-5fe9-81a3-f483bf514b4b";
    const protection = { addonId, minDays: 0, refundFee: false };
    f.tables.properties[0].slug = slug;
    f.tables.properties[0].cancellation_policy = {
      version: 1,
      tiers: [{ minDays: 6, refundPercent: 100 }],
      protection,
    };
    const base = f.tables.addons[0];
    f.tables.addons = [{ ...base, id: addonId, name: "Avbokningsskydd", price: 399 }];
    if (early)
      f.tables.addons.push({
        ...base,
        id: "95f5e7c4-7f6d-5ec7-b5e7-8f39e1ddc9bc",
        name: "Tidig incheckning",
        price: 400,
      });
    const response = await f.post("tent1", {
      slug,
      addons: f.tables.addons.map(({ id }) => ({ id, quantity: 1 })),
      protectionUntilStockholm: "23:59",
    });
    expect(response.status).toBe(200);
    expect(f.tables.bookings[0].quote_snapshot).toMatchObject({
      cancellationPolicy: { protection },
      protectionUntilStockholm: early ? "12:00" : "15:00",
      addons: expect.arrayContaining([expect.objectContaining({ id: addonId, lineTotal: 399 })]),
    });
  },
);
