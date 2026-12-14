import { icalSourceFresh, ICAL_MAX_AGE_MS } from "../../supabase/functions/_shared/ical-freshness";
import { createClient, type SupabaseClient, type Session } from "@supabase/supabase-js";
import { createContext, useEffect, useState } from "react";
import type { AddonTranslations, VatRate } from "../../supabase/functions/_shared/addon-content";
import type { GuestInfoTranslations } from "../../supabase/functions/_shared/property-guest-info";
import type { CancellationPolicy } from "../../supabase/functions/_shared/cancellation";
import type {
  UnitGalleryImage,
  UnitTranslations,
} from "../../supabase/functions/_shared/unit-content";

import { SUPABASE_URL, SUPABASE_PUBLIC_KEY } from "./supabase-config";
import { calendarExportUrl } from "./ical-export-url";

const url = SUPABASE_URL;
const anonKey = SUPABASE_PUBLIC_KEY;

export const supabaseConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url!, anonKey!)
  : null;

/* ---------- Typer (speglar migrationerna) ---------- */

export type Property = {
  booking_form?: Record<string, unknown>;
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  booking_enabled: boolean;
  /** End of the free trial; null for places created before self-serve signup. */
  trial_ends_at?: string | null;
  max_stay: number;
  contact_email: string | null;
  booking_terms_url: string | null;
  checkin_time: string;
  checkout_time: string;
  directions: string | null;
  wifi_name: string | null;
  wifi_password: string | null;
  house_rules: string | null;
  guest_info_translations?: GuestInfoTranslations;
  contact_phone: string | null;
  review_url: string | null;
  swish_number: string | null;
  swish_hold_minutes: number;
  sirvoy_webhook_token: string;
  chat_enabled: boolean;
  chat_email: string | null;
  chat_title: string;
  chat_greeting: string;
  chat_color: string;
  chat_position: "right" | "left";
  chat_button_label: string;
  guest_ai_enabled: boolean;
  guest_ai_instructions: string | null;
  // Seller details for guest receipts and the bookkeeping export.
  legal_name?: string | null;
  org_number?: string | null;
  vat_number?: string | null;
  legal_address?: string | null;
  accommodation_vat_rate?: 0 | 12 | 25;
  /** Guest self-cancellation terms; null = guests contact the host. */
  cancellation_policy?: CancellationPolicy | null;
};

export type ChatMessage = {
  id: string;
  property_id: string;
  visitor_name: string | null;
  visitor_email: string;
  message: string;
  page_url: string | null;
  emailed: boolean;
  read_at: string | null;
  ai_draft: string | null;
  ai_draft_created_at: string | null;
  created_at: string;
};

export type GuestAiKnowledge = {
  id: string;
  property_id: string;
  question: string;
  answer: string;
  enabled: boolean;
  created_at: string;
  updated_at: string;
};

export type Unit = {
  id: string;
  property_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  content_translations?: UnitTranslations;
  gallery?: UnitGalleryImage[];
  max_guests: number;
  bed_description: string | null;
  size_sqm: number | null;
  amenities: string[];
  checkin_instructions: string | null;
  active: boolean;
  door_code: string | null;
  sort_order: number;
  ical_feed_token: string;
  base_price: number;
  weekend_pct: number;
  min_stay: number;
  cleaning_fee: number;
  monthly_mult: number[];
  external_ref: string | null;
  party_pricing_enabled: boolean;
  adult_prices: number[];
  child_price_per_night: number;
  child_price_basis?: "per_night" | "per_booking";
  child_price_per_booking?: number;
  child_free_through_age: number;
  child_max_age: number;
};

/** Token-skyddad export. Välj kanalens egen länk för tvåvägssynk. */
export const icalExportUrl = (unit: Unit, destination?: "booking" | "airbnb") =>
  calendarExportUrl(SUPABASE_URL, unit.ical_feed_token, destination);

