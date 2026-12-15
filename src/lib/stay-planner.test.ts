import { describe, expect, it } from "vitest";
import {
  cheapestStay,
  createStayPlanner,
  daysBetween,
  lowestTotal,
  partyComplete,
  planCalendar,
  stayAvailable,
  stayOffers,
  type PlanUnit,
  type PlanWindow,
} from "./stay-planner";
import type { RateRule } from "../../supabase/functions/_shared/rate-rules";

const window: PlanWindow = { today: "2027-06-01", through: "2027-08-31", maxNights: 14 };
const two = { adults: 2, childrenAges: [] };
const four = { adults: 4, childrenAges: [] };

const tent = (id: string, patch: Partial<PlanUnit> = {}): PlanUnit => ({
  id,
  name: `Tält ${id}`,
  maxGuests: 2,
  minStay: 1,
  basePrice: 1000,
  weekendPct: 0,
  cleaningFee: 0,
  monthlyMult: [],
  booked: [],
  rateRules: [],
  ...patch,
});

const rule = (
  kind: RateRule["kind"],
  from: string,
  to: string,
  patch: Partial<RateRule> = {},
): RateRule => ({
  id: `${kind}-${from}`,
  unit_id: null,
  kind,
  date_from: from,
  date_to: to,
  active: true,
  fixed_price: null,
  pct_delta: null,
  min_stay: null,
  priority: 1,
  ...patch,
});

