import { projectAddonContent } from "./addon-content.ts";

export type StayPhase = "before" | "arrival" | "during" | "departure" | "finished" | "no_show";
export function stockholmDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Stockholm",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
const BERG_BOOKING_SLUG = "anlaggning-c96440";
const BERG_PROTECTION_ADDON = "7ab82d8a-3546-5fe9-81a3-f483bf514b4b";
const BERG_EARLY_ARRIVAL_ADDON = "95f5e7c4-7f6d-5ec7-b5e7-8f39e1ddc9bc";

/** The effective check-in time for a selected offer, before it is booked. */
export function effectiveCheckinTime(
  slug: string,
  checkinTime: string | null,
  addonIds: readonly string[],
): string | null {
  if (slug !== BERG_BOOKING_SLUG) return checkinTime;
  return addonIds.includes(BERG_EARLY_ARRIVAL_ADDON)
    ? "12:00"
    : checkinTime?.slice(0, 5) || "15:00";
}

// Save the booked time so editing the property later cannot change the terms.
export function protectionDeadline(
  slug: string,
  checkinTime: string | null,
  addonIds: readonly string[],
): { protectionUntilStockholm?: string } {
  if (slug !== BERG_BOOKING_SLUG || !addonIds.includes(BERG_PROTECTION_ADDON)) return {};
  return { protectionUntilStockholm: effectiveCheckinTime(slug, checkinTime, addonIds) ?? "15:00" };
}

export function stayPhase(
  checkin: string,
  checkout: string,
  status: string,
  now = new Date(),
): StayPhase {
  if (status === "no_show") return "no_show";
  const day = stockholmDay(now);
  if (status === "checked_out" || day > checkout) return "finished";
  if (day < checkin) return "before";
  if (day === checkin) return "arrival";
  if (day === checkout) return "departure";
  return "during";
}
export function accessAvailable(
  checkin: string,
  checkout: string,
  status: string,
  now = new Date(),
) {
  if (status === "checked_out" || status === "no_show") return false;
  const start = new Date(`${checkin}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 1);
  const day = stockholmDay(now);
  return day >= start.toISOString().slice(0, 10) && day <= checkout;
}

/** Pending/refunded direct reservations must never disclose access credentials. */
export function guestAccessAllowed(
  booking: {
    status: string;
    external_id?: string | null;
    payment_status: string | null;
    checkin_date: string;
    checkout_date: string;
    stay_status: string;
  },
  now = new Date(),
): boolean {
  return (
    booking.status === "confirmed" &&
    (booking.external_id?.startsWith("sirvoy-csv:")
      ? booking.payment_status === "paid"
      : ["none", "paid"].includes(booking.payment_status ?? "none")) &&
    accessAvailable(booking.checkin_date, booking.checkout_date, booking.stay_status, now)
  );
}
export function guestAddon(
  row: Record<string, unknown>,
  booking: { unit_id: string | null; checkin_date: string; checkout_date: string },
) {
  const details = row.details as Record<string, unknown> | null;
  if (
    !details ||
    typeof details.quantity !== "number" ||
    !Number.isInteger(details.quantity) ||
    details.quantity < 1
  )
    return null;
  return {
    id: row.id,
    name: row.title,
    ...(Object.hasOwn(details, "content_translations")
      ? {
          description: typeof details.description === "string" ? details.description : null,
          ...projectAddonContent({
            content_translations: details.content_translations,
            vat_rate: details.tax_inclusive === true ? details.vat_rate : null,
          }),
        }
      : {}),
    quantity: details.quantity,
    dueDate: row.due_date,
    status: row.status,
    nameSource: details.name_source,
    contextChanged:
      details.unit_id !== booking.unit_id ||
      details.checkin_date !== booking.checkin_date ||
      details.checkout_date !== booking.checkout_date,
  };
}
