import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { stripeConnectConfig } from "../_shared/stripe-config.ts";
import { exchangeOAuthCode, randomToken } from "../_shared/stripe-connect.ts";

// Where Stripe sends the owner back after they approve StayBoost on a Stripe
// account they already have (Stripe Connect OAuth). A plain browser
// redirect, so verify_jwt = false; the state proves who started.
//
// Each state works once, within 15 minutes. The one-time code is exchanged
// here, on the server, exactly once: Stripe cuts the link if a code is used
// twice. The owner's browser then gets a finish token, and stripe-connect
// saves the account only for the logged-in owner who started.

const STATE = /^[a-f0-9]{64}$/;

function publicAppUrl(value: string | undefined) {
  try {
    const parsed = new URL(value ?? "");
    return parsed.protocol === "https:" ? parsed.origin : "https://stayboost.se";
  } catch {
    return "https://stayboost.se";
  }
}

Deno.serve(async (req) => {
  const appUrl = publicAppUrl(Deno.env.get("PUBLIC_APP_URL"));
  const back = (query: string) =>
    new Response(null, {
      status: 303,
      headers: {
        Location: `${appUrl}/app/installningar?${query}#kortbetalning`,
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  if (req.method !== "GET") return back("stripe=link_failed");
  const params = new URL(req.url).searchParams;
  const state = params.get("state") ?? "";
  if (!STATE.test(state)) return back("stripe=link_failed");
  const connect = stripeConnectConfig((name) => Deno.env.get(name));
  if (!connect) return back("stripe=link_failed");

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: request, error: claimError } = await admin
    .from("stripe_oauth_requests")
    .update({ returned_at: new Date().toISOString() })
    .eq("state", state)
    .is("returned_at", null)
    .gt("created_at", new Date(Date.now() - 15 * 60_000).toISOString())
    .select("id")
    .maybeSingle();
  if (claimError) return back("stripe=link_failed");
  if (!request) return back("stripe=link_expired");

  const refused = params.get("error");
  const code = params.get("code") ?? "";
  if (refused || !code) {
    await admin
      .from("stripe_oauth_requests")
      .update({ error: refused === "access_denied" ? "access_denied" : "missing_code" })
      .eq("id", request.id);
    return back(refused === "access_denied" ? "stripe=link_cancelled" : "stripe=link_failed");
  }

  try {
    const linked = await exchangeOAuthCode(connect.secretKey, code);
    if (linked.livemode !== connect.livemode) throw new Error("stripe_mode_mismatch");
    const finishToken = randomToken();
    const { error: saveError } = await admin
      .from("stripe_oauth_requests")
      .update({
        stripe_account_id: linked.stripeAccountId,
        livemode: linked.livemode,
        finish_token: finishToken,
      })
      .eq("id", request.id);
    if (saveError) throw new Error(saveError.message);
    return back(`stripe_link=${finishToken}`);
  } catch (error) {
    console.error("Stripe Connect OAuth failed", error instanceof Error ? error.message : error);
    await admin
      .from("stripe_oauth_requests")
      .update({ error: "exchange_failed" })
      .eq("id", request.id);
    return back("stripe=link_failed");
  }
});
