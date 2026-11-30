import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { collectPages } from "../_shared/pagination.ts";
import { stockholmDay } from "../_shared/guest-stay.ts";
import {
  authorizeOperations,
  feedWindow,
  projectOperationsFeed,
  type FeedAddonRow,
  type FeedBookingRow,
  type FeedOperationRow,
  type FeedPurchaseRow,
  type FeedUnitRow,
} from "../_shared/operations-feed.ts";

// Read-only booking feed for the property website's operations tools.
// Server-to-server only: no CORS headers, a bearer token and one property scope
// configured as Edge secrets (OPERATIONS_FEED_TOKEN, OPERATIONS_FEED_PROPERTY_SLUG).

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const BOOKING_COLUMNS =
  "id, unit_id, source, external_id, status, guest_name, guest_email, guest_phone, checkin_date, checkout_date, guests, adults, children_ages, internal_notes, payment_status, payment_method, payment_amount, quote_snapshot, stay_status, created_at, updated_at";

Deno.serve(async (req) => {
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405);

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
    return json({ error: "feed_not_configured" }, 503);
  }
  const { slug } = auth;

  const url = new URL(req.url);
  const window = feedWindow(
    stockholmDay(),
    url.searchParams.get("from"),
    url.searchParams.get("to"),
  );
  if (!window) return json({ error: "invalid_window" }, 400);

  const { data: property, error: propertyError } = await admin
    .from("properties")
    .select("id, slug, name")
    .eq("slug", slug)
    .maybeSingle();
  if (propertyError) return json({ error: "feed_unavailable" }, 503);
  // A renamed or missing property fails closed instead of serving another one.
  if (!property) return json({ error: "feed_not_configured" }, 503);

  try {
    const [units, bookings] = await Promise.all([
      collectPages<FeedUnitRow>((from, to) =>
        admin
          .from("units")
          .select("id, name, external_ref")
          .eq("property_id", property.id)
          .order("id")
          .range(from, to),
      ),
      collectPages<FeedBookingRow>((from, to) =>
        admin
          .from("bookings")
          .select(BOOKING_COLUMNS)
          .eq("property_id", property.id)
          .in("status", ["confirmed", "cancelled"])
          .lt("checkin_date", window.to)
          .gte("checkout_date", window.from)
          .order("checkin_date")
          .order("id")
          .range(from, to),
      ),
    ]);

    const ids = bookings.map((booking) => booking.id);
    const purchases: FeedPurchaseRow[] = [];
    const operations: FeedOperationRow[] = [];
    // Keep each request's id list well below URL limits.
    for (let index = 0; index < ids.length; index += 150) {
      const chunk = ids.slice(index, index + 150);
      const [chunkPurchases, chunkOperations] = await Promise.all([
        collectPages<FeedPurchaseRow>((from, to) =>
          admin
            .from("booking_addons")
            .select("booking_id, addon_id, quantity, unit_price")
            .in("booking_id", chunk)
            .order("booking_id")
            .order("addon_id")
            .range(from, to),
        ),
        collectPages<FeedOperationRow>((from, to) =>
          admin
            .from("stay_operations")
            .select("booking_id, kind, title, due_date, status, details")
            .eq("property_id", property.id)
            .eq("kind", "addon")
            .in("booking_id", chunk)
            .order("booking_id")
            .order("due_date")
            .order("id")
            .range(from, to),
        ),
      ]);
      purchases.push(...chunkPurchases);
      operations.push(...chunkOperations);
    }

    const addonIds = [...new Set(purchases.map((purchase) => purchase.addon_id))];
    const addons = addonIds.length
      ? await collectPages<FeedAddonRow>((from, to) =>
          admin
            .from("addons")
            .select("id, name, price_type, fulfillment_type")
            .eq("property_id", property.id)
            .in("id", addonIds)
            .order("id")
            .range(from, to),
        )
      : [];

    return json(
      projectOperationsFeed({
        property: { slug: property.slug, name: property.name },
        window,
        generatedAt: new Date().toISOString(),
        units,
        bookings,
        purchases,
        addons,
        operations,
      }),
    );
  } catch {
    // A partial feed could make the consumer miss an occupied tent. Fail whole.
    return json({ error: "feed_unavailable" }, 503);
  }
});
