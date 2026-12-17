import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { stripeConfigForProperty, stripeConnectConfig } from "../_shared/stripe-config.ts";
import {
  createConnectedAccount,
  createOnboardingLink,
  retrieveConnectedAccount,
} from "../_shared/stripe-connect.ts";

// StayBoost: a place connects its own Stripe account, so guests' card
// payments go straight to the owner (verify_jwt = true, owner only).
//   status  — whether the place is connected and can take card payments
//   onboard — creates the account if needed and returns Stripe's one-time
//             onboarding link

type Action = "status" | "onboard";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const ROW_COLUMNS =
  "property_id, stripe_account_id, livemode, charges_enabled, details_submitted, payouts_enabled";

type AccountRow = {
  property_id: string;
  stripe_account_id: string;
  livemode: boolean;
  charges_enabled: boolean;
  details_submitted: boolean;
  payouts_enabled: boolean;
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

  let body: { action?: Action; propertyId?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  if (body.action !== "status" && body.action !== "onboard")
    return json({ error: "invalid_action" }, 400);
  if (typeof body.propertyId !== "string" || !body.propertyId)
    return json({ error: "missing_property" }, 400);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: property, error: propertyError } = await admin
    .from("properties")
    .select("id, name")
    .eq("id", body.propertyId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (propertyError) return json({ error: "database_unavailable" }, 503);
  if (!property) return json({ error: "not_found" }, 404);

  const env = (name: string) => Deno.env.get(name);
  const connect = stripeConnectConfig(env);
  const { data: stored, error: readError } = await admin
    .from("stripe_accounts")
    .select(ROW_COLUMNS)
    .eq("property_id", property.id)
    .maybeSingle();
  if (readError) return json({ error: "database_unavailable" }, 503);
  // Match booking-engine: only a property with no mapping uses the legacy merchant.
  const legacy = !stored && Boolean(stripeConfigForProperty(property.id, env));
  // Test and live environments must use separate databases. Never replace a
  // persisted account when someone accidentally configures the other mode.
  if (stored && connect && stored.livemode !== connect.livemode)
    return json({ error: "stripe_account_mode_mismatch" }, 409);
  let row = stored && connect ? (stored as AccountRow) : null;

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
          .eq("livemode", connect.livemode)
          .select(ROW_COLUMNS)
          .maybeSingle();
        if (updateError || !updated) return json({ error: "account_state_unavailable" }, 503);
        row = updated as AccountRow;
      } catch {
        // Cached flags do not prove that Stripe still allows payments/payouts.
        console.error("Stripe Connect status refresh failed");
        return json({ error: "account_state_unavailable" }, 503);
      }
    }
    return json({ available: Boolean(connect), legacy, account: publicAccount(row) });
  }

  if (!connect) return json({ error: "connect_not_configured" }, 503);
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
      // Never overwrite an account if another onboarding request won the race.
      const { error: saveError } = await admin.from("stripe_accounts").insert({
        property_id: property.id,
        stripe_account_id: created.stripeAccountId,
        livemode: connect.livemode,
        charges_enabled: created.chargesEnabled,
        details_submitted: created.detailsSubmitted,
        payouts_enabled: created.payoutsEnabled,
        updated_at: new Date().toISOString(),
      });
      if (saveError) throw new Error(saveError.message);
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
  } catch {
    console.error("Stripe Connect onboarding failed");
    return json({ error: "onboarding_failed" }, 502);
  }
});