export type Booking = {
  form_answers?: Array<{ label: string; value: string }>;
  id: string;
  property_id: string;
  unit_id: string | null;
  source: "manual" | "ical" | "direct" | "sirvoy" | "channex";
  ical_missing_since?: string | null;
  ical_missing_count?: number;
  external_id?: string | null;
  source_accommodation_record_id?: string | null;
  source_booking_record_id?: string | null;
  communications_enabled?: boolean;
  guest_name: string | null;
  guest_email: string | null;
  guest_address?: string | null;
  guest_phone: string | null;
  checkin_date: string;
  checkout_date: string;
  status: "confirmed" | "cancelled";
  guest_token: string;
  notes: string | null;
  internal_notes: string | null;
  stay_status: "expected" | "checked_in" | "checked_out" | "no_show";
  payment_status: "none" | "pending" | "paid" | "refund_pending" | "refunded" | "expired";
  payment_amount: number | null;
  payment_ref: string | null;
  payment_method: "none" | "swish" | "stripe";
  payment_expires_at: string | null;
  payment_paid_at: string | null;
  payment_refund_requested_at: string | null;
  payment_refunded_at: string | null;
  payment_expired_at: string | null;
  /** Whole SEK refunded when only part of the payment goes back; null = all. */
  payment_refund_amount?: number | null;
  /** Set when the guest cancelled on the guest page. */
  guest_cancelled_at?: string | null;
  stripe_session_id: string | null;
  stripe_payment_intent_id: string | null;
  stripe_refund_id: string | null;
  addons_total: number;
  guests: number | null;
  adults: number | null;
  children_ages: number[];
  quote_snapshot: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  unit?: { name: string; max_guests?: number } | null;
};

export type ScheduledMessage = {
  id: string;
  booking_id: string;
  channel: "email" | "sms";
  send_at: string;
  status: "pending" | "sent" | "failed" | "cancelled";
  error: string | null;
  template?: { trigger_type: string } | null;
};

export type OperationalAlert = {
  id: string;
  property_id: string;
  fingerprint: string;
  code: string;
  severity: "warning" | "critical";
  title: string;
  detail: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  first_seen_at: string;
  last_seen_at: string;
  resolved_at: string | null;
};

export type OpsJobState = {
  job_name: string;
  last_started_at: string | null;
  last_succeeded_at: string | null;
  last_failed_at: string | null;
  last_error: string | null;
  last_summary: Record<string, unknown>;
  updated_at: string;
};

export type IcalChannelType = "sirvoy" | "booking" | "airbnb" | "other";

export type IcalSource = {
  id: string;
  property_id: string;
  unit_id: string;
  name: string;
  url: string;
  channel_type: IcalChannelType;
  retired_at?: string | null;
  paused: boolean;
  last_synced_at: string | null;
  last_status: string | null;
  last_attempt_at: string | null;
  last_success_at: string | null;
  consecutive_failures: number;
  unit?: { name: string } | null;
};

export const CHANNEL_LABELS: Record<IcalChannelType, string> = {
  sirvoy: "Sirvoy",
  booking: "Booking.com",
  airbnb: "Airbnb",
  other: "Annan",
};

/** Härleder kanaltyp från namn/URL när fältet saknas (t.ex. äldre rader). */
export function inferChannelType(source: Pick<IcalSource, "name" | "url">): IcalChannelType {
  const haystack = `${source.name} ${source.url}`.toLowerCase();
  if (haystack.includes("sirvoy")) return "sirvoy";
  if (haystack.includes("airbnb")) return "airbnb";
  if (haystack.includes("booking")) return "booking";
  return "other";
}

export type IcalHealth = "green" | "yellow" | "red" | "paused";

/** Same success criterion as direct-booking admission; critical follows ops at 35 minutes. */
export function classifyIcalHealth(
  source: Pick<
    IcalSource,
    "paused" | "consecutive_failures" | "last_success_at" | "last_synced_at" | "last_status"
  >,
  now: Date = new Date(),
): IcalHealth {
  if (source.paused) return "paused";
  if (icalSourceFresh(source, now.getTime())) return "green";
  const age = source.last_success_at ? now.getTime() - Date.parse(source.last_success_at) : NaN;
  if (
    source.consecutive_failures >= 2 ||
    (Number.isFinite(age) && age > ICAL_MAX_AGE_MS + 15 * 60_000)
  )
    return "red";
  return "yellow";
}

/* ---------- Prisregler (datumstyrda) ---------- */

export type RateRuleKind =
  | "price_override"
  | "price_multiplier"
  | "min_stay"
  | "closed"
  | "no_arrival"
  | "no_departure";

export type RateRule = {
  ical_source_id?: string | null;
  id: string;
  property_id: string;
  unit_id: string | null;
  name: string | null;
  kind: RateRuleKind;
  date_from: string;
  date_to: string;
  fixed_price: number | null;
  adult_prices: number[] | null;
  pct_delta: number | null;
  min_stay: number | null;
  priority: number;
  active: boolean;
  note: string | null;
  created_at: string;
  updated_at: string;
};

export const RATE_RULE_LABELS: Record<RateRuleKind, string> = {
  price_override: "Fast nattpris",
  price_multiplier: "Procentjustering",
  min_stay: "Minsta vistelse",
  closed: "Stängt för försäljning",
  no_arrival: "Stängd ankomst",
  no_departure: "Stängd avresa",
};

