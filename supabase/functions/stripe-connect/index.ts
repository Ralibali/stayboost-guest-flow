import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { stripeConfigForProperty, stripeConnectConfig } from "../_shared/stripe-config.ts";
import {
  connectClientId,
  createConnectedAccount,
  createOnboardingLink,
  oauthAuthorizeUrl,
  randomToken,
  retrieveConnectedAccount,
} from "../_shared/stripe-connect.ts";

// StayBoost: a place connects its own Stripe account, so guests' card
// payments go straight to the owner (verify_jwt = true, owner only).
//   status  — whether the place is connected and can take card payments
//   onboard — creates a new account if needed and returns Stripe's one-time
//             onboarding link
//   link    — returns Stripe's page where the owner approves StayBoost on an
//             account they already have (Stripe Connect OAuth); Stripe then
//             sends them to stripe-connect-oauth
//   finish  — saves the account that stripe-connect-oauth received, for the
//             owner who started, once

type Action = "status" | "onboard" | "link" | "finish";
const ACTIONS: Action[] = ["status", "onboard", "link", "finish"];
const TOKEN = /^[a-f0-9]{64}$/;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type AccountRow = {
  property_id: string;
  stripe_account_id: string;
  livemode: boolean;
  charges_enabled: boolean;
  details_submitted: boolean;
  payouts_enabled: boolean;
  /** Missing until the existing-account migration has run. */
  connected_via?: string;
};

function publicAppUrl(value: string | undefined) {
  try {
    const parsed = new URL(value ?? "");
    return parsed.protocol === "https:" ? parsed.origin : "https://stayboost.se";
  } catch {
    return "https://stayboost.se";
  }
}

