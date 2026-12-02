import { isBookingEngineResponse } from "./public-response";
import type { AddonTranslations, VatRate } from "../../supabase/functions/_shared/addon-content";
import type {
  PublicUnitImage,
  UnitTranslations,
} from "../../supabase/functions/_shared/unit-content";
import { rangesOverlap } from "../../supabase/functions/_shared/pricing";
import { checkAvailabilityRules, type RateRule } from "../../supabase/functions/_shared/rate-rules";
import { nightsBetween } from "../../supabase/functions/_shared/pricing";
import {
  addonAvailableForStay,
  addonAvailableForPartyPricing,
  addonAvailableForUnit,
} from "../../supabase/functions/_shared/addons";

export type EngineUnit = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  contentTranslations?: UnitTranslations;
  gallery?: PublicUnitImage[];
  maxGuests: number;
  bedDescription: string | null;
  sizeSqm: number | null;
  amenities: string[];
  basePrice: number;
  weekendPct: number;
  minStay: number;
  cleaningFee: number;
  monthlyMult: number[];
  booked: { from: string; to: string }[];
  rateRules: RateRule[];
  partyPricingEnabled?: boolean;
  adultPrices?: number[];
  childPricePerNight?: number;
  childPriceBasis?: "per_night" | "per_booking";
  childPricePerBooking?: number;
  childFreeThroughAge?: number;
  childMaxAge?: number;
};

export type EngineAddon = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  priceType: "per_booking" | "per_night";
  imageUrl: string | null;
  availableFrom: string | null;
  availableTo: string | null;
  maxQuantity: number;
  fulfillmentType?: "arrival" | "each_morning" | "departure";
  allowedUnitIds?: string[] | null;
  pricingRole?: "extra" | "manual_child_price";
  contentTranslations?: AddonTranslations;
  vatRate?: VatRate | null;
};

export type BookingContactInfo = {
  contactEmail: string | null;
  contactPhone?: string | null;
  acceptsInquiries?: boolean;
};

export type EngineData = {
  property: BookingContactInfo & {
    bookingForm?: unknown;
    bookingEnabled: boolean;
    maxStay: number;
    bookingTermsUrl?: string | null;
    name: string;
    slug: string;
    checkinTime: string;
    checkoutTime: string;
    swishNumber: string | null;
    stripeAvailable: boolean;
    availableThrough?: string;
    /** The property has active discount codes, so the code field is shown. */
    discountCodes?: boolean;
    /** The cancellation terms in force, as stored; read with parseCancellationPolicy. */
    cancellationPolicy?: unknown;
  };
  units: EngineUnit[];
  addons: EngineAddon[];
};

export class BookingOfferError extends Error {
  constructor(
    public kind: "notfound" | "temporary" | "channel",
    public contactEmail: string | null = null,
    public contactPhone: string | null = null,
    public acceptsInquiries = false,
  ) {
    super(kind);
  }
}

/** Never reuse a cached offer after the server rejects its price or inventory. */
export async function fetchBookingOffer(
  baseUrl: string,
  slug: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<EngineData> {
  const response = await fetcher(
    `${baseUrl}/functions/v1/booking-engine?slug=${encodeURIComponent(slug)}`,
    {
      cache: "no-store",
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
        : AbortSignal.timeout(20000),
    },
  );
  if (response.status === 404) throw new BookingOfferError("notfound");
  const payload = await response.json();
  if (!response.ok)
    throw new BookingOfferError(
      ["channel_sync_required", "ical_sync_required"].includes(payload?.error)
        ? "channel"
        : "temporary",
      typeof payload?.property?.contactEmail === "string" ? payload.property.contactEmail : null,
      typeof payload?.property?.contactPhone === "string" ? payload.property.contactPhone : null,
      payload?.property?.acceptsInquiries === true,
    );
  if (!isBookingEngineResponse(payload)) throw new BookingOfferError("temporary");
  return payload as EngineData;
}

export function bookingOfferNeedsRefresh(error: unknown): boolean {
  return [
    "price_changed",
    "unavailable",
    "closed",
    "no_arrival",
    "no_departure",
    "min_stay",
    "too_long",
    "outside_booking_window",
    "past_checkin",
    "invalid_addons",
    "capacity_exceeded",
    "pricing_unavailable",
    "payment_method_unavailable",
    "unit_not_found",
    "booking_paused",
    "channel_sync_required",
    "ical_sync_required",
    "channel_sync_in_progress",
  ].includes(String(error));
}

/** A previously selected range must remain bookable after an offer refresh. */
export function bookingDatesAvailable(
  unit: EngineUnit,
  checkin: string,
  checkout: string,
): boolean {
  const nights = nightsBetween(checkin, checkout);
  return (
    nights.length > 0 &&
    !unit.booked.some((range) => rangesOverlap(checkin, checkout, range.from, range.to)) &&
    !checkAvailabilityRules(unit.rateRules ?? [], unit.id, nights, checkout)
  );
}

/** Unit/party scope is independent of dates, which may not be available during reload. */
export function bookingAddonAvailableForUnit(
  addon: EngineAddon,
  unitId?: string | null,
  partyPricingEnabled = false,
): boolean {
  return (
    addonAvailableForPartyPricing({ pricing_role: addon.pricingRole }, partyPricingEnabled) &&
    addonAvailableForUnit({ allowed_unit_ids: addon.allowedUnitIds }, unitId)
  );
}

/** Shared by the visible catalog, chosen lines and stale-choice reconciliation. */
export function bookingAddonAvailable(
  addon: EngineAddon,
  checkin: string,
  checkout: string,
  unitId?: string | null,
  partyPricingEnabled = false,
): boolean {
  return (
    bookingAddonAvailableForUnit(addon, unitId, partyPricingEnabled) &&
    addonAvailableForStay(
      {
        available_from: addon.availableFrom,
        available_to: addon.availableTo,
        price_type: addon.priceType,
        fulfillment_type: addon.fulfillmentType,
      },
      checkin,
      checkout,
    )
  );
}

export function reconcileBookingAddonQuantities(
  addons: EngineAddon[],
  selected: Record<string, number>,
  checkin: string,
  checkout: string,
  unitId?: string | null,
  partyPricingEnabled = false,
): Record<string, number> {
  return Object.fromEntries(
    addons.flatMap((addon) => {
      const quantity = Math.min(selected[addon.id] ?? 0, addon.maxQuantity);
      if (
        quantity <= 0 ||
        !bookingAddonAvailable(addon, checkin, checkout, unitId, partyPricingEnabled)
      )
        return [];
      return [[addon.id, quantity]];
    }),
  );
}