export type MessageTemplate = {
  id: string;
  property_id: string;
  name: string;
  revision: number;
  trigger_type: "booking_created" | "pre_arrival" | "checkin_day" | "post_stay" | "manual";
  offset_days: number;
  send_time: string;
  channel: "email" | "sms" | "both";
  subject: string | null;
  body: string;
  body_format: "text" | "html";
  content_translations: Partial<
    Record<"sv" | "en" | "de" | "da" | "no", { subject: string; body: string }>
  >;
  enabled: boolean;
  source_archive_id: string | null;
  source_template_id: string | null;
  source_schedule_archive_id: string | null;
  source_metadata: Record<string, unknown>;
  source_reviewed_at: string | null;
  activation_starts_at: string | null;
};

export const TRIGGER_LABELS: Record<MessageTemplate["trigger_type"], string> = {
  booking_created: "Bokningsbekräftelse",
  pre_arrival: "Inför ankomst",
  checkin_day: "Incheckningsdagen",
  post_stay: "Efter vistelsen",
  manual: "Manuell mall",
};

export type Addon = {
  id: string;
  property_id: string;
  name: string;
  description: string | null;
  content_translations?: AddonTranslations;
  vat_rate?: VatRate | null;
  catalog_revision?: number;
  pricing_role?: "extra" | "manual_child_price";
  price: number;
  price_type: "per_booking" | "per_night";
  fulfillment_type: "arrival" | "each_morning" | "departure";
  image_url: string | null;
  internal_only: boolean;
  available_from: string | null;
  available_to: string | null;
  max_quantity: number;
  unit_scope?: "all" | "selected";
  addon_units?: { unit_id: string }[];
  active: boolean;
  sort_order: number;
};

/* ---------- Hooks ---------- */

/** Aktuell Supabase-session (null = utloggad, undefined = laddar). */
export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    if (!supabase) {
      setSession(null);
      return;
    }
    let alive = true;
    let receivedAuthEvent = false;
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      receivedAuthEvent = true;
      if (alive) setSession(s);
    });
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (alive && !receivedAuthEvent) setSession(data.session);
      })
      .catch(() => {
        if (alive && !receivedAuthEvent) setSession(null);
      });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return session;
}

export const ReloadOwnerProperty = createContext<(() => void) | null>(null);

/** Anläggningen som den inloggade äger (null = saknas, undefined = laddar). */
export function useProperty(session: Session | null | undefined) {
  const [result, setResult] = useState<{
    session: Session;
    property: Property | null | undefined;
    units: Unit[];
    unitsPending?: boolean;
    error: string | null;
  } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!supabase || !session) {
      setResult(null);
      return;
    }
    let alive = true;
    (async () => {
      setResult((previous) =>
        previous?.property && previous.session.user.id === session.user.id
          ? { ...previous, session, unitsPending: true, error: null }
          : { session, property: undefined, units: [], error: null },
      );
      const { data: props, error: propertyError } = await supabase
        .from("properties")
        .select("*")
        .order("created_at")
        .limit(1);
      if (!alive) return;
      if (propertyError) {
        setResult({
          session,
          property: undefined,
          units: [],
          error: "Anläggningen kunde inte hämtas. Försök igen.",
        });
        return;
      }
      const p = (props?.[0] as Property | undefined) ?? null;
      setResult((previous) => ({
        session,
        property: p,
        unitsPending: !!p,
        units:
          p && previous?.session === session && previous.property?.id === p.id
            ? previous.units
            : [],
        error: null,
      }));
      if (p) {
        const { data: us, error: unitsError } = await supabase
          .from("units")
          .select("*")
          .eq("property_id", p.id)
          .order("sort_order")
          .order("created_at");
        if (alive) {
          setResult({
            session,
            property: p,
            units: unitsError ? [] : ((us as Unit[]) ?? []),
            error: unitsError ? "Boendena kunde inte hämtas. Försök igen." : null,
          });
        }
      }
    })().catch(() => {
      if (alive)
        setResult({
          session,
          property: undefined,
          units: [],
          error: "Anläggningen kunde inte hämtas. Kontrollera anslutningen och försök igen.",
        });
    });
    return () => {
      alive = false;
    };
  }, [session, reloadTick]);

  // Never let a previous owner's data or a stale null drive the first render.
  // Keep an already known same-owner property during refresh so drafts stay mounted.
  const current =
    session &&
    result &&
    (result.session === session || (result.property && result.session.user.id === session.user.id))
      ? result
      : null;
  return {
    property: session === null ? null : current?.property,
    units: current?.units ?? [],
    // A real empty result must be distinguishable from a unit list still in flight.
    unitsPending: current?.unitsPending === true,
    error: current && current.session === session ? current.error : null,
    reload: () => setReloadTick((t) => t + 1),
  };
}

export const guestPageUrl = (token: string) => `${window.location.origin}/g/${token}`;
