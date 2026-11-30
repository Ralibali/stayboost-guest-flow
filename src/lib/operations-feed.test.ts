import { describe, expect, it } from "vitest";
import {
  bookingReference,
  derivedDeliveries,
  feedTokenMatches,
  feedWindow,
  projectOperationsFeed,
  sirvoyReference,
  type FeedBookingRow,
} from "../../supabase/functions/_shared/operations-feed";

const UNIT = "00000000-0000-4000-8000-000000000021";
const BREAKFAST = "00000000-0000-4000-8000-000000000031";
const FIKA = "00000000-0000-4000-8000-000000000032";

const booking = (patch: Partial<FeedBookingRow> = {}): FeedBookingRow => ({
  id: "1f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f9",
  unit_id: UNIT,
  source: "direct",
  external_id: null,
  status: "confirmed",
  guest_name: "  Anna Gäst ",
  guest_email: "Anna@Example.TEST",
  guest_phone: "+46701234567",
  checkin_date: "2027-06-10",
  checkout_date: "2027-06-12",
  guests: 3,
  adults: 2,
  children_ages: [6],
  internal_notes: null,
  payment_status: "paid",
  payment_method: "stripe",
  payment_amount: 4990,
  quote_snapshot: { language: "en", grandTotal: 4990 },
  stay_status: "expected",
  created_at: "2026-11-29T00:00:00.000Z",
  updated_at: "2026-11-29T00:00:00.000Z",
  ...patch,
});

const project = (
  rows: FeedBookingRow[],
  extra: Partial<Parameters<typeof projectOperationsFeed>[0]> = {},
) =>
  projectOperationsFeed({
    property: { slug: "anlaggning-c96440", name: "Bergs Slussar Glamping" },
    window: { from: "2026-10-30", to: "2028-01-03" },
    generatedAt: "2026-11-29T01:00:00.000Z",
    units: [{ id: UNIT, name: "Sjöbrisretreatet", external_ref: "1" }],
    bookings: rows,
    purchases: [],
    addons: [],
    operations: [],
    ...extra,
  });

