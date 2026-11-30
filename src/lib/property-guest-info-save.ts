import type { SupabaseClient } from "@supabase/supabase-js";
import type { Property } from "./supabase";
import type { GuestInfoTranslations } from "../../supabase/functions/_shared/property-guest-info";
import {
  parseCancellationPolicy,
  type CancellationPolicy,
} from "../../supabase/functions/_shared/cancellation";

export type PropertyGuestInfoSnapshot = {
  directions: string | null;
  house_rules: string | null;
  guest_info_translations: GuestInfoTranslations;
};

export function propertyGuestInfoSnapshot(
  property: Pick<Property, "directions" | "house_rules" | "guest_info_translations">,
): PropertyGuestInfoSnapshot {
  return {
    directions: property.directions,
    house_rules: property.house_rules,
    guest_info_translations: structuredClone(property.guest_info_translations ?? {}),
  };
}

export async function savePropertyGuestInfoDraft(
  client: SupabaseClient,
  propertyId: string,
  original: PropertyGuestInfoSnapshot,
  draft: PropertyGuestInfoSnapshot,
): Promise<boolean> {
  const { data, error } = await client.rpc("save_property_guest_info", {
    p_property_id: propertyId,
    p_original: original,
    p_draft: draft,
  });
  if (error) throw error;
  return data === true;
}

const blankToNull = (value: string | null | undefined) => {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : null;
};

/**
 * Seller details as stored: blanks become empty, the VAT number is normalised.
 * Empty until the receipt migration exists, so saving works before it is applied.
 */
export function receiptDetailsPatch(property: Property) {
  if (!Object.hasOwn(property, "accommodation_vat_rate")) return {};
  return {
    legal_name: blankToNull(property.legal_name),
    org_number: blankToNull(property.org_number),
    vat_number: blankToNull(property.vat_number)?.replace(/\s/g, "").toUpperCase() ?? null,
    legal_address: blankToNull(property.legal_address),
    accommodation_vat_rate: property.accommodation_vat_rate ?? 12,
  };
}

/** Problems that would stop the database from saving the seller details. */
export function receiptDetailsIssue(property: Property): string | null {
  const patch: { org_number?: string | null; vat_number?: string | null } =
    receiptDetailsPatch(property);
  if (patch.org_number && !/^\d{6}-?\d{4}$/.test(patch.org_number))
    return "Organisationsnumret ska ha formatet 559272-0220.";
  if (patch.vat_number && !/^SE\d{12}$/.test(patch.vat_number))
    return "Momsregistreringsnumret ska ha formatet SE559272022001.";
  return null;
}

/** The guest self-cancellation terms; absent until their migration exists. */
export function cancellationPolicyPatch(property: Property): {
  cancellation_policy?: CancellationPolicy | null;
} {
  if (!Object.hasOwn(property, "cancellation_policy")) return {};
  return { cancellation_policy: parseCancellationPolicy(property.cancellation_policy) };
}

/** Why the terms as edited cannot be saved, in words for the owner. */
export function cancellationPolicyIssue(property: Property): string | null {
  const policy = property.cancellation_policy;
  if (!Object.hasOwn(property, "cancellation_policy") || policy == null) return null;
  if (parseCancellationPolicy(policy)) return null;
  const tiers = Array.isArray(policy.tiers) ? policy.tiers : [];
  if (!tiers.length)
    return "Avbokning: lägg till minst en nivå för återbetalning, eller stäng av självavbokning.";
  const whole = (value: unknown, max: number) =>
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max;
  if (
    tiers.some((tier) => !whole(tier.minDays, 365)) ||
    !whole(policy.protection?.minDays ?? 0, 365)
  )
    return "Avbokning: antal dagar ska vara ett heltal mellan 0 och 365.";
  if (tiers.some((tier) => !whole(tier.refundPercent, 100)))
    return "Avbokning: återbetalningen ska vara ett heltal mellan 0 och 100 %.";
  if (new Set(tiers.map((tier) => tier.minDays)).size !== tiers.length)
    return "Avbokning: två nivåer har samma antal dagar. Ändra eller ta bort en av dem.";
  return "Avbokning: kontrollera villkoren. Högst sex nivåer kan anges.";
}

/** Only fields edited by this Settings form; separate editors keep their own save boundaries. */
export function propertySettingsPatch(property: Property) {
  return {
    ...receiptDetailsPatch(property),
    ...cancellationPolicyPatch(property),
    name: property.name,
    checkin_time: property.checkin_time,
    checkout_time: property.checkout_time,
    slug: property.slug,
    wifi_name: property.wifi_name,
    wifi_password: property.wifi_password,
    booking_terms_url: property.booking_terms_url,
    contact_phone: property.contact_phone,
    review_url: property.review_url,
    swish_number: property.swish_number,
    swish_hold_minutes: property.swish_hold_minutes,
    chat_enabled: property.chat_enabled,
    chat_email: property.chat_email,
    chat_title: property.chat_title,
    chat_greeting: property.chat_greeting,
    chat_color: property.chat_color,
    chat_position: property.chat_position,
    chat_button_label: property.chat_button_label,
  };
}
