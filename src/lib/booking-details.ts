// What the owner needs to know about one booking at a glance, in plain
// Swedish: the price lines the guest booked at, where the payment stands, who
// is coming, and what to do next. Pure functions; the admin pages render them.

import { bookingAdminError, STAY_STATUS, type StayStatus } from "./booking-admin";
import { PROPERTY_TIME_ZONE, propertyDateLabel, shiftPropertyDay } from "./property-dates";
import type { Booking } from "./supabase";

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const kronor = (value: unknown): number | null => {
  const number = Number(value);
  return value != null && value !== "" && Number.isFinite(number) ? Math.round(number) : null;
};
const fmtKr = (value: number) => `${Math.round(value).toLocaleString("sv-SE")}\u00a0kr`;
const nightsText = (n: number) => `${n} ${n === 1 ? "natt" : "nätter"}`;

export type PriceLine = {
  kind: "stay" | "children" | "cleaning" | "addon" | "discount";
  label: string;
  amount: number;
};

export type PriceBreakdown = {
  lines: PriceLine[];
  total: number;
  nights: number;
  /** Each night's price, for checking how the stay was priced. */
  nightly: { date: string; price: number }[];
};

/**
 * The prices a direct booking was made at, from the snapshot stored with it.
 * Null when the booking has no usable snapshot (manual, imported or channel bookings).
 */
export function priceBreakdown(snapshot: unknown): PriceBreakdown | null {
  const quote = record(snapshot);
  if (!quote) return null;
  const nights = Number(quote.nights);
  const subtotal = kronor(quote.subtotal);
  if (!Number.isInteger(nights) || nights < 1 || subtotal === null) return null;
  const lines: PriceLine[] = [];
  const children = kronor(quote.childrenSubtotal) ?? 0;
  const adults = kronor(quote.adultSubtotal);
  if (children > 0 && adults !== null) {
    lines.push({ kind: "stay", label: `${nightsText(nights)} · vuxna`, amount: adults });
    lines.push({
      kind: "children",
      label:
        quote.childrenPriceBasis === "per_booking" ? "Barntillägg · per vistelse" : "Barntillägg",
      amount: children,
    });
  } else lines.push({ kind: "stay", label: nightsText(nights), amount: subtotal });
  const cleaning = kronor(quote.cleaningFee) ?? 0;
  if (cleaning > 0) lines.push({ kind: "cleaning", label: "Städning", amount: cleaning });
  for (const item of Array.isArray(quote.addons) ? quote.addons : []) {
    const addon = record(item);
    const name = typeof addon?.name === "string" ? addon.name.trim() : "";
    const quantity = Number(addon?.quantity);
    const amount = kronor(addon?.lineTotal);
    if (!name || !Number.isInteger(quantity) || quantity < 1 || amount === null) continue;
    const perNight = addon?.priceType === "per_night";
    lines.push({
      kind: "addon",
      label: `${name} × ${quantity}${perNight ? ` · ${nightsText(nights)}` : ""}`,
      amount,
    });
  }
  const discount = record(quote.discount);
  const discountAmount = kronor(discount?.amount);
  if (discount && discountAmount && discountAmount > 0)
    lines.push({
      kind: "discount",
      label: `Rabattkod ${typeof discount.code === "string" ? discount.code : ""}`.trim(),
      amount: -discountAmount,
    });
  const sum = lines.reduce((total, line) => total + line.amount, 0);
  const nightly = (Array.isArray(quote.nightly) ? quote.nightly : [])
    .map((night) => record(night))
    .filter((night): night is Record<string, unknown> => Boolean(night))
    .map((night) => ({ date: String(night.date ?? ""), price: kronor(night.price) ?? 0 }))
    .filter((night) => /^\d{4}-\d{2}-\d{2}$/.test(night.date));
  return { lines, total: kronor(quote.grandTotal) ?? sum, nights, nightly };
}

export type PaymentSummary = {
  tone: "green" | "amber" | "red" | "muted";
  title: string;
  detail: string | null;
};

const timeLabel = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("sv-SE", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: PROPERTY_TIME_ZONE,
      })
    : null;

