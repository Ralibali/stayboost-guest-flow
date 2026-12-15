import type { EngineData } from "./booking-offer";
import { addIsoDays, type StaySuggestion } from "./booking-search";
import { cheapestStay, createStayPlanner, daysBetween } from "./stay-planner";
import { canonicalUrl } from "./site-url";

export type BookingGap = StaySuggestion & { adults: number };
export type GapSearch = { from: string; to: string; adults: number; today: string };

const validDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && addIsoDays(day, 0) === day;

/** One longest bookable stay in each gap bounded by two bookings. Never infer open ends. */
export function findBookingGaps(data: EngineData, search: GapSearch): BookingGap[] {
  const through = data.property.availableThrough;
  if (
    !data.property.bookingEnabled ||
    !through ||
    ![search.from, search.to, search.today, through].every(validDay) ||
    search.from < search.today ||
    search.to > through ||
    search.to <= search.from ||
    daysBetween(search.from, search.to) > 366 ||
    !Number.isInteger(search.adults) ||
    search.adults < 1 ||
    search.adults > 99 ||
    !Number.isInteger(data.property.maxStay) ||
    data.property.maxStay < 1
  )
    return [];

  const results: BookingGap[] = [];
  for (const unit of data.units) {
    if (
      unit.maxGuests < search.adults ||
      unit.booked.some(
        (range) => !validDay(range.from) || !validDay(range.to) || range.to <= range.from,
      )
    )
      continue;
    const merged: { from: string; to: string }[] = [];
    for (const range of [...unit.booked].sort((a, b) => a.from.localeCompare(b.from))) {
      const previous = merged.at(-1);
      if (previous && range.from <= previous.to)
        previous.to = previous.to > range.to ? previous.to : range.to;
      else merged.push({ ...range });
    }
    const planner = createStayPlanner([unit], {
      today: search.from,
      through: search.to,
      maxNights: data.property.maxStay,
    });
    const party = { adults: search.adults, childrenAges: [] };
    for (let i = 1; i < merged.length; i++) {
      const from = merged[i - 1].to > search.from ? merged[i - 1].to : search.from;
      const to = merged[i].from < search.to ? merged[i].from : search.to;
      const availableNights = daysBetween(from, to);
      if (availableNights < 1) continue;
      let found: BookingGap | null = null;
      // Longest valid stay first, then earliest arrival. Rules may close only part of a gap.
      for (
        let nights = Math.min(availableNights, planner.window.maxNights);
        nights >= 1 && !found;
        nights--
      ) {
        for (let offset = 0; offset + nights <= availableNights; offset++) {
          const checkin = addIsoDays(from, offset);
          const checkout = addIsoDays(checkin, nights);
          const total = cheapestStay(planner, party, checkin, checkout);
          if (total !== null) {
            found = {
              unitId: unit.id,
              name: unit.name,
              checkin,
              checkout,
              nights,
              total,
              adults: search.adults,
            };
            break;
          }
        }
      }
      if (found) results.push(found);
    }
  }
  return results.sort((a, b) => a.checkin.localeCompare(b.checkin) || a.name.localeCompare(b.name));
}

/** Only public choices enter this link. Price and availability always come from a fresh offer. */
export function bookingGapLink(slug: string, stay: BookingGap): string {
  const url = new URL(canonicalUrl(`/boka/${encodeURIComponent(slug)}`));
  for (const [key, value] of Object.entries({
    stay: "1",
    unit: stay.unitId,
    checkin: stay.checkin,
    checkout: stay.checkout,
    adults: String(stay.adults),
  }))
    url.searchParams.set(key, value);
  return url.href;
}

export function readSharedStay(search: string, data: EngineData, today: string) {
  const query = new URLSearchParams(search);
  if (query.get("stay") !== "1" || query.has("payment")) return null;
  if (
    ["stay", "unit", "checkin", "checkout", "adults"].some((key) => query.getAll(key).length !== 1)
  )
    return null;
  const unitId = query.get("unit")!;
  const unit = data.units.find((candidate) => candidate.id === unitId);
  const checkin = query.get("checkin")!;
  const checkout = query.get("checkout")!;
  const adultsText = query.get("adults")!;
  const adults = Number(adultsText);
  if (
    !unit ||
    !data.property.bookingEnabled ||
    !data.property.availableThrough ||
    !validDay(checkin) ||
    !validDay(checkout) ||
    checkin < today ||
    checkout > data.property.availableThrough ||
    daysBetween(checkin, checkout) < 1 ||
    daysBetween(checkin, checkout) > Math.min(30, data.property.maxStay) ||
    !/^[1-9]\d?$/.test(adultsText) ||
    adults > unit.maxGuests
  )
    return null;
  return { unitId, checkin, checkout, party: { adults, childrenAges: [] as number[] } };
}