describe("one calendar for every accommodation", () => {
  it("counts whole days between dates", () => {
    expect(daysBetween("2027-06-01", "2027-06-04")).toBe(3);
    expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2);
    expect(daysBetween("2027-06-01", "juni")).toBeNaN();
  });

  it("keeps a date open while any accommodation is free and shows the lowest price", () => {
    const planner = createStayPlanner(
      [
        tent("a", { booked: [{ from: "2027-06-10", to: "2027-06-12" }] }),
        tent("b", { basePrice: 1400, booked: [{ from: "2027-06-11", to: "2027-06-13" }] }),
      ],
      window,
    );
    const { day } = planCalendar(planner, two, null);
    expect(day("2027-06-09")).toMatchObject({ selectable: true, full: false, price: 1000 });
    // Only the dearer tent is free the night of the 10th.
    expect(day("2027-06-10")).toMatchObject({ selectable: true, full: false, price: 1400 });
    expect(day("2027-06-11")).toMatchObject({ selectable: false, full: true, price: null });
    expect(day("2027-06-12")).toMatchObject({ selectable: true, price: 1000 });
  });

  it("distinguishes winter closures, full nights and a party that fits no tent", () => {
    const winter = rule("closed", "2026-09-30", "2027-05-30");
    const planner = createStayPlanner(
      [
        tent("a", { rateRules: [winter, rule("closed", "2027-06-02", "2027-06-02")] }),
        tent("b", { rateRules: [winter], booked: [{ from: "2027-06-02", to: "2027-06-03" }] }),
      ],
      { ...window, today: "2026-12-15" },
    );
    const { day } = planCalendar(planner, two, null);
    expect(day("2027-05-30")).toMatchObject({
      selectable: false,
      full: false,
      hint: "closed",
      price: null,
    });
    expect(day("2027-05-31")).toMatchObject({ selectable: true, full: false, hint: null });
    expect(day("2027-06-02")).toMatchObject({ selectable: false, full: true });
    expect(planCalendar(planner, four, null).day("2027-06-01")).toMatchObject({
      selectable: false,
      full: false,
      price: null,
    });
  });

  it("can check out on the first closed night unless departures are also blocked", () => {
    const closure = rule("closed", "2027-06-05", "2027-06-30");
    const departing = (rules: RateRule[]) =>
      planCalendar(
        createStayPlanner([tent("a", { rateRules: rules })], window),
        two,
        "2027-06-03",
      ).day("2027-06-05");
    expect(departing([closure])).toMatchObject({
      selectable: true,
      full: false,
      hint: null,
      price: 2000,
    });
    expect(departing([closure, rule("no_departure", "2027-06-05", "2027-06-05")])).toMatchObject({
      selectable: false,
      full: false,
      price: null,
    });
  });

  it("counts a child surcharge once in both the first-night preview and check-out totals", () => {
    const family = tent("family", {
      maxGuests: 4,
      partyPricingEnabled: true,
      adultPrices: [700, 1295, 2195, 2795],
      childPriceBasis: "per_booking",
      childPricePerBooking: 329,
      childFreeThroughAge: 3,
      childMaxAge: 12,
      rateRules: [
        rule("price_override", "2027-05-01", "2027-09-29", {
          adult_prices: [995, 1995, 2895, 3495],
        }),
      ],
    });
    const planner = createStayPlanner([family], window);
    const adultsWithChildren = { adults: 2, childrenAges: [4, 12] };
    const arrival = "2027-06-10";
    expect(planCalendar(planner, two, null).day(arrival).price).toBe(1995);
    expect(planCalendar(planner, adultsWithChildren, null).day(arrival).price).toBe(2653);
    const { day } = planCalendar(planner, adultsWithChildren, arrival);
    expect(day(arrival).price).toBeNull();
    expect(day("2027-06-11").price).toBe(2653);
    expect(day("2027-06-12").price).toBe(4648);
    expect(day("2027-06-25").price).toBeNull();
    expect(
      planCalendar(planner, { adults: 2, childrenAges: [3, 4] }, null).day(arrival).price,
    ).toBe(2324);
  });

  it("does not use a cheaper tent in a quote if it cannot take the arrival or full stay", () => {
    const planner = createStayPlanner(
      [
        tent("blocked", {
          basePrice: 500,
          rateRules: [rule("no_arrival", "2027-06-10", "2027-06-10")],
        }),
        tent("one-night", { booked: [{ from: "2027-06-11", to: "2027-06-13" }] }),
        tent("free", { basePrice: 1600, cleaningFee: 250 }),
      ],
      window,
    );
    expect(planCalendar(planner, two, null).day("2027-06-10").price).toBe(1000);
    const { day } = planCalendar(planner, two, "2027-06-10");
    expect(day("2027-06-11").price).toBe(1000);
    expect(day("2027-06-12").price).toBe(3450);
  });

  it("leaves out accommodations the party does not fit in", () => {
    const planner = createStayPlanner(
      [
        tent("small"),
        tent("family", { maxGuests: 4, booked: [{ from: "2027-06-10", to: "2027-06-11" }] }),
      ],
      window,
    );
    expect(planCalendar(planner, two, null).day("2027-06-10").selectable).toBe(true);
    expect(planCalendar(planner, four, null).day("2027-06-10")).toMatchObject({
      selectable: false,
      full: true,
    });
  });

  it("never offers past dates or dates outside the booking window", () => {
    const planner = createStayPlanner([tent("a")], window);
    const { day } = planCalendar(planner, two, null);
    expect(day("2027-05-31")).toMatchObject({ selectable: false, full: false, price: null });
    // The last check-out date cannot start a stay.
    expect(day("2027-08-31").selectable).toBe(false);
    expect(day("2027-08-30").selectable).toBe(true);
    expect(day("2027-09-01").selectable).toBe(false);
  });

  it("explains dates that are free but cannot start a stay", () => {
    const planner = createStayPlanner(
      [
        tent("a", {
          minStay: 2,
          booked: [{ from: "2027-06-11", to: "2027-06-12" }],
          rateRules: [rule("no_arrival", "2027-06-05", "2027-06-05")],
        }),
      ],
      window,
    );
    const { day } = planCalendar(planner, two, null);
    expect(day("2027-06-05")).toMatchObject({ selectable: false, hint: "no_arrival", price: 1000 });
    // One free night before a booking is too short for a two-night minimum.
    expect(day("2027-06-10")).toMatchObject({ selectable: false, full: false, hint: "gap" });
  });

  it("after a check-in, offers only check-outs that make a bookable stay", () => {
    const planner = createStayPlanner(
      [
        tent("a", {
          booked: [{ from: "2027-06-14", to: "2027-06-16" }],
          rateRules: [
            rule("min_stay", "2027-06-10", "2027-06-10", { min_stay: 2 }),
            rule("no_departure", "2027-06-13", "2027-06-13"),
          ],
        }),
      ],
      window,
    );
    const calendar = planCalendar(planner, two, "2027-06-10");
    expect(calendar.shortestFromCheckin).toBe(2);
    expect(calendar.day("2027-06-10").selectable).toBe(true);
    expect(calendar.day("2027-06-11")).toMatchObject({ selectable: false, hint: "min_stay" });
    expect(calendar.day("2027-06-12").selectable).toBe(true);
    expect(calendar.day("2027-06-13")).toMatchObject({ selectable: false, hint: "no_departure" });
    expect(calendar.day("2027-06-14").selectable).toBe(true);
    expect(calendar.day("2027-06-15")).toMatchObject({ selectable: false, hint: "unavailable" });
    // An earlier date can start a new stay instead.
    expect(calendar.day("2027-06-08").selectable).toBe(true);
  });

  it("uses whichever accommodation can take the whole stay", () => {
    const planner = createStayPlanner(
      [
        tent("a", { booked: [{ from: "2027-06-12", to: "2027-06-13" }] }),
        tent("b", { booked: [{ from: "2027-06-10", to: "2027-06-11" }] }),
      ],
      window,
    );
    // Neither tent is free 10–13 June, although every night has a free tent.
    expect(planCalendar(planner, two, "2027-06-10").day("2027-06-13").selectable).toBe(false);
    expect(planCalendar(planner, two, "2027-06-10").day("2027-06-12").selectable).toBe(true);
    expect(stayAvailable(planner, two, "2027-06-10", "2027-06-12")).toBe(true);
    expect(stayAvailable(planner, two, "2027-06-10", "2027-06-13")).toBe(false);
  });

  it("keeps the longest stay within the property's limit", () => {
    const planner = createStayPlanner([tent("a")], { ...window, maxNights: 3 });
    const { day } = planCalendar(planner, two, "2027-06-10");
    expect(day("2027-06-13").selectable).toBe(true);
    expect(day("2027-06-14").selectable).toBe(false);
  });

  it("shows availability before children's ages are chosen, and prices after", () => {
    const family = tent("family", {
      maxGuests: 4,
      partyPricingEnabled: true,
      adultPrices: [900, 1200, 1500, 1800],
      childPriceBasis: "per_night",
      childPricePerNight: 150,
      childFreeThroughAge: 3,
      childMaxAge: 12,
    });
    const planner = createStayPlanner([family], window);
    const unknownAge = { adults: 2, childrenAges: [-1] };
    expect(partyComplete(unknownAge)).toBe(false);
    expect(planCalendar(planner, unknownAge, null).day("2027-06-10")).toMatchObject({
      selectable: true,
      price: null,
    });
    expect(
      planCalendar(planner, { adults: 2, childrenAges: [8] }, null).day("2027-06-10").price,
    ).toBe(1350);
    expect(
      planCalendar(planner, { adults: 2, childrenAges: [2] }, null).day("2027-06-10").price,
    ).toBe(1200);
  });
});