/** Where the payment stands, as one line and an optional detail. */
export function paymentSummary(b: Booking): PaymentSummary {
  const amount = b.payment_amount ?? 0;
  const method =
    b.payment_method === "stripe" ? "kort" : b.payment_method === "swish" ? "Swish" : null;
  switch (b.payment_status) {
    case "paid":
      return {
        tone: "green",
        title: `${fmtKr(amount)} betalt${method ? ` med ${method}` : ""}`,
        detail: timeLabel(b.payment_paid_at),
      };
    case "pending":
      return {
        tone: "amber",
        title: `Väntar på ${method === "kort" ? "kortbetalning" : (method ?? "betalning")} · ${fmtKr(amount)}`,
        detail: b.payment_expires_at
          ? `Reservationen släpps ${timeLabel(b.payment_expires_at)}${b.payment_ref ? ` · ref ${b.payment_ref}` : ""}`
          : b.payment_ref
            ? `Ref ${b.payment_ref}`
            : null,
      };
    case "refund_pending": {
      const refund = b.payment_refund_amount ?? amount;
      return {
        tone: "red",
        title: `${fmtKr(refund)} ska återbetalas${method ? ` via ${method}` : ""}`,
        detail: timeLabel(b.payment_refund_requested_at),
      };
    }
    case "refunded": {
      const refund = b.payment_refund_amount ?? amount;
      return {
        tone: "muted",
        title:
          refund < amount
            ? `${fmtKr(refund)} av ${fmtKr(amount)} återbetalt`
            : `${fmtKr(refund)} återbetalt`,
        detail: timeLabel(b.payment_refunded_at),
      };
    }
    case "expired":
      return {
        tone: "muted",
        title: "Betalningen hann inte bli klar",
        detail: timeLabel(b.payment_expired_at),
      };
    default:
      return {
        tone: "muted",
        title:
          b.source === "ical" || b.source === "channex"
            ? "Betalas via bokningskanalen"
            : b.source === "sirvoy"
              ? "Betalning från Sirvoy"
              : b.source === "manual"
                ? "Betalning utanför StayBoost"
                : "Ingen betalning tagen",
        detail: null,
      };
  }
}

/** The short payment word under the amount in the list. */
export function paymentLabel(b: Pick<Booking, "payment_method" | "source">): string {
  if (b.payment_method === "stripe") return "Kort";
  if (b.payment_method === "swish") return "Swish";
  if (b.source === "ical" || b.source === "channex") return "Kanal";
  if (b.source === "sirvoy") return "Sirvoy";
  if (b.source === "manual") return "Manuell";
  return "Direkt";
}

/** "2 vuxna · 2 barn (5 och 9 år)", or the number of guests when that is all we know. */
export function partyText(b: Pick<Booking, "adults" | "children_ages" | "guests">): string {
  const ages = (b.children_ages ?? []).filter((age) => Number.isInteger(age) && age >= 0);
  if (b.adults != null && b.adults > 0) {
    const adults = `${b.adults} ${b.adults === 1 ? "vuxen" : "vuxna"}`;
    if (!ages.length) return adults;
    const list =
      ages.length === 1
        ? `${ages[0]}`
        : `${ages.slice(0, -1).join(", ")} och ${ages[ages.length - 1]}`;
    return `${adults} · ${ages.length} barn (${list} år)`;
  }
  return b.guests != null
    ? `${b.guests} ${b.guests === 1 ? "gäst" : "gäster"}`
    : "Antal gäster saknas";
}

/** A phone number a phone can dial, or null. */
export function dialable(phone: string | null | undefined): string | null {
  if (!phone) return null;
  // "+46 (0)70…" is written with the trunk zero that must not be dialled.
  const compact = phone.replace(/\(0\)/g, "").replace(/[\s().-]/g, "");
  return /^\+?\d{6,15}$/.test(compact) ? compact : null;
}

/** An sms: link with a prepared text; the "?&body=" form works on iPhone and Android. */
export function smsHref(phone: string | null | undefined, body = ""): string | null {
  const number = dialable(phone);
  if (!number) return null;
  return body ? `sms:${number}?&body=${encodeURIComponent(body)}` : `sms:${number}`;
}

export function mailHref(email: string | null | undefined, subject = "", body = ""): string | null {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const query = [
    subject ? `subject=${encodeURIComponent(subject)}` : "",
    body ? `body=${encodeURIComponent(body)}` : "",
  ]
    .filter(Boolean)
    .join("&");
  return `mailto:${email}${query ? `?${query}` : ""}`;
}

/** Where the guest is in their stay today. */
export function stayMoment(
  b: Pick<Booking, "status" | "checkin_date" | "checkout_date" | "stay_status">,
  today: string,
): { label: string; tone: "green" | "amber" } | null {
  // Once the guest is checked in or out, the arrival status says it already.
  const status = b.stay_status ?? "expected";
  if (b.status !== "confirmed" || status === "no_show" || status === "checked_out") return null;
  if (b.checkin_date === today)
    return status === "expected" ? { label: "Ankommer idag", tone: "amber" } : null;
  if (b.checkout_date === today) return { label: "Reser idag", tone: "amber" };
  if (b.checkin_date < today && b.checkout_date > today)
    return { label: "Bor här nu", tone: "green" };
  return null;
}

