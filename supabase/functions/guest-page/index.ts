import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { guestAccessAllowed, guestAddon, stayPhase, stockholmDay } from "../_shared/guest-stay.ts";
import { pendingCheckoutAllowed, resumeCheckout } from "../_shared/guest-checkout.ts";
import { stripeConfigForProperty } from "../_shared/stripe-config.ts";
import { projectPropertyGuestInfo } from "../_shared/property-guest-info.ts";
import { buildReceipt } from "../_shared/receipt.ts";
import { cancellationQuote } from "../_shared/cancellation.ts";
import {
  guestCancellationEmail,
  hostCancellationEmail,
  type CancellationEmailFacts,
} from "../_shared/cancellation-email.ts";
import { buildEmailRequest, getEmailProvider } from "../_shared/email-provider.ts";
import { appBaseUrl } from "../_shared/app-url.ts";
import { expireCheckoutSession } from "../_shared/stripe.ts";
import {
  applyGuestCancellation,
  PaymentTransitionError,
  refundAmountSek,
  supabasePaymentStore,
} from "../_shared/payment-lifecycle.ts";
import { refundStripeBooking } from "../_shared/stripe-refund-flow.ts";

// Publik gästsida. Tokenen i länken är nyckeln; endast kuraterade fält lämnar servern.
// Gästen kan avboka själv när anläggningen har slagit på det, enligt villkoren
// som gällde när bokningen gjordes. Återbetalningen sker direkt för kort; Swish
// återbetalas av värden.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const BOOKING_COLUMNS =
  "id, external_id, unit_id, property_id, source, stay_status, guest_name, guest_email, checkin_date, checkout_date, created_at, status, payment_method, payment_status, payment_amount, payment_ref, payment_expires_at, payment_paid_at, payment_refunded_at, quote_snapshot, stripe_session_id";
const PROPERTY_COLUMNS =
  "name, slug, checkin_time, checkout_time, directions, guest_info_translations, wifi_name, wifi_password, house_rules, contact_phone, contact_email, chat_email, swish_number";
const RECEIPT_COLUMNS = "legal_name, org_number, vat_number, legal_address, accommodation_vat_rate";
const UNIT_COLUMNS = "unit:units(name, door_code, checkin_instructions)";

// Newest first. Until a migration has run its columns do not exist; the page
// then works as before and the newer feature simply stays off.
const SELECTS = [
  `${BOOKING_COLUMNS}, guest_cancelled_at, payment_refund_amount, ${UNIT_COLUMNS}, property:properties(${PROPERTY_COLUMNS}, ${RECEIPT_COLUMNS}, cancellation_policy)`,
  `${BOOKING_COLUMNS}, ${UNIT_COLUMNS}, property:properties(${PROPERTY_COLUMNS}, ${RECEIPT_COLUMNS})`,
  `${BOOKING_COLUMNS}, ${UNIT_COLUMNS}, property:properties(${PROPERTY_COLUMNS})`,
];