describe("accommodations for the chosen dates", () => {
  it("prices every free accommodation for the whole stay", () => {
    const planner = createStayPlanner(
      [tent("a", { cleaningFee: 300 }), tent("b", { basePrice: 1500 })],
      window,
    );
    const offers = stayOffers(planner, two, "2027-06-10", "2027-06-13");
    expect(offers.map((offer) => offer.available && offer.quote.total)).toEqual([3300, 4500]);
    expect(lowestTotal(offers)).toBe(3300);
    expect(cheapestStay(planner, two, "2027-06-10", "2027-06-13")).toBe(3300);
  });

  it("says why an accommodation is unavailable and offers its nearest free dates", () => {
    const planner = createStayPlanner(
      [
        tent("a"),
        tent("taken", { booked: [{ from: "2027-06-10", to: "2027-06-12" }] }),
        tent("family", { maxGuests: 2 }),
      ],
      window,
    );
    const [, taken] = stayOffers(planner, two, "2027-06-10", "2027-06-12");
    expect(taken).toMatchObject({
      available: false,
      issue: { kind: "booked" },
      alternative: { checkin: "2027-06-12", checkout: "2027-06-14", nights: 2, total: 2000 },
    });
    const [, , family] = stayOffers(
      planner,
      { adults: 3, childrenAges: [] },
      "2027-06-10",
      "2027-06-12",
    );
    expect(family).toMatchObject({
      available: false,
      issue: { kind: "capacity", maxGuests: 2 },
      alternative: null,
    });
  });

  it("offers the nights an accommodation requires from the same check-in", () => {
    const planner = createStayPlanner([tent("a"), tent("long", { minStay: 3 })], window);
    const [, long] = stayOffers(planner, two, "2027-06-10", "2027-06-12");
    expect(long).toMatchObject({
      available: false,
      issue: { kind: "min_stay", minStay: 3 },
      alternative: { checkin: "2027-06-10", checkout: "2027-06-13", nights: 3, total: 3000 },
    });
  });

  it("reports rules that stop a stay on the chosen dates", () => {
    const planner = createStayPlanner(
      [
        tent("closed", { rateRules: [rule("closed", "2027-06-11", "2027-06-11")] }),
        tent("arrival", { rateRules: [rule("no_arrival", "2027-06-10", "2027-06-10")] }),
        tent("departure", { rateRules: [rule("no_departure", "2027-06-12", "2027-06-12")] }),
      ],
      window,
    );
    expect(
      stayOffers(planner, two, "2027-06-10", "2027-06-12").map(
        (offer) => !offer.available && offer.issue.kind,
      ),
    ).toEqual(["closed", "no_arrival", "no_departure"]);
  });

  it("quotes party prices for the chosen party and never for a party without ages", () => {
    const family = tent("family", {
      maxGuests: 4,
      partyPricingEnabled: true,
      adultPrices: [900, 1200, 1500, 1800],
      childPriceBasis: "per_booking",
      childPricePerBooking: 329,
      childFreeThroughAge: 3,
      childMaxAge: 12,
    });
    const planner = createStayPlanner([family], window);
    const [offer] = stayOffers(
      planner,
      { adults: 2, childrenAges: [5] },
      "2027-06-10",
      "2027-06-12",
    );
    expect(offer.available && offer.quote.total).toBe(2729);
    const [unknown] = stayOffers(
      planner,
      { adults: 2, childrenAges: [-1] },
      "2027-06-10",
      "2027-06-12",
    );
    expect(unknown).toMatchObject({ available: false, issue: { kind: "party" } });
  });
});