/** The arrival step that fits today, for the big button on a booking. */
export function nextStayStep(
  b: Pick<Booking, "status" | "checkin_date" | "checkout_date" | "stay_status">,
  today: string,
): { status: StayStatus; label: string } | null {
  if (b.status !== "confirmed") return null;
  const status = b.stay_status ?? "expected";
  const checkOut = { status: "checked_out" as const, label: "Checka ut" };
  // Check-out is offered on the day of departure (or later, if it was
  // forgotten). An early departure is set with the status buttons instead.
  if (status === "checked_in" && b.checkout_date <= today) return checkOut;
  if (status === "expected" && b.checkout_date === today) return checkOut;
  if (status === "expected" && b.checkin_date <= today && b.checkout_date > today)
    return { status: "checked_in", label: "Checka in" };
  return null;
}

export type BookingGroup<T> = { key: string; label: string; bookings: T[] };

/** Coming stays grouped the way the day is planned: now, today, tomorrow, then per month. */
export function bookingGroups<T extends Pick<Booking, "checkin_date">>(
  bookings: T[],
  today: string,
): BookingGroup<T>[] {
  const tomorrow = shiftPropertyDay(today, 1);
  const groups = new Map<string, BookingGroup<T>>();
  for (const booking of bookings) {
    const day = booking.checkin_date;
    const [key, label] =
      day < today
        ? ["now", "Pågår nu"]
        : day === today
          ? ["today", "Idag"]
          : day === tomorrow
            ? ["tomorrow", "Imorgon"]
            : [
                day.slice(0, 7),
                (() => {
                  const month = propertyDateLabel(`${day.slice(0, 7)}-15`, {
                    month: "long",
                    ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}),
                  });
                  return month.charAt(0).toUpperCase() + month.slice(1);
                })(),
              ];
    const group = groups.get(key) ?? { key, label, bookings: [] };
    group.bookings.push(booking);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** Text for an SMS or e-mail that hands the guest their booking page. */
export function guestLinkMessage(
  b: Pick<Booking, "guest_name">,
  propertyName: string,
  link: string,
): string {
  const first = b.guest_name?.trim().split(/\s+/)[0];
  return `Hej${first ? ` ${first}` : ""}! Här är din bokning hos ${propertyName} med allt inför vistelsen: ${link}`;
}

/** Text for an SMS that reminds the guest to finish a Swish payment. */
export function swishReminder(
  b: Pick<Booking, "guest_name" | "payment_amount" | "payment_ref">,
  swishNumber: string,
): string {
  const first = b.guest_name?.trim().split(/\s+/)[0];
  return `Hej${first ? ` ${first}` : ""}! Din bokning väntar på betalning. Swisha ${fmtKr(b.payment_amount ?? 0)} till ${swishNumber}${b.payment_ref ? ` och märk betalningen ${b.payment_ref}` : ""}.`;
}

type StayStatusClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ error: { message: string; code?: string } | null }>;
};

/**
 * Sets the arrival status with one tap. Uses the dedicated database function,
 * and on a database without it falls back to the full booking update, which
 * needs the guest's name to be on the booking.
 */
export async function setStayStatus(
  client: StayStatusClient,
  b: Booking,
  status: StayStatus,
): Promise<string | null> {
  if (!(status in STAY_STATUS)) return "Välj en giltig ankomststatus.";
  const { error } = await client.rpc("admin_set_stay_status", {
    p_booking_id: b.id,
    p_expected_updated_at: b.updated_at,
    p_stay_status: status,
  });
  if (!error) return null;
  const missing =
    error.code === "PGRST202" || /admin_set_stay_status|does not exist/i.test(error.message);
  if (!missing) return bookingAdminError(error);
  if (!b.guest_name || b.guest_name.trim().length < 2)
    return "Lägg till gästens namn under Ändra bokning först.";
  const { error: fallback } = await client.rpc("admin_update_booking", {
    p_booking_id: b.id,
    p_expected_updated_at: b.updated_at,
    p_unit_id: b.unit_id,
    p_checkin: b.checkin_date,
    p_checkout: b.checkout_date,
    p_guest_name: b.guest_name.trim(),
    p_guest_email: b.guest_email,
    p_guest_phone: b.guest_phone,
    p_guests: b.guests,
    p_internal_notes: b.internal_notes,
    p_stay_status: status,
  });
  return fallback ? bookingAdminError(fallback) : null;
}
