/**
 * Plans a stay across all of a property's accommodations for the public
 * booking page. The guest picks dates once, for the whole property: which
 * dates can start or end a stay for their party, the lowest price per night,
 * and, for the chosen dates, what each accommodation costs or why it cannot be
 * booked, with its nearest free dates. Pure functions over the published
 * offer; the booking engine checks everything again when the guest books.
 */
import {
  partyIssue,
  partySize,
  quoteStay,
  type BookingParty,
  type StayQuote,
  type UnitPricing,
} from "../../supabase/functions/_shared/pricing";
import { rulesForUnit } from "../../supabase/functions/_shared/rate-rules";
import {
  addIsoDays,
  findAvailableStays,
  type SearchUnit,
  type StaySuggestion,
} from "./booking-search";

export type PlanUnit = SearchUnit;

export type PlanWindow = {
  /** First possible check-in: today at the property. */
  today: string;
  /** Last possible check-out. */
  through: string;
  /** Longest stay in nights; the booking engine never accepts more than 30. */
  maxNights: number;
};

/** Why an accommodation cannot be booked for the chosen dates. */
export type StayIssue =
  | { kind: "window" }
  | { kind: "too_long"; maxNights: number }
  | { kind: "booked" }
  | { kind: "closed" }
  | { kind: "no_arrival" }
  | { kind: "no_departure" }
  | { kind: "min_stay"; minStay: number };

export type OfferIssue =
  | StayIssue
  | { kind: "capacity"; maxGuests: number }
  | { kind: "party" }
  | { kind: "pricing" };

export type StayOffer<U extends PlanUnit = PlanUnit> =
  | { unit: U; available: true; quote: StayQuote }
  | {
      unit: U;
      available: false;
      issue: OfferIssue;
      /** The nearest stay of the same length this accommodation can take. */
      alternative: StaySuggestion | null;
    };

/** What a date in the calendar offers for the current step of choosing dates. */
export type CalendarDay = {
  iso: string;
  /** The guest can pick the date now. */
  selectable: boolean;
  /** Earliest departure if this date is chosen as the new arrival. */
  firstCheckout: string | null;
  /** Every open accommodation fitting the party is booked. */
  full: boolean;
  /** Lowest first-night price, or total for the stay when picking a check-out. */
  price: number | null;
  /**
   * Why a date that is not full cannot be picked: check-in or check-out is not
   * allowed that day, the stay would be shorter than required, the free nights
   * are too few for any stay to start, or a night on the way is taken.
   */
  hint: "closed" | "no_arrival" | "no_departure" | "min_stay" | "gap" | "unavailable" | null;
};

type UnitCalendar<U extends PlanUnit = PlanUnit> = {
  unit: U;
  pricing: UnitPricing;
  /** Night i (counted from today) is taken by a booking. */
  booked: Uint8Array;
  /** Night i is closed by a rule. */
  closed: Uint8Array;
  noArrival: Uint8Array;
  noDeparture: Uint8Array;
  /** Highest minimum stay set by a rule covering night i. */
  ruleMinStay: Uint16Array;
  /** Fewest nights a stay arriving on day i can have; 0 when it cannot start then. */
  shortestFrom: Uint16Array;
};

export type StayPlanner<U extends PlanUnit = PlanUnit> = {
  window: PlanWindow;
  /** Number of nights in the booking window; day `nights` is the last check-out. */
  nights: number;
  units: UnitCalendar<U>[];
};