const LANGS = ["sv", "en", "de", "da", "no"] as const;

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
  let expectedRefund: unknown = undefined;
  if (req.method === "POST") {
    try {
      const body = await req.json();
      token = token || body?.token || "";
      action = body?.action ?? "view";
      expectedRefund = body?.expectedRefund;
    } catch {
      // Tom body är okej.
    }
  }
  if (!["view", "resume_payment", "cancel", "arrival"].includes(action))
    return json({ error: "invalid_action" }, 400);
  if (!/^[0-9a-f]{24}$/.test(token)) return json({ error: "invalid_token" }, 400);

  const env = (name: string) => Deno.env.get(name);
  const admin = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!);
  if (action === "arrival") {
    if (req.method !== "POST") return json({ error: "invalid_action" }, 400);
    const { data: reported, error: reportError } = await admin.rpc("report_guest_arrival", {
      p_token: token,
    });
    if (reportError) return json({ error: "arrival_unavailable" }, 503);
    return reported === true
      ? json({ reported: true })
      : json({ error: "arrival_unavailable" }, 409);
  }
  // deno-lint-ignore no-explicit-any
  let data: any = null;
  let error: { code?: string; message?: string } | null = null;
  for (const columns of SELECTS) {
    ({ data, error } = await admin
      .from("bookings")
      .select(columns)
      .eq("guest_token", token)
      .maybeSingle());
    if (error?.code !== "42703") break;
  }

  if (error) return json({ error: "server_error" }, 500);
  if (!data) return json({ error: "not_found" }, 404);
  // The place's own Stripe account the checkout was made on, if any. Read on
  // its own; a failed account lookup must not be interpreted as the platform.
  if (action !== "view" && data.payment_method === "stripe") {
    const { data: paidOn, error: accountError } = await admin
      .from("bookings")
      .select("stripe_account_id")
      .eq("id", data.id)
      .maybeSingle();
    if (accountError || !paidOn) return json({ error: "stripe_account_unavailable" }, 503);
    data.stripe_account_id = paidOn?.stripe_account_id ?? null;
  }
  if (action === "resume_payment") {
    try {
      const config = stripeConfigForProperty(data.property_id, env, data.stripe_account_id);
      if (!config) return json({ error: "checkout_unavailable" }, 503);
      const checkoutUrl = await resumeCheckout(data, config.secretKey);
      return checkoutUrl ? json({ checkoutUrl }) : json({ error: "checkout_not_pending" }, 409);
    } catch {
      return json({ error: "checkout_unavailable" }, 503);
    }
  }

  const one = <T>(value: T | T[] | null): T | null =>
    Array.isArray(value) ? (value[0] ?? null) : value;
  const unit = one(data.unit);
  const property = one(data.property);
  if (!property) return json({ error: "not_found" }, 404);

  const now = new Date();
  const quote = cancellationQuote(data, property.cancellation_policy, stockholmDay(now), now);

  if (action === "cancel") {
    if (!quote.available)
      return json({ error: "cancellation_unavailable", reason: quote.reason }, 409);
    // The guest confirmed a specific amount; a day boundary or payment since then
    // changes the terms, so the guest must see the new amount first.
    if (expectedRefund !== quote.refundAmount)
      return json({ error: "cancellation_changed", cancellation: quote }, 409);
    const stripeConfig =
      data.payment_method === "stripe"
        ? stripeConfigForProperty(data.property_id, env, data.stripe_account_id)
        : null;
    const store = supabasePaymentStore(admin, data.property_id);
    let expiredSessionId: string | null = null;
    try {
      if (data.payment_status === "pending" && data.stripe_session_id && stripeConfig) {
        try {
          await expireCheckoutSession(
            stripeConfig.secretKey,
            data.stripe_session_id,
            stripeConfig.stripeAccount,
          );
          expiredSessionId = data.stripe_session_id;
        } catch {
          /* A verified late payment is retained as refund_pending. */
        }
      }
      const result = await applyGuestCancellation(
        store,
        data.id,
        { expectedPaymentStatus: data.payment_status, refundAmount: quote.refundAmount },
        new Date().toISOString(),
      );
      if (result.duplicate) return json({ ok: true, duplicate: true });
      const cancelled = result.booking;
      if (
        cancelled.payment_method === "stripe" &&
        cancelled.payment_status === "expired" &&
        cancelled.stripe_session_id &&
        cancelled.stripe_session_id !== expiredSessionId &&
        stripeConfig
      ) {
        try {
          await expireCheckoutSession(
            stripeConfig.secretKey,
            cancelled.stripe_session_id,
            stripeConfig.stripeAccount,
          );
        } catch {
          /* As above. */
        }
      }
      let refund: CancellationEmailFacts["refund"] =
        cancelled.payment_status === "refund_pending" ? "pending" : "none";
      if (refund === "pending" && cancelled.payment_method === "stripe" && stripeConfig) {
        // A failure leaves refund_pending for the host to finish; the guest's
        // cancellation stands either way.
        const outcome = await refundStripeBooking({
          store,
          booking: data,
          stripeKey: stripeConfig.secretKey,
        });
        if (outcome.body.paymentStatus === "refunded") refund = "refunded";
        else if (!outcome.body.ok) console.error("guest_cancellation_refund_pending");
      }
      const snapshotLang = data.quote_snapshot?.language;
      const facts: CancellationEmailFacts = {
        lang: LANGS.includes(snapshotLang) ? snapshotLang : "sv",
        propertyName: property.name,
        guestName: data.guest_name ?? null,
        unitName: unit?.name ?? null,
        checkin: data.checkin_date,
        checkout: data.checkout_date,
        paymentRef: data.payment_ref ?? null,
        paidAmount: quote.paidAmount,
        refundAmount: quote.refundAmount,
        method: quote.method,
        refund,
        guestPageUrl: `${appBaseUrl(env("GUEST_PAGE_BASE_URL"), env("PUBLIC_APP_URL"))}/g/${token}`,
      };
      await sendCancellationEmails(env, data.id, facts, {
        guest: data.guest_email ?? null,
        host: property.contact_email ?? property.chat_email ?? null,
      });
      return json({ ok: true, duplicate: false, refundAmount: quote.refundAmount, refund });
    } catch (failure) {
      if (failure instanceof PaymentTransitionError)
        return json({ error: failure.code }, failure.status);
      return json({ error: "cancellation_failed" }, 503);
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
  const refunding = ["refund_pending", "refunded"].includes(data.payment_status);

  let arrival: "reported" | "available" | null = null;
  if (
    access &&
    data.unit_id &&
    data.stay_status === "expected" &&
    data.source !== "ical" &&
    data.checkin_date === stockholmDay() &&
    data.checkout_date > data.checkin_date
  ) {
    const { data: notice, error: noticeError } = await admin
      .from("guest_arrival_notices")
      .select("booking_id")
      .eq("booking_id", data.id)
      .eq("property_id", data.property_id)
      .eq("arrival_day", data.checkin_date)
      .maybeSingle();
    if (!noticeError) arrival = notice ? "reported" : "available";
  }
  return json({
    arrival,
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
      contact_email: property.contact_email ?? null,
      swish_number: property.swish_number,
      guestInfoTranslations: projectPropertyGuestInfo(property.guest_info_translations),
      wifi_name: access ? property.wifi_name : null,
      wifi_password: access ? property.wifi_password : null,
    },
    // Built only from the booking-time snapshot and only when it matches the payment.
    receipt: buildReceipt({ booking: data, unitName: unit?.name ?? null, property }),
    cancellation: quote,
    guestCancelledAt: data.guest_cancelled_at ?? null,
    payment: data.payment_status
      ? {
          method: data.payment_method,
          status: data.payment_status,
          amount: data.payment_amount,
          ref: data.payment_ref,
          expiresAt: data.payment_expires_at,
          canResume: pendingCheckoutAllowed(data),
          refundAmount: refunding ? refundAmountSek(data) : null,
        }
      : null,
  });
});

