import { buildReceipt } from "../_shared/receipt.ts";
import { stripeReadiness } from "../_shared/stripe-config.ts";
import { diagnoseStripeConnection } from "../_shared/stripe-diagnostic.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { emailProviderConfigured } from "../_shared/email-provider.ts";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
Deno.serve(async (req) => {
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!bearer) return json({ error: "not_authenticated" }, 401);
  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const {
    data: { user },
    error: authError,
  } = await admin.auth.getUser(bearer);
  if (authError || !user) return json({ error: "not_authenticated" }, 401);
  let body: { propertyId?: string; rows?: unknown; action?: string; includePaymentCheck?: boolean };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  const { data: property, error: propertyError } = await admin
    .from("properties")
    .select("id")
    .eq("id", body.propertyId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (propertyError) return json({ error: "database_unavailable" }, 503);
  if (!property) return json({ error: "not_authorized" }, 403);
  if (body.action === "stripe_diagnostic") {
    const response = json(
      await diagnoseStripeConnection(property.id, (name) => Deno.env.get(name)),
    );
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
  if (body.action === "readiness") {
    const { count: enabledSmsTemplates, error: templateError } = await admin
      .from("message_templates")
      .select("id", { count: "exact", head: true })
      .eq("property_id", property.id)
      .eq("enabled", true)
      .in("channel", ["sms", "both"]);
    if (templateError || enabledSmsTemplates == null)
      return json({ error: "readiness_unavailable" }, 503);
    // Read-only, requested separately from the configuration score. Return no
    // guest details, references, amounts, event IDs or Checkout session IDs.
    async function checkLastPayment(propertyId: string) {
      try {
        const { data: booking, error } = await admin
          .from("bookings")
          .select(
            "id, checkin_date, checkout_date, payment_method, payment_status, payment_amount, payment_ref, payment_paid_at, quote_snapshot, stripe_session_id, property:properties!inner(legal_name, org_number, vat_number, legal_address, accommodation_vat_rate)",
          )
          .eq("property_id", propertyId)
          .eq("source", "direct")
          .eq("status", "confirmed")
          .eq("payment_method", "stripe")
          .eq("payment_status", "paid")
          .like("stripe_session_id", "cs_live_%")
          .order("payment_paid_at", { ascending: false, nullsFirst: false })
          .order("id", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) return { status: "unavailable" };
        if (!booking) return { status: "waiting" };
        if (
          !booking.stripe_session_id?.startsWith("cs_live_") ||
          !booking.payment_paid_at ||
          !Number.isFinite(Date.parse(booking.payment_paid_at))
        )
          return { status: "unavailable" };
        const { data: event, error: eventError } = await admin
          .from("stripe_webhook_events")
          .select("processed_at")
          .eq("booking_id", booking.id)
          .in("event_type", [
            "checkout.session.completed",
            "checkout.session.async_payment_succeeded",
          ])
          .in("outcome", ["paid", "already_paid"])
          .not("processed_at", "is", null)
          .limit(1)
          .maybeSingle();
        if (eventError) return { status: "unavailable" };
        if (!event?.processed_at) return { status: "unconfirmed" };
        const seller = Array.isArray(booking.property) ? booking.property[0] : booking.property;
        const receipt =
          seller &&
          buildReceipt({
            booking: { ...booking, guest_name: null },
            property: seller,
            unitName: null,
          });
        if (!receipt?.seller.address) return { status: "receipt_missing" };
        return { status: "verified", paidAt: booking.payment_paid_at };
      } catch {
        return { status: "unavailable" };
      }
    }
    const response = json({
      ...(body.includePaymentCheck === true
        ? { paymentCheck: await checkLastPayment(property.id) }
        : {}),
      ...stripeReadiness(property.id, (name) => Deno.env.get(name)),
      emailConfigured: emailProviderConfigured((name) => Deno.env.get(name)),
      smsConfigured: Boolean(Deno.env.get("ELKS_API_USER") && Deno.env.get("ELKS_API_PASSWORD")),
      enabledSmsTemplates,
    });
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
  if (!Array.isArray(body.rows) || body.rows.length < 1 || body.rows.length > 2000)
    return json({ error: "invalid_import" }, 400);
  const { data, error } = await admin.rpc("import_sirvoy_stays", {
    p_property: property.id,
    p_rows: body.rows,
  });
  if (error) {
    const reason = error.message.includes("booking_overlap")
      ? "booking_overlap"
      : error.message.includes("invalid_import")
        ? "invalid_import"
        : "import_failed";
    return json({ error: reason }, reason === "booking_overlap" ? 409 : 400);
  }
  return json({ ok: true, ...data });
});
