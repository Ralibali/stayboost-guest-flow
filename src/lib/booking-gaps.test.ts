import { describe, expect, it } from "vitest";
import { bookingGapLink, findBookingGaps, readSharedStay } from "./booking-gaps";
import type { EngineData, EngineUnit } from "./booking-offer";
import type { RateRule } from "../../supabase/functions/_shared/rate-rules";

const unit: EngineUnit = {
  id: "tent",
  name: "Tält & sjö",
  description: null,
  imageUrl: null,
  maxGuests: 4,
  minStay: 1,
  basePrice: 1000,
  weekendPct: 0,
  cleaningFee: 200,
  monthlyMult: [],
  amenities: [],
  bedDescription: null,
  sizeSqm: null,
  rateRules: [],
  booked: [
    { from: "2027-06-01", to: "2027-06-04" },
    { from: "2027-06-08", to: "2027-06-10" },
  ],
};
const data: EngineData = {
  property: {
    name: "Viken",
    slug: "viken",
    contactEmail: null,
    bookingEnabled: true,
    maxStay: 30,
    availableThrough: "2028-05-01",
    checkinTime: "15:00",
    checkoutTime: "11:00",
    swishNumber: null,
    stripeAvailable: true,
  },
  units: [unit],
  addons: [],
};
const search = { from: "2027-06-01", to: "2027-07-01", today: "2027-06-01", adults: 2 };
const withUnit = (patch: Partial<EngineUnit>) => ({ ...data, units: [{ ...unit, ...patch }] });
const rule = (kind: RateRule["kind"], from: string, to = from): RateRule => ({
  id: kind,
  unit_id: null,
  kind,
  date_from: from,
  date_to: to,
  active: true,
  fixed_price: null,
  pct_delta: null,
  min_stay: null,
  priority: 1,
});

describe("shareable booking gaps", () => {
  it("finds only a bounded gap, including cleaning in its actual quote", () => {
    expect(findBookingGaps(data, search)).toEqual([
      {
        unitId: "tent",
        name: unit.name,
        checkin: "2027-06-04",
        checkout: "2027-06-08",
        nights: 4,
        total: 4200,
        adults: 2,
      },
    ]);
    expect(findBookingGaps(withUnit({ booked: [unit.booked[0]] }), search)).toEqual([]);
  });
  it("merges overlapping and touching bookings before looking for a gap", () => {
    const booked = [
      ...unit.booked,
      { from: "2027-06-02", to: "2027-06-05" },
      { from: "2027-06-05", to: "2027-06-06" },
    ].reverse();
    expect(findBookingGaps(withUnit({ booked }), search)[0]).toMatchObject({
      checkin: "2027-06-06",
      nights: 2,
      total: 2200,
    });
  });
  it.each(["2027-02-30", "not-a-date"])(
    "does not infer gaps from invalid booked date %s",
    (from) => {
      expect(
        findBookingGaps(withUnit({ booked: [...unit.booked, { from, to: "2027-06-07" }] }), search),
      ).toEqual([]);
    },
  );
  it("keeps full stays within the requested period and max stay", () => {
    expect(
      findBookingGaps(data, { ...search, from: "2027-06-05", to: "2027-06-07" })[0],
    ).toMatchObject({ checkin: "2027-06-05", checkout: "2027-06-07" });
    expect(
      findBookingGaps({ ...data, property: { ...data.property, maxStay: 2 } }, search)[0],
    ).toMatchObject({ checkin: "2027-06-04", nights: 2 });
  });
  it("honors minimum stays and capacity", () => {
    expect(findBookingGaps(withUnit({ minStay: 5 }), search)).toEqual([]);
    expect(findBookingGaps(withUnit({ maxGuests: 1 }), search)).toEqual([]);
    expect(
      findBookingGaps(
        withUnit({ rateRules: [{ ...rule("min_stay", "2027-06-04", "2027-06-07"), min_stay: 5 }] }),
        search,
      ),
    ).toEqual([]);
  });
  it("uses date rules, choosing the longest valid portion and earliest arrival on a tie", () => {
    expect(
      findBookingGaps(withUnit({ rateRules: [rule("closed", "2027-06-05")] }), search)[0],
    ).toMatchObject({ checkin: "2027-06-06", nights: 2 });
    expect(
      findBookingGaps(withUnit({ rateRules: [rule("no_arrival", "2027-06-04")] }), search)[0],
    ).toMatchObject({ checkin: "2027-06-05", nights: 3 });
    expect(
      findBookingGaps(withUnit({ rateRules: [rule("no_departure", "2027-06-08")] }), search)[0],
    ).toMatchObject({ checkout: "2027-06-07", nights: 3 });
  });
  it("uses the same pricing as checkout for rules and adult counts", () => {
    expect(
      findBookingGaps(
        withUnit({
          rateRules: [{ ...rule("price_override", "2027-06-04", "2027-06-07"), fixed_price: 1500 }],
        }),
        search,
      )[0].total,
    ).toBe(6200);
    expect(
      findBookingGaps(
        withUnit({
          partyPricingEnabled: true,
          adultPrices: [600, 900, 1200, 1500],
          childPricePerNight: 0,
        }),
        search,
      )[0].total,
    ).toBe(3800);
  });
  it("rejects paused booking, unknown windows, past dates and invalid parties", () => {
    expect(
      findBookingGaps({ ...data, property: { ...data.property, bookingEnabled: false } }, search),
    ).toEqual([]);
    expect(
      findBookingGaps(
        { ...data, property: { ...data.property, availableThrough: undefined } },
        search,
      ),
    ).toEqual([]);
    for (const patch of [
      { from: "2027-05-31" },
      { to: "2029-01-01" },
      { to: search.from },
      { adults: 0 },
      { adults: 1.5 },
      { from: "2027-02-30" },
    ])
      expect(findBookingGaps(data, { ...search, ...patch })).toEqual([]);
  });
  it("builds a canonical link with only public selections and no fixed price", () => {
    const [gap] = findBookingGaps(data, search);
    const url = new URL(bookingGapLink("viken & skog", gap));
    expect(url.origin).toBe("https://stayboost.se");
    expect(url.pathname).toBe("/boka/viken%20%26%20skog");
    expect([...url.searchParams.keys()]).toEqual(["stay", "unit", "checkin", "checkout", "adults"]);
    expect(readSharedStay(url.search, data, search.today)).toEqual({
      unitId: unit.id,
      checkin: gap.checkin,
      checkout: gap.checkout,
      party: { adults: 2, childrenAges: [] },
    });
  });
  it("allows fresh availability to show a now-booked stay but rejects expired, removed or malformed selections", () => {
    const [gap] = findBookingGaps(data, search);
    const query = new URL(bookingGapLink("viken", gap)).search;
    expect(
      readSharedStay(
        query,
        withUnit({ booked: [{ from: gap.checkin, to: gap.checkout }] }),
        search.today,
      ),
    ).not.toBeNull();
    expect(readSharedStay(query, data, "2027-07-01")).toBeNull();
    expect(readSharedStay(query, { ...data, units: [] }, search.today)).toBeNull();
    for (const suffix of ["&adults=3", "&payment=paid", "&checkin=2027-06-04"])
      expect(readSharedStay(query + suffix, data, search.today)).toBeNull();
    expect(readSharedStay(query.replace("adults=2", "adults=99"), data, search.today)).toBeNull();
    expect(
      readSharedStay(query.replace("2027-06-04", "2027-02-30"), data, search.today),
    ).toBeNull();
  });
});