/** Best effort and after the cancellation: mail never undoes or blocks it. */
async function sendCancellationEmails(
  env: (name: string) => string | undefined,
  bookingId: string,
  facts: CancellationEmailFacts,
  to: { guest: string | null; host: string | null },
) {
  const config = getEmailProvider(env);
  if (!config) return;
  // Guests answer the host, not the sending address.
  const replyTo = to.host && /^[^\s<>@,]+@[^\s<>@,]+\.[^\s<>@,]+$/.test(to.host) ? to.host : null;
  const messages = [
    to.guest
      ? { id: `${bookingId}-guest`, email: to.guest, ...guestCancellationEmail(facts) }
      : null,
    to.host
      ? { id: `${bookingId}-host`, email: to.host, ...hostCancellationEmail(facts), host: true }
      : null,
  ];
  for (const message of messages) {
    if (!message) continue;
    try {
      const request = buildEmailRequest(config, {
        deliveryId: message.id,
        deliveryKind: "cancellation",
        fallbackSenderName: facts.propertyName,
        recipientEmail: message.email,
        subject: message.subject,
        text: message.text,
        ...("host" in message || !replyTo ? {} : { replyToEmail: replyTo }),
      });
      const response = await fetch(request.url, {
        ...request.options,
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
      });
      // Provider bodies may contain private details; neither read nor log them.
      await response.body?.cancel().catch(() => {});
      if (!response.ok) throw new Error("provider_rejected");
    } catch {
      console.error("guest_cancellation_email_failed");
    }
  }
}
