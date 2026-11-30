import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { stockholmDay } from "../_shared/guest-stay.ts";
import { authorizeOperations } from "../_shared/operations-feed.ts";
import { checkInRequestIds, type CheckInResult } from "../_shared/operations-checkin.ts";

// The property website reports a guest's own check-in, and StayBoost marks the
// stay as checked in. Server-to-server only, with the same bearer token and
// property scope as operations-feed (OPERATIONS_FEED_TOKEN,
// OPERATIONS_FEED_PROPERTY_SLUG). Only a confirmed stay that includes today and
// is still expected changes; the host's own choices are never overwritten.

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const auth = await authorizeOperations(
    req.headers.get("authorization"),
    Deno.env.get("OPERATIONS_FEED_TOKEN"),
    Deno.env.get("OPERATIONS_FEED_PROPERTY_SLUG"),
    () => admin.rpc("operations_feed_vault_config"),
  );
  if ("error" in auth) {
    if (auth.error === "unauthorized") return json({ error: auth.error }, 401);
    return json({ error: "not_configured" }, 503);
  }
  const { slug } = auth;

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    // Answered below as an invalid request.
  }
  const ids = checkInRequestIds(body);
  if (!ids) return json({ error: "invalid_request" }, 400);

  const { data: property, error: propertyError } = await admin
    .from("properties")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (propertyError) return json({ error: "unavailable" }, 503);
  if (!property) return json({ error: "not_configured" }, 503);

  const { data, error } = await admin.rpc("website_check_in", {
    p_property_id: property.id,
    p_booking_ids: ids,
    p_today: stockholmDay(),
  });
  if (error) {
    console.error("website_check_in failed", error.message);
    return json({ error: "unavailable" }, 503);
  }
  return json({ results: (data ?? []) as CheckInResult[] });
});