export function unitPricing(unit: PlanUnit): UnitPricing {
  return {
    base_price: unit.basePrice,
    weekend_pct: unit.weekendPct,
    cleaning_fee: unit.cleaningFee,
    monthly_mult: (unit.monthlyMult ?? []).map(Number),
    party_pricing_enabled: unit.partyPricingEnabled,
    adult_prices: unit.adultPrices,
    child_price_per_night: unit.childPricePerNight,
    child_price_basis: unit.childPriceBasis,
    child_price_per_booking: unit.childPricePerBooking,
    child_free_through_age: unit.childFreeThroughAge,
    child_max_age: unit.childMaxAge,
  };
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Whole days from `from` to `to`; NaN for anything that is not a date. */
export function daysBetween(from: string, to: string): number {
  if (!ISO.test(from) || !ISO.test(to)) return Number.NaN;
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

/** The first day of the month `offset` months after the one `today` is in. */
export function calendarMonthStart(today: string, offset: number): string {
  const [year, month] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10);
}

/** Months from the one `from` is in to the one `to` is in. */
export function monthsBetween(from: string, to: string): number {
  const [fromYear, fromMonth] = from.split("-").map(Number);
  const [toYear, toMonth] = to.split("-").map(Number);
  return (toYear - fromYear) * 12 + toMonth - fromMonth;
}

function stayIssueAt(
  calendar: UnitCalendar,
  arrival: number,
  nights: number,
  planner: StayPlanner,
): StayIssue | null {
  if (arrival < 0 || nights < 1 || arrival + nights > planner.nights) return { kind: "window" };
  if (nights > planner.window.maxNights)
    return { kind: "too_long", maxNights: planner.window.maxNights };
  const end = arrival + nights;
  for (let night = arrival; night < end; night++)
    if (calendar.booked[night]) return { kind: "booked" };
  for (let night = arrival; night < end; night++)
    if (calendar.closed[night]) return { kind: "closed" };
  if (calendar.noArrival[arrival]) return { kind: "no_arrival" };
  if (calendar.noDeparture[end]) return { kind: "no_departure" };
  let minStay = Math.max(1, calendar.unit.minStay || 1);
  for (let night = arrival; night < end; night++)
    minStay = Math.max(minStay, calendar.ruleMinStay[night]);
  return nights < minStay ? { kind: "min_stay", minStay } : null;
}

/** Precomputes, per accommodation, what every night of the booking window allows. */
export function createStayPlanner<U extends PlanUnit>(
  units: U[],
  window: PlanWindow,
): StayPlanner<U> {
  const span = daysBetween(window.today, window.through);
  const nights = Number.isFinite(span) && span > 0 ? Math.min(span, 400) : 0;
  const planner: StayPlanner<U> = {
    window: { ...window, maxNights: Math.max(1, Math.min(30, window.maxNights)) },
    nights,
    units: [],
  };
  const clampIndex = (iso: string, fallback: number) => {
    const index = daysBetween(window.today, iso);
    return Number.isFinite(index) ? index : fallback;
  };
  for (const unit of units) {
    const calendar: UnitCalendar<U> = {
      unit,
      pricing: unitPricing(unit),
      booked: new Uint8Array(nights + 1),
      closed: new Uint8Array(nights + 1),
      noArrival: new Uint8Array(nights + 1),
      noDeparture: new Uint8Array(nights + 1),
      ruleMinStay: new Uint16Array(nights + 1),
      shortestFrom: new Uint16Array(nights + 1),
    };
    for (const range of unit.booked ?? []) {
      const from = Math.max(0, clampIndex(range.from, nights));
      const to = Math.min(nights, clampIndex(range.to, -1));
      for (let night = from; night < to; night++) calendar.booked[night] = 1;
    }
    for (const rule of rulesForUnit(unit.rateRules ?? [], unit.id)) {
      // Rules cover whole dates, both ends included.
      const from = Math.max(0, clampIndex(rule.date_from, nights + 1));
      const to = Math.min(nights, clampIndex(rule.date_to, -1));
      for (let day = from; day <= to; day++) {
        if (rule.kind === "closed") calendar.closed[day] = 1;
        else if (rule.kind === "no_arrival") calendar.noArrival[day] = 1;
        else if (rule.kind === "no_departure") calendar.noDeparture[day] = 1;
        else if (rule.kind === "min_stay" && rule.min_stay !== null)
          calendar.ruleMinStay[day] = Math.max(calendar.ruleMinStay[day], rule.min_stay);
      }
    }
    planner.units.push(calendar);
    for (let arrival = 0; arrival < nights; arrival++) {
      for (let length = 1; length <= planner.window.maxNights; length++) {
        const issue = stayIssueAt(calendar, arrival, length, planner);
        if (!issue) {
          calendar.shortestFrom[arrival] = length;
          break;
        }
        // Longer stays only add nights; a taken or closed night stays in the way.
        if (issue.kind !== "min_stay" && issue.kind !== "no_departure") break;
      }
    }
  }
  return planner;
}

/**
 * The party whose size and ages decide which accommodations fit. A child
 * whose age is not chosen yet counts as the youngest, so the calendar can
 * show availability while prices wait for the ages.
 */
function availabilityParty(party: BookingParty): BookingParty {
  return { adults: party.adults, childrenAges: party.childrenAges.map((age) => Math.max(0, age)) };
}

export function partyComplete(party: BookingParty): boolean {
  return party.childrenAges.every((age) => Number.isInteger(age) && age >= 0);
}

function fits(calendar: UnitCalendar, party: BookingParty): boolean {
  return !partyIssue(calendar.pricing, availabilityParty(party), calendar.unit.maxGuests);
}

/**
 * The calendar for one party. With no check-in chosen, dates that can start a
 * stay are selectable; once a check-in is chosen, dates after it that can end
 * that stay are, and earlier ones that can start a new stay stay selectable.
 */
export function planCalendar(
  planner: StayPlanner,
  party: BookingParty,
  checkin: string | null,
): { day: (iso: string) => CalendarDay; shortestFromCheckin: number | null } {
  const fitting = planner.units.filter((calendar) => fits(calendar, party));
  const pricesKnown = partyComplete(party);
  const arrival = checkin ? daysBetween(planner.window.today, checkin) : Number.NaN;
  const choosingCheckout = Number.isInteger(arrival) && arrival >= 0 && arrival < planner.nights;
  const shortestAt = (index: number) =>
    fitting.reduce<number | null>((best, calendar) => {
      const length = calendar.shortestFrom[index];
      return length > 0 && (best === null || length < best) ? length : best;
    }, null);
  const shortest = choosingCheckout ? shortestAt(arrival) : null;
  const cache = new Map<string, CalendarDay>();

  const day = (iso: string): CalendarDay => {
    const cached = cache.get(iso);
    if (cached) return cached;
    const index = daysBetween(planner.window.today, iso);
    const inWindow = Number.isInteger(index) && index >= 0 && index <= planner.nights;
    const freeTonight = inWindow
      ? fitting.filter(
          (calendar) =>
            index < planner.nights && !calendar.booked[index] && !calendar.closed[index],
        )
      : [];
    const noVacancy =
      inWindow && index < planner.nights && fitting.length > 0 && !freeTonight.length;
    const closed = noVacancy && fitting.every((calendar) => calendar.closed[index]);
    const minNights = inWindow && (!choosingCheckout || index < arrival) ? shortestAt(index) : null;
    const canStart = minNights !== null;

    let selectable = canStart;
    let hint: CalendarDay["hint"] = null;
    if (choosingCheckout && index > arrival) {
      const length = index - arrival;
      const issues = fitting.map((calendar) => stayIssueAt(calendar, arrival, length, planner));
      selectable = issues.some((issue) => issue === null);
      if (!selectable)
        hint =
          shortest !== null && length < shortest
            ? "min_stay"
            : issues.length > 0 && issues.every((issue) => issue?.kind === "no_departure")
              ? "no_departure"
              : "unavailable";
    } else if (choosingCheckout && index === arrival) {
      selectable = true;
    } else if (!canStart && freeTonight.length > 0) {
      hint = freeTonight.every((calendar) => calendar.noArrival[index]) ? "no_arrival" : "gap";
    }
    // A closure or booking on the departure night need not prevent check-out.
    if (!selectable && closed) hint = "closed";

    // Use the same quotation as checkout. One-off charges (e.g. children per
    // booking) belong in the first-night preview, but only once in the total.
    let price: number | null = null;
    if (pricesKnown) {
      if (choosingCheckout && checkin) {
        if (selectable && index > arrival) price = cheapestStay(planner, party, checkin, iso);
      } else if (freeTonight.length) {
        const nextDay = addIsoDays(iso, 1);
        for (const calendar of freeTonight) {
          if (canStart && !calendar.shortestFrom[index]) continue;
          const quote = quoteFor(calendar, party, iso, nextDay);
          if (quote && (price === null || quote.total < price)) price = quote.total;
        }
      }
    }
    const result: CalendarDay = {
      iso,
      selectable: inWindow && selectable,
      firstCheckout: minNights ? addIsoDays(iso, minNights) : null,
      full: !selectable && noVacancy && !closed,
      price,
      hint: inWindow ? hint : null,
    };
    cache.set(iso, result);
    return result;
  };
  return { day, shortestFromCheckin: shortest };
}

/** True when at least one accommodation for the party can take the stay. */
export function stayAvailable(
  planner: StayPlanner,
  party: BookingParty,
  checkin: string,
  checkout: string,
): boolean {
  const arrival = daysBetween(planner.window.today, checkin);
  const nights = daysBetween(checkin, checkout);
  if (!Number.isInteger(arrival) || !Number.isInteger(nights)) return false;
  return planner.units.some(
    (calendar) => fits(calendar, party) && !stayIssueAt(calendar, arrival, nights, planner),
  );
}

/** Every accommodation for the chosen stay: its price, or why not and when instead. */
export function stayOffers<U extends PlanUnit>(
  planner: StayPlanner<U>,
  party: BookingParty,
  checkin: string,
  checkout: string,
): StayOffer<U>[] {
  const arrival = daysBetween(planner.window.today, checkin);
  const nights = daysBetween(checkin, checkout);
  return planner.units.map((calendar): StayOffer<U> => {
    const { unit, pricing } = calendar;
    const partyProblem = partyIssue(pricing, party, unit.maxGuests);
    if (partyProblem === "capacity_exceeded")
      return {
        unit,
        available: false,
        issue: { kind: "capacity", maxGuests: unit.maxGuests },
        alternative: null,
      };
    if (partyProblem)
      return {
        unit,
        available: false,
        issue: { kind: partyProblem === "invalid_party" ? "party" : "pricing" },
        alternative: null,
      };
    const issue =
      Number.isInteger(arrival) && Number.isInteger(nights)
        ? stayIssueAt(calendar, arrival, nights, planner)
        : ({ kind: "window" } as const);
    const quote = issue ? null : quoteFor(calendar, party, checkin, checkout);
    if (quote) return { unit, available: true, quote };
    return {
      unit,
      available: false,
      issue: issue ?? { kind: "pricing" },
      alternative: issue ? alternativeStay(planner, calendar, party, checkin, nights, issue) : null,
    };
  });
}

function quoteFor(
  calendar: UnitCalendar,
  party: BookingParty,
  checkin: string,
  checkout: string,
): StayQuote | null {
  try {
    const quote = quoteStay(calendar.pricing, checkin, checkout, {
      rules: calendar.unit.rateRules ?? [],
      unitId: calendar.unit.id,
      ...(calendar.unit.partyPricingEnabled ? { party } : {}),
    });
    return Number.isFinite(quote.total) && quote.total >= 0 ? quote : null;
  } catch {
    return null;
  }
}

function alternativeStay(
  planner: StayPlanner,
  calendar: UnitCalendar,
  party: BookingParty,
  checkin: string,
  nights: number,
  issue: StayIssue,
): StaySuggestion | null {
  // A stay that is too short is offered with the nights it requires, from the
  // same check-in when possible; otherwise the nearest dates of the same length.
  const length = issue.kind === "min_stay" ? issue.minStay : nights;
  if (!Number.isInteger(length) || length < 1 || length > planner.window.maxNights) return null;
  const found = findAvailableStays([calendar.unit], {
    checkin,
    nights: length,
    guests: partySize(party),
    party,
    today: planner.window.today,
    availableThrough: planner.window.through,
    maxStay: planner.window.maxNights,
    bookingEnabled: true,
  });
  return found.exact[0] ?? found.nearby[0] ?? null;
}

/** The lowest total for the stay, without looking for other dates. */
export function cheapestStay(
  planner: StayPlanner,
  party: BookingParty,
  checkin: string,
  checkout: string,
): number | null {
  const arrival = daysBetween(planner.window.today, checkin);
  const nights = daysBetween(checkin, checkout);
  if (!Number.isInteger(arrival) || !Number.isInteger(nights)) return null;
  let lowest: number | null = null;
  for (const calendar of planner.units) {
    if (partyIssue(calendar.pricing, party, calendar.unit.maxGuests)) continue;
    if (stayIssueAt(calendar, arrival, nights, planner)) continue;
    const quote = quoteFor(calendar, party, checkin, checkout);
    if (quote && (lowest === null || quote.total < lowest)) lowest = quote.total;
  }
  return lowest;
}

/** The lowest total among the accommodations that can take the stay. */
export function lowestTotal(offers: StayOffer<PlanUnit>[]): number | null {
  return offers.reduce<number | null>(
    (lowest, offer) =>
      offer.available && (lowest === null || offer.quote.total < lowest)
        ? offer.quote.total
        : lowest,
    null,
  );
}
