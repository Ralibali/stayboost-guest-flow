// Server-to-server booking feed for one property's own operations tools: the
// cleaning schedule, breakfast deliveries and arrival messages on the property
// website. It replaces the manual Sirvoy CSV export those tools were built on.
//
// The feed is read-only. It never exposes guest page tokens, payment provider
// identifiers or access codes. Consumers must treat a booking that disappears
// from the feed as "needs review", not as a cancellation.

export const OPERATIONS_FEED_VERSION = 1;
export const FEED_MAX_SPAN_DAYS = 800;
export const FEED_TOKEN_MIN_LENGTH = 32;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type FeedBookingRow = {
  id: string;
  unit_id: string | null;
  source: string;
  external_id: string | null;
  status: string;
  guest_name: string | null;
  guest_email: string | null;
  guest_phone: string | null;
  checkin_date: string;
  checkout_date: string;
  guests: number | null;
  adults: number | null;
  children_ages: number[] | null;
  internal_notes: string | null;
  payment_status: string | null;
  payment_method: string | null;
  payment_amount: number | null;
  quote_snapshot: unknown;
  stay_status: string | null;
  created_at: string;
  updated_at: string;
};

export type FeedUnitRow = { id: string; name: string; external_ref: string | null };
export type FeedPurchaseRow = {
  booking_id: string;
  addon_id: string;
  quantity: number;
  unit_price: number;
};
export type FeedAddonRow = {
  id: string;
  name: string;
  price_type: string;
  fulfillment_type: string | null;
};
export type FeedOperationRow = {
  booking_id: string;
  kind: string;
  title: string | null;
  due_date: string;
  status: string;
  details: unknown;
};

