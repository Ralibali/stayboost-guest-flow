import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { guestAccessAllowed, guestAddon, stayPhase } from "../_shared/guest-stay.ts";
import { pendingCheckoutAllowed, resumeCheckout } from "../_shared/guest-checkout.ts";
import { normalizeStripeSecret } from "../_shared/stripe-config.ts";
import { projectPropertyGuestInfo } from "../_shared/property-guest-info.ts";
import { buildReceipt } from "../_shared/receipt.ts";

// Publik gästsida. Tokenen i länken är nyckeln; endast kuraterade fält lämnar servern.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });

  if (req.method !== "GET" && req.method !== "POST")
    return json({ error: "method_not_allowed" }, 405);
  let token = new URL(req.url).searchParams.get("token") ?? "";
  let action = "view";
  if (req.method === "POST") {
    try {
      const body = await req.json();
      token = token || body?.token || "";
      action = body?.action ?? "view";
    } catch {
      // Tom body är okej.
    }
  }
  if (!["view", "resume_payment"].includes(action)) return json({ error: "invalid_action" }, 400);
  if (!/^[0-9a-f]{24}$/.test(token)) return json({ error: "invalid_token" }, 400);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data, error } = await admin
    .from("bookings")
    .select(
      "id, external_id, unit_id, property_id, stay_status, guest_name, checkin_date, checkout_date, created_at, status, payment_method, payment_status, payment_amount, payment_ref, payment_expires_at, payment_paid_at, payment_refunded_at, quote_snapshot, stripe_session_id, unit:units(name, door_code, checkin_instructions), property:properties(name, slug, checkin_time, checkout_time, directions, guest_info_translations, wifi_name, wifi_password, house_rules, contact_phone, swish_number, legal_name, org_number, vat_number, legal_address, accommodation_vat_rate)",
    )
    .eq("guest_token", token)
    .maybeSingle();

  if (error) return json({ error: "server_error" }, 500);
  if (!data) return json({ error: "not_found" }, 404);
  if (action === "resume_payment") {
    try {
      const checkoutUrl = await resumeCheckout(
        data,
        normalizeStripeSecret(Deno.env.get("STRIPE_SECRET_KEY")),
      );
      return checkoutUrl ? json({ checkoutUrl }) : json({ error: "checkout_not_pending" }, 409);
    } catch {
      return json({ error: "checkout_unavailable" }, 503);
    }
  }

  const { data: operations, error: operationsError } = await admin
    .from("stay_operations")
    .select("id,title,details,due_date,status")
    .eq("booking_id", data.id)
    .eq("property_id", data.property_id)
    .eq("kind", "addon")
    .order("created_at");
  if (operationsError) return json({ error: "server_error" }, 500);
  const access = guestAccessAllowed(data);
  const one = <T>(value: T | T[] | null): T | null =>
    Array.isArray(value) ? (value[0] ?? null) : value;
  const unit = one(data.unit);
  const property = one(data.property);
  if (!property) return json({ error: "not_found" }, 404);

  return json({
    bookingStatus: data.status,
    phase: stayPhase(data.checkin_date, data.checkout_date, data.stay_status),
    accessAvailable: access,
    addons: (operations || []).map((row) => guestAddon(row, data)).filter(Boolean),
    guestName: data.guest_name,
    checkinDate: data.checkin_date,
    checkoutDate: data.checkout_date,
    unit: unit
      ? {
          ...unit,
          door_code: access ? unit.door_code : null,
          checkin_instructions: access ? unit.checkin_instructions : null,
        }
      : null,
    property: {
      name: property.name,
      slug: property.slug,
      checkin_time: property.checkin_time,
      checkout_time: property.checkout_time,
      directions: property.directions,
      house_rules: property.house_rules,
      contact_phone: property.contact_phone,
      swish_number: property.swish_number,
      guestInfoTranslations: projectPropertyGuestInfo(property.guest_info_translations),
      wifi_name: access ? property.wifi_name : null,
      wifi_password: access ? property.wifi_password : null,
    },
    // Built only from the booking-time snapshot and only when it matches the payment.
    receipt: buildReceipt({ booking: data, unitName: unit?.name ?? null, property }),
    payment: data.payment_status
      ? {
          method: data.payment_method,
          status: data.payment_status,
          amount: data.payment_amount,
          ref: data.payment_ref,
          expiresAt: data.payment_expires_at,
          canResume: pendingCheckoutAllowed(data),
        }
      : null,
  });
});