describe("operations feed", () => {
  it("keeps the Sirvoy booking number for every stay of a migrated booking", () => {
    const tentOne = booking({ source: "manual", external_id: "sirvoy-csv:Ab12-3:1" });
    const tentTwo = booking({
      id: "2f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f9",
      source: "manual",
      external_id: "sirvoy-csv:Ab12-3:2",
    });
    expect(sirvoyReference(tentOne)).toBe("Ab12-3");
    expect(bookingReference(tentOne)).toBe("Ab12-3");
    expect(bookingReference(tentTwo)).toBe("Ab12-3");
    expect(bookingReference(booking({ source: "sirvoy", external_id: "998877" }))).toBe("998877");
    expect(bookingReference(booking())).toBe("SB-1F2E3D4C5B");
    // Only a well-formed migration id is trusted as a Sirvoy number.
    expect(sirvoyReference(booking({ external_id: "sirvoy-csv:../x:1" }))).toBeNull();
    expect(sirvoyReference(booking({ source: "ical", external_id: "uid@airbnb" }))).toBeNull();
  });

  it("projects guests, payment, language and unit without guest page secrets", () => {
    const feed = project([booking()]);
    expect(feed.version).toBe(1);
    expect(feed.units).toEqual([{ id: UNIT, name: "Sjöbrisretreatet", externalRef: "1" }]);
    expect(feed.bookings).toHaveLength(1);
    const [stay] = feed.bookings;
    expect(stay).toMatchObject({
      reference: "SB-1F2E3D4C5B",
      status: "confirmed",
      unit: { externalRef: "1" },
      nights: 2,
      guests: 3,
      adults: 2,
      childrenAges: [6],
      guest: {
        name: "Anna Gäst",
        email: "anna@example.test",
        phone: "+46701234567",
        language: "en",
      },
      payment: { status: "paid", method: "stripe", amount: 4990 },
    });
    expect(JSON.stringify(feed)).not.toMatch(/guest_token|stripe_session|access_code/);
  });

  it("falls back to the guest count when no party is stored", () => {
    const [stay] = project([booking({ adults: null, children_ages: [], guests: 2 })]).bookings;
    expect(stay).toMatchObject({ guests: 2, adults: 2, childrenAges: [] });
  });

  it("uses the scheduled deliveries, including rescheduled and completed ones", () => {
    const [stay] = project([booking({ checkin_date: "2027-06-10", checkout_date: "2027-06-13" })], {
      purchases: [
        { booking_id: booking().id, addon_id: BREAKFAST, quantity: 2, unit_price: 209 },
        { booking_id: booking().id, addon_id: FIKA, quantity: 1, unit_price: 89 },
      ],
      addons: [
        {
          id: BREAKFAST,
          name: "Frukost",
          price_type: "per_night",
          fulfillment_type: "each_morning",
        },
        { id: FIKA, name: "Fikapåse", price_type: "per_stay", fulfillment_type: "arrival" },
      ],
      operations: [
        {
          booking_id: booking().id,
          kind: "addon",
          title: "Frukost",
          due_date: "2027-06-12",
          status: "pending",
          details: { addon_id: BREAKFAST, quantity: 2 },
        },
        {
          booking_id: booking().id,
          kind: "addon",
          title: "Frukost",
          due_date: "2027-06-11",
          status: "done",
          details: { addon_id: BREAKFAST, quantity: 2 },
        },
        {
          booking_id: booking().id,
          kind: "addon",
          title: "Frukost",
          due_date: "2027-06-13",
          status: "pending",
          details: { addon_id: BREAKFAST, quantity: 2 },
        },
        {
          booking_id: booking().id,
          kind: "cleaning",
          title: "Städning",
          due_date: "2027-06-13",
          status: "pending",
          details: {},
        },
      ],
    }).bookings;
    // Ordered by name in Swedish collation.
    expect(stay.addons).toEqual([
      {
        addonId: FIKA,
        name: "Fikapåse",
        quantity: 1,
        unitPrice: 89,
        priceType: "per_stay",
        fulfillmentType: "arrival",
        deliveries: [{ date: "2027-06-10", quantity: 1, done: false }],
      },
      {
        addonId: BREAKFAST,
        name: "Frukost",
        quantity: 2,
        unitPrice: 209,
        priceType: "per_night",
        fulfillmentType: "each_morning",
        deliveries: [
          { date: "2027-06-11", quantity: 2, done: true },
          { date: "2027-06-12", quantity: 2, done: false },
          { date: "2027-06-13", quantity: 2, done: false },
        ],
      },
    ]);
  });

  it("derives deliveries like the purchase trigger when no task exists", () => {
    expect(derivedDeliveries("each_morning", 3, "2027-06-10", "2027-06-12")).toEqual([
      { date: "2027-06-11", quantity: 3, done: false },
      { date: "2027-06-12", quantity: 3, done: false },
    ]);
    expect(derivedDeliveries("departure", 1, "2027-06-10", "2027-06-12")).toEqual([
      { date: "2027-06-12", quantity: 1, done: false },
    ]);
    expect(derivedDeliveries("arrival", 1, "2027-06-10", "2027-06-12")).toEqual([
      { date: "2027-06-10", quantity: 1, done: false },
    ]);
  });

  it("includes cancellations so consumers can release the tent", () => {
    const feed = project([
      booking({ status: "cancelled" }),
      booking({ id: "3f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f9", status: "draft" }),
    ]);
    expect(feed.bookings.map((stay) => stay.status)).toEqual(["cancelled"]);
  });

  it("bounds the requested window", () => {
    expect(feedWindow("2026-11-29", null, null)).toEqual({ from: "2026-10-30", to: "2028-01-03" });
    expect(feedWindow("2026-11-29", "2027-01-01", "2027-02-01")).toEqual({
      from: "2027-01-01",
      to: "2027-02-01",
    });
    expect(feedWindow("2026-11-29", "2027-02-01", "2027-01-01")).toBeNull();
    expect(feedWindow("2026-11-29", "2027-01-01", "2030-01-01")).toBeNull();
    expect(feedWindow("2026-11-29", "2027-13-01", null)).toBeNull();
  });

  it("accepts only the configured bearer token", async () => {
    const secret = "a".repeat(40);
    expect(await feedTokenMatches(`Bearer ${secret}`, secret)).toBe(true);
    expect(await feedTokenMatches(`bearer ${secret}`, ` ${secret} `)).toBe(true);
    expect(await feedTokenMatches(`Bearer ${"b".repeat(40)}`, secret)).toBe(false);
    expect(await feedTokenMatches(null, secret)).toBe(false);
    expect(await feedTokenMatches(`Bearer ${secret}`, "short")).toBe(false);
    expect(await feedTokenMatches("Bearer ", secret)).toBe(false);
  });
});