export type FeedDelivery = { date: string; quantity: number; done: boolean };
export type FeedAddon = {
  addonId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  priceType: string;
  fulfillmentType: string;
  deliveries: FeedDelivery[];
};
export type FeedUnit = { id: string; name: string; externalRef: string | null };
export type FeedBooking = {
  id: string;
  reference: string;
  sirvoyReference: string | null;
  source: string;
  status: "confirmed" | "cancelled";
  stayStatus: string | null;
  unit: FeedUnit | null;
  checkin: string;
  checkout: string;
  nights: number;
  guests: number;
  adults: number;
  childrenAges: number[];
  guest: {
    name: string | null;
    email: string | null;
    phone: string | null;
    language: string | null;
  };
  payment: { status: string; method: string; amount: number | null };
  addons: FeedAddon[];
  internalNotes: string | null;
  createdAt: string;
  updatedAt: string;
};
export type OperationsFeed = {
  version: number;
  generatedAt: string;
  property: { slug: string; name: string };
  window: { from: string; to: string };
  units: FeedUnit[];
  bookings: FeedBooking[];
};

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function nightsBetween(checkin: string, checkout: string): number {
  const start = Date.parse(`${checkin}T12:00:00Z`);
  const end = Date.parse(`${checkout}T12:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round((end - start) / 86_400_000);
}

function validDate(value: string | null): value is string {
  return Boolean(value && ISO_DATE.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)));
}

/** Default window covers recent departures (cleaning follow-up) and future seasons. */
export function feedWindow(
  today: string,
  fromParam: string | null,
  toParam: string | null,
): { from: string; to: string } | null {
  const from = fromParam ?? addDays(today, -30);
  const to = toParam ?? addDays(today, 400);
  if (!validDate(from) || !validDate(to) || to < from) return null;
  if (nightsBetween(from, to) > FEED_MAX_SPAN_DAYS) return null;
  return { from, to };
}

/** The Sirvoy booking number of a stay that originates from Sirvoy, if any. */
export function sirvoyReference(row: Pick<FeedBookingRow, "source" | "external_id">) {
  const id = row.external_id ?? "";
  const imported = /^sirvoy-csv:([A-Za-z0-9_-]+):[A-Za-z0-9_-]+$/.exec(id);
  if (imported) return imported[1];
  if (row.source === "sirvoy" && /^[A-Za-z0-9_-]{1,80}$/.test(id)) return id;
  return null;
}

/**
 * Stable human reference. Sirvoy-origin stays keep the Sirvoy booking number so
 * every stay of one multi-tent booking shares it; other stays get `SB-` plus the
 * first ten hex digits of the booking id.
 */
export function bookingReference(row: Pick<FeedBookingRow, "id" | "source" | "external_id">) {
  return sirvoyReference(row) ?? `SB-${row.id.replace(/-/g, "").slice(0, 10).toUpperCase()}`;
}

/** Delivery days follow the same rules as the purchase trigger in the database. */
export function derivedDeliveries(
  fulfillmentType: string,
  quantity: number,
  checkin: string,
  checkout: string,
): FeedDelivery[] {
  if (fulfillmentType === "each_morning") {
    const nights = nightsBetween(checkin, checkout);
    return Array.from({ length: nights }, (_, index) => ({
      date: addDays(checkin, index + 1),
      quantity,
      done: false,
    }));
  }
  return [
    {
      date: fulfillmentType === "departure" ? checkout : checkin,
      quantity,
      done: false,
    },
  ];
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : null;
}

function bookingLanguage(snapshot: unknown): string | null {
  const language = record(snapshot)?.language;
  return typeof language === "string" && /^[a-z]{2}$/.test(language) ? language : null;
}

export function projectOperationsFeed(input: {
  property: { slug: string; name: string };
  window: { from: string; to: string };
  generatedAt: string;
  units: FeedUnitRow[];
  bookings: FeedBookingRow[];
  purchases: FeedPurchaseRow[];
  addons: FeedAddonRow[];
  operations: FeedOperationRow[];
}): OperationsFeed {
  const units = new Map(
    input.units.map((unit) => [
      unit.id,
      { id: unit.id, name: unit.name, externalRef: text(unit.external_ref) },
    ]),
  );
  const addons = new Map(input.addons.map((addon) => [addon.id, addon]));
  const purchasesByBooking = new Map<string, FeedPurchaseRow[]>();
  for (const purchase of input.purchases)
    purchasesByBooking.set(purchase.booking_id, [
      ...(purchasesByBooking.get(purchase.booking_id) ?? []),
      purchase,
    ]);
  const operationsByBooking = new Map<string, FeedOperationRow[]>();
  for (const operation of input.operations) {
    if (operation.kind !== "addon") continue;
    operationsByBooking.set(operation.booking_id, [
      ...(operationsByBooking.get(operation.booking_id) ?? []),
      operation,
    ]);
  }

  const bookings = input.bookings
    .filter((row) => row.status === "confirmed" || row.status === "cancelled")
    .map((row): FeedBooking => {
      const nights = nightsBetween(row.checkin_date, row.checkout_date);
      const childrenAges = (row.children_ages ?? []).filter(
        (age) => Number.isInteger(age) && age >= 0 && age < 18,
      );
      const guests = Math.max(1, Number(row.guests ?? 0) || 1);
      const adults = Math.max(
        1,
        Number(row.adults ?? 0) || Math.max(1, guests - childrenAges.length),
      );
      const operations = operationsByBooking.get(row.id) ?? [];
      const bookingAddons = (purchasesByBooking.get(row.id) ?? [])
        .map((purchase): FeedAddon | null => {
          const addon = addons.get(purchase.addon_id);
          if (!addon) return null;
          const fulfillmentType = addon.fulfillment_type ?? "arrival";
          const scheduled = operations
            .filter((operation) => record(operation.details)?.addon_id === purchase.addon_id)
            .map((operation) => {
              const quantity = Number(record(operation.details)?.quantity);
              return {
                date: operation.due_date,
                quantity: Number.isInteger(quantity) && quantity > 0 ? quantity : purchase.quantity,
                done: operation.status === "done",
                title: text(operation.title),
              };
            })
            .sort((a, b) => a.date.localeCompare(b.date));
          return {
            addonId: purchase.addon_id,
            name: scheduled.find((delivery) => delivery.title)?.title ?? addon.name,
            quantity: purchase.quantity,
            unitPrice: purchase.unit_price,
            priceType: addon.price_type,
            fulfillmentType,
            deliveries: scheduled.length
              ? scheduled.map(({ date, quantity, done }) => ({ date, quantity, done }))
              : derivedDeliveries(
                  fulfillmentType,
                  purchase.quantity,
                  row.checkin_date,
                  row.checkout_date,
                ),
          };
        })
        .filter((addon): addon is FeedAddon => addon !== null)
        .sort((a, b) => a.name.localeCompare(b.name, "sv"));
      return {
        id: row.id,
        reference: bookingReference(row),
        sirvoyReference: sirvoyReference(row),
        source: row.source,
        status: row.status === "cancelled" ? "cancelled" : "confirmed",
        stayStatus: row.stay_status ?? null,
        unit: row.unit_id ? (units.get(row.unit_id) ?? null) : null,
        checkin: row.checkin_date,
        checkout: row.checkout_date,
        nights,
        guests: Math.max(guests, adults + childrenAges.length),
        adults,
        childrenAges,
        guest: {
          name: text(row.guest_name),
          email: text(row.guest_email)?.toLowerCase() ?? null,
          phone: text(row.guest_phone),
          language: bookingLanguage(row.quote_snapshot),
        },
        payment: {
          status: row.payment_status ?? "none",
          method: row.payment_method ?? "none",
          amount: Number.isSafeInteger(row.payment_amount) ? row.payment_amount : null,
        },
        addons: bookingAddons,
        internalNotes: text(row.internal_notes),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    })
    .sort((a, b) => a.checkin.localeCompare(b.checkin) || a.id.localeCompare(b.id));

  return {
    version: OPERATIONS_FEED_VERSION,
    generatedAt: input.generatedAt,
    property: input.property,
    window: input.window,
    units: [...units.values()].sort((a, b) => a.name.localeCompare(b.name, "sv")),
    bookings,
  };
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Constant-time comparison of the presented bearer token with the configured one. */
export async function feedTokenMatches(
  authorization: string | null,
  configured: string | null | undefined,
): Promise<boolean> {
  const secret = (configured ?? "").trim();
  if (secret.length < FEED_TOKEN_MIN_LENGTH) return false;
  const presented = /^Bearer\s+(\S+)$/i.exec(authorization ?? "")?.[1] ?? "";
  if (!presented) return false;
  return matchesFeedDigest(presented, await sha256Hex(secret));
}

async function matchesFeedDigest(presented: string, b: string) {
  const a = await sha256Hex(presented);
  let difference = 0;
  for (let index = 0; index < a.length; index++)
    difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

export async function authorizeOperations(
  authorization: string | null,
  token: string | undefined,
  envSlug: string | undefined,
  readVault: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<{ slug: string } | { error: "unauthorized" | "not_configured" }> {
  if (token !== undefined || envSlug !== undefined) {
    if (!token || !envSlug?.trim()) return { error: "not_configured" };
    return (await feedTokenMatches(authorization, token))
      ? { slug: envSlug.trim() }
      : { error: "unauthorized" };
  }
  const presented = /^Bearer\s+(\S+)$/i.exec(authorization ?? "")?.[1];
  if (!presented || presented.length < FEED_TOKEN_MIN_LENGTH) return { error: "unauthorized" };
  const { data, error } = await readVault();
  if (
    error ||
    !data ||
    typeof data !== "object" ||
    !("slug" in data) ||
    typeof data.slug !== "string" ||
    !data.slug ||
    !("digest" in data) ||
    typeof data.digest !== "string" ||
    !/^[0-9a-f]{64}$/.test(data.digest)
  ) {
    return { error: "not_configured" };
  }
  return (await matchesFeedDigest(presented, data.digest))
    ? { slug: data.slug }
    : { error: "unauthorized" };
}
