import { stockholmDay } from "../../supabase/functions/_shared/guest-stay";
import { bookingGapLink } from "./booking-gaps";
import { BookingOfferError, fetchBookingOffer } from "./booking-offer";
import { addIsoDays, findAvailableStays, type StaySuggestion } from "./booking-search";
import { daysBetween } from "./stay-planner";
import { SUPABASE_URL } from "./supabase-config";

export const STAY_SEARCH_PATH = "/api/stays";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex",
  "X-Content-Type-Options": "nosniff",
  Link: '</stays.openapi.json>; rel="service-desc"; type="application/json"',
};
const failure = (status: number, error: string) => Response.json({ error }, { status, headers });

const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && addIsoDays(value, 0) === value;

function parseSearch(params: URLSearchParams) {
  // Reject duplicates and unsupported fields (especially children and extras)
  // instead of silently understating the price for a different request.
  if (params.size !== 4) return null;
  const slug = params.get("slug") ?? "";
  const checkin = params.get("checkin") ?? "";
  const checkout = params.get("checkout") ?? "";
  const adults = params.get("adults") ?? "";
  if (
    slug.length > 100 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
    !isDay(checkin) ||
    !isDay(checkout) ||
    checkout <= checkin ||
    !/^(?:[1-9]|1\d|20)$/.test(adults)
  )
    return null;
  return {
    slug,
    checkin,
    checkout,
    adults: Number(adults),
    nights: daysBetween(checkin, checkout),
  };
}

/** Request a public offer. Never forward a guest's headers, body or credentials. */
export async function staySearchResponse(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "GET") {
    return Response.json(
      { error: "method_not_allowed" },
      {
        status: 405,
        headers: { ...headers, Allow: "GET, OPTIONS" },
      },
    );
  }

  const search = parseSearch(new URL(request.url).searchParams);
  if (!search) return failure(400, "invalid_search");
  const { slug, checkin, checkout, adults, nights } = search;
  if (checkin < stockholmDay() || nights > 30) return failure(422, "outside_booking_window");

  try {
    const { property, units } = await fetchBookingOffer(SUPABASE_URL, slug, request.signal);
    if (property.slug !== slug) return failure(503, "offer_unavailable");
    if (!property.bookingEnabled) return failure(409, "booking_paused");

    const { availableThrough, maxStay } = property;
    if (
      !availableThrough ||
      !isDay(availableThrough) ||
      !Number.isInteger(maxStay) ||
      units.some(
        (unit) =>
          unit.booked.some(({ from, to }) => !isDay(from) || !isDay(to) || to <= from) ||
          !Array.isArray(unit.rateRules) ||
          unit.rateRules.some(
            (rule) =>
              !isDay(rule.date_from) || !isDay(rule.date_to) || rule.date_to < rule.date_from,
          ),
      )
    )
      return failure(503, "offer_unavailable");

    const checkedAt = new Date();
    const today = stockholmDay(checkedAt);
    if (checkin < today || checkout > availableThrough || nights > maxStay)
      return failure(422, "outside_booking_window");

    const { exact, nearby } = findAvailableStays(units, {
      today,
      checkin,
      nights,
      guests: adults,
      availableThrough,
      maxStay,
      bookingEnabled: property.bookingEnabled,
    });
    // The guest page reloads the offer. Its URL contains neither price nor a hold.
    const withLink = (stay: StaySuggestion) => ({
      unitId: stay.unitId,
      name: stay.name,
      checkin: stay.checkin,
      checkout: stay.checkout,
      nights: stay.nights,
      total: stay.total,
      bookingUrl: bookingGapLink(slug, { ...stay, adults }),
    });
    return Response.json(
      {
        currency: "SEK",
        adults,
        checkedAt: checkedAt.toISOString(),
        exact: exact.map(withLink),
        nearby: nearby.map(withLink),
      },
      { headers },
    );
  } catch (error) {
    if (error instanceof BookingOfferError && error.kind === "notfound")
      return failure(404, "not_found");
    return failure(503, "offer_unavailable");
  }
}