function publicAccount(row: AccountRow | null) {
  return row
    ? {
        chargesEnabled: row.charges_enabled,
        detailsSubmitted: row.details_submitted,
        payoutsEnabled: row.payouts_enabled,
        connectedVia: row.connected_via === "oauth" ? "oauth" : "created",
      }
    : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "unauthorized" }, 401);
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: userData, error: userError } = await userClient.auth.getUser();
  const user = userData?.user;
  if (userError || !user) return json({ error: "unauthorized" }, 401);

  let body: { action?: Action; propertyId?: string; token?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  if (!body.action || !ACTIONS.includes(body.action)) return json({ error: "invalid_action" }, 400);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const env = (name: string) => Deno.env.get(name);
  const connect = stripeConnectConfig(env);
  const clientId = connectClientId(env("STRIPE_CONNECT_CLIENT_ID"));

  if (body.action === "finish") {
    if (typeof body.token !== "string" || !TOKEN.test(body.token))
      return json({ error: "invalid_token" }, 400);
    if (!connect) return json({ error: "connect_not_configured" }, 503);
    // The token reached only the browser that came back from Stripe. Only the
    // owner who started may use it, once, within 30 minutes.
    const { data: claimed, error: claimError } = await admin
      .from("stripe_oauth_requests")
      .update({ finished_at: new Date().toISOString() })
      .eq("finish_token", body.token)
      .eq("owner_id", user.id)
      .is("finished_at", null)
      .gt("created_at", new Date(Date.now() - 30 * 60_000).toISOString())
      .select("property_id, stripe_account_id, livemode")
      .maybeSingle();
    if (claimError) return json({ error: "database_unavailable" }, 503);
    if (!claimed?.stripe_account_id || claimed.livemode !== connect.livemode)
      return json({ error: "link_expired" }, 410);
    const { data: place, error: placeError } = await admin
      .from("properties")
      .select("id")
      .eq("id", claimed.property_id)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (placeError) return json({ error: "database_unavailable" }, 503);
    if (!place) return json({ error: "not_found" }, 404);
    try {
      const state = await retrieveConnectedAccount(connect.secretKey, claimed.stripe_account_id);
      const row: AccountRow = {
        property_id: place.id,
        stripe_account_id: state.stripeAccountId,
        livemode: connect.livemode,
        charges_enabled: state.chargesEnabled,
        details_submitted: state.detailsSubmitted,
        payouts_enabled: state.payoutsEnabled,
        connected_via: "oauth",
      };
      // Never replace the account that receives payments for this property.
      // An insert makes this true even if two onboarding flows finish together.
      const { error: saveError } = await admin
        .from("stripe_accounts")
        .insert({ ...row, updated_at: new Date().toISOString() });
      if (saveError?.code === "23505") {
        const { data: existing, error } = await admin
          .from("stripe_accounts")
          .select("property_id")
          .eq("property_id", place.id)
          .maybeSingle();
        if (error) return json({ error: "database_unavailable" }, 503);
        return json({ error: existing ? "property_already_connected" : "account_in_use" }, 409);
      }
      if (saveError) return json({ error: "database_unavailable" }, 503);
      return json({ ok: true, account: publicAccount(row) });
    } catch (error) {
      console.error("Stripe Connect link failed", error);
      return json({ error: "link_failed" }, 502);
    }
  }

  if (typeof body.propertyId !== "string" || !body.propertyId)
    return json({ error: "missing_property" }, 400);
  const { data: property, error: propertyError } = await admin
    .from("properties")
    .select("id, name")
    .eq("id", body.propertyId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (propertyError) return json({ error: "database_unavailable" }, 503);
  if (!property) return json({ error: "not_found" }, 404);

  // Today's card payments for this place may go to StayBoost's own account.
  const legacy = Boolean(stripeConfigForProperty(property.id, env));
  // All columns, so this works before and after the existing-account migration.
  const { data: stored, error: readError } = await admin
    .from("stripe_accounts")
    .select("*")
    .eq("property_id", property.id)
    .maybeSingle();
  if (readError) return json({ error: "database_unavailable" }, 503);
  // An account made with test keys is not this one once live keys are in use.
  let row =
    stored && connect && stored.livemode === connect.livemode ? (stored as AccountRow) : null;

  if (body.action === "status") {
    if (row && connect) {
      try {
        const state = await retrieveConnectedAccount(connect.secretKey, row.stripe_account_id);
        const { data: updated, error: updateError } = await admin
          .from("stripe_accounts")
          .update({
            charges_enabled: state.chargesEnabled,
            details_submitted: state.detailsSubmitted,
            payouts_enabled: state.payoutsEnabled,
            updated_at: new Date().toISOString(),
          })
          .eq("property_id", property.id)
          .eq("stripe_account_id", row.stripe_account_id)
          .select("*")
          .maybeSingle();
        if (!updateError && updated) row = updated as AccountRow;
      } catch (error) {
        // The stored state is the best answer while Stripe cannot be reached.
        console.error("Stripe Connect status refresh failed", error);
      }
    }
    return json({
      available: Boolean(connect),
      oauthAvailable: Boolean(connect && clientId),
      legacy,
      account: publicAccount(row),
    });
  }

  if (!connect) return json({ error: "connect_not_configured" }, 503);

  if (body.action === "link") {
    if (!clientId) return json({ error: "connect_not_configured" }, 503);
    if (row) return json({ error: "property_already_connected" }, 409);
    let redirectUri: string;
    try {
      const supabaseUrl = new URL(Deno.env.get("SUPABASE_URL") ?? "");
      if (supabaseUrl.protocol !== "https:") throw new Error("insecure");
      redirectUri = `${supabaseUrl.origin}/functions/v1/stripe-connect-oauth`;
    } catch {
      return json({ error: "connect_not_configured" }, 503);
    }
    const state = randomToken();
    const { error: requestError } = await admin
      .from("stripe_oauth_requests")
      .insert({ state, owner_id: user.id, property_id: property.id });
    if (requestError) return json({ error: "database_unavailable" }, 503);
    return json({
      url: oauthAuthorizeUrl({
        clientId,
        state,
        redirectUri,
        email: user.email ?? null,
        businessName: property.name,
      }),
    });
  }

  // An account the owner linked is theirs to finish in their own Stripe.
  if (row?.connected_via === "oauth") return json({ error: "managed_in_stripe" }, 409);
  try {
    let accountId = row?.stripe_account_id ?? null;
    if (!accountId) {
      const created = await createConnectedAccount({
        secretKey: connect.secretKey,
        propertyId: property.id,
        ownerId: user.id,
        email: user.email ?? null,
        businessName: property.name,
      });
      const { error: saveError } = await admin.from("stripe_accounts").insert({
        property_id: property.id,
        stripe_account_id: created.stripeAccountId,
        livemode: connect.livemode,
        charges_enabled: created.chargesEnabled,
        details_submitted: created.detailsSubmitted,
        payouts_enabled: created.payoutsEnabled,
        updated_at: new Date().toISOString(),
      });
      if (saveError?.code === "23505") {
        const { data: existing, error } = await admin
          .from("stripe_accounts")
          .select("*")
          .eq("property_id", property.id)
          .maybeSingle();
        if (error) return json({ error: "database_unavailable" }, 503);
        if (
          !existing ||
          existing.stripe_account_id !== created.stripeAccountId ||
          existing.livemode !== connect.livemode ||
          existing.connected_via === "oauth"
        )
          return json({ error: "property_already_connected" }, 409);
      } else if (saveError) {
        throw new Error(saveError.message);
      }
      accountId = created.stripeAccountId;
    }
    const appUrl = publicAppUrl(Deno.env.get("PUBLIC_APP_URL"));
    const url = await createOnboardingLink({
      secretKey: connect.secretKey,
      accountId,
      refreshUrl: `${appUrl}/app/installningar?stripe=refresh`,
      returnUrl: `${appUrl}/app/installningar?stripe=return`,
    });
    return json({ url });
  } catch (error) {
    console.error("Stripe Connect onboarding failed", error);
    return json({ error: "onboarding_failed" }, 502);
  }
});
