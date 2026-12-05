import { requestPublicCalendar } from "../_shared/calendar-transport.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isCronAuthorized } from "../_shared/cron-auth.ts";
import { guestNameFrom, isBlockEvent, parseIcs } from "../_shared/ics.ts";
import {
  classifyDisappearancePolicy,
  nextMissingObservation,
} from "../_shared/ical-reconciliation.ts";

// Synkar bokningar från iCal-källor. Auth sker med cron-hemlighet eller användar-JWT.
// Säkerhetsprincip: ett event som saknas i en enskild lyckad fetch är INTE bevis
// på avbokning. Inventory hålls stängd tills försvinnandet har bekräftats över tid.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function isPrivateHostname(hostname: string) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "::1" ||
    host.startsWith("fe80:") ||
    host.startsWith("fc") ||
    host.startsWith("fd")
  )
    return true;
  if (/^(0|10|127|169\.254|192\.168)\./.test(host)) return true;
  const match172 = host.match(/^172\.(\d+)\./);
  return Boolean(match172 && Number(match172[1]) >= 16 && Number(match172[1]) <= 31);
}

function safeFeedUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !isPrivateHostname(url.hostname)
    );
  } catch {
    return false;
  }
}

async function fetchFeed(
  initialUrl: string,
  options: { etag?: string | null; lastModified?: string | null; signal: AbortSignal },
) {
  let currentUrl = initialUrl;

  for (let redirects = 0; redirects <= 3; redirects++) {
    if (!safeFeedUrl(currentUrl)) throw new Error("otillåten kalender-URL");

    const headers: Record<string, string> = { "User-Agent": "StayBoost-iCal/1.0" };
    if (new URL(currentUrl).origin === new URL(initialUrl).origin && options.etag)
      headers["If-None-Match"] = options.etag;
    if (new URL(currentUrl).origin === new URL(initialUrl).origin && options.lastModified)
      headers["If-Modified-Since"] = options.lastModified;

    const response = await requestPublicCalendar(currentUrl, {
      signal: options.signal,
      headers,
    });

    if (!REDIRECT_STATUSES.has(response.status)) return response;

    await response.body?.cancel();
    const location = response.headers.get("location");
    if (!location) throw new Error("ogiltig kalender-omdirigering");
    const nextUrl = new URL(location, currentUrl).toString();
    if (!safeFeedUrl(nextUrl)) throw new Error("otillåten kalender-omdirigering");
    currentUrl = nextUrl;
  }

  throw new Error("för många kalender-omdirigeringar");
}

function assertCalendarDocument(rawCalendar: string) {
  if (!/BEGIN:VCALENDAR(?:\r?\n|$)/i.test(rawCalendar) || !/END:VCALENDAR/i.test(rawCalendar)) {
    throw new Error("svaret är inte en giltig iCal-kalender");
  }
}

async function readCalendar(response: Response) {
  const maxBytes = 2_000_000;
  if (Number(response.headers.get("content-length") ?? 0) > maxBytes) {
    await response.body?.cancel();
    throw new Error("kalenderfilen är för stor");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("kalenderfilen är tom");
  const decoder = new TextDecoder();
  let bytes = 0;
  let rawCalendar = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new Error("kalenderfilen är för stor");
      }
      rawCalendar += decoder.decode(value, { stream: true });
    }
    rawCalendar += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  assertCalendarDocument(rawCalendar);
  const events = parseIcs(rawCalendar);
  const started = rawCalendar.match(/^BEGIN:VEVENT\r?$/gim)?.length ?? 0;
  const ended = rawCalendar.match(/^END:VEVENT\r?$/gim)?.length ?? 0;
  if (started !== ended || events.length !== started) {
    throw new Error("kalendern innehåller ofullständiga bokningshändelser");
  }
  if (new Set(events.map((event) => event.uid)).size !== events.length) {
    throw new Error("kalendern innehåller dubbla händelseidentifierare");
  }
  return events;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  let ownerFilter: string | null = null;
  const cronSecret = req.headers.get("x-cron-secret");
  if (!(await isCronAuthorized(admin, cronSecret))) {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "unauthorized" }, 401);
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData, error } = await userClient.auth.getUser();
    if (error || !userData?.user) return json({ error: "unauthorized" }, 401);
    ownerFilter = userData.user.id;
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body;
  try {
    body = req.body ? await req.json() : {};
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return json({ error: "invalid_request" }, 400);
  if (body.action === "check_source") {
    if (typeof body.sourceId !== "string" || typeof body.propertyId !== "string")
      return json({ error: "invalid_request" }, 400);
    let target = admin
      .from("ical_sources")
      .select("url, properties!inner(owner_id)")
      .eq("id", body.sourceId)
      .eq("property_id", body.propertyId);
    if (ownerFilter) target = target.eq("properties.owner_id", ownerFilter);
    const { data: source, error } = await target.maybeSingle();
    if (error) return json({ error: "check_unavailable" }, 503);
    if (!source) return json({ error: "source_not_found" }, 404);
    // A diagnostic reads only the stored export. It never claims a source,
    // imports events or certifies inventory, even if the feed can be read.
    try {
      const response = await fetchFeed(source.url, { signal: AbortSignal.timeout(15000) });
      if (!response.ok) {
        await response.body?.cancel();
        return json({ readable: false, httpStatus: response.status });
      }
      const events = await readCalendar(response);
      return json({ readable: true, events: events.length });
    } catch {
      return json({ readable: false });
    }
  }
  if (body.action !== undefined) return json({ error: "unknown_action" }, 400);

  let query = admin
    .from("ical_sources")
    .select(
      "id, property_id, unit_id, name, url, channel_type, paused, consecutive_failures, http_etag, http_last_modified, properties!inner(owner_id)",
    )
    .eq("paused", false);
  if (ownerFilter) query = query.eq("properties.owner_id", ownerFilter);
  if (body.propertyId !== undefined) {
    if (typeof body.propertyId !== "string" || !body.propertyId)
      return json({ error: "invalid_request" }, 400);
    query = query.eq("property_id", body.propertyId);
  }
  const { data: sources, error: sourceError } = await query;
  if (sourceError) return json({ error: sourceError.message }, 500);

  const today = new Date().toISOString().slice(0, 10);
  const results: Array<Record<string, unknown>> = [];

  for (const candidate of sources ?? []) {
    let source = candidate;
    let claimToken: string | null = null;
    let created = 0;
    let updated = 0;
    let cancelled = 0;
    let conflicts = 0;
    let protectedMissing = 0;
    try {
      const claim = await Promise.resolve(
        admin.rpc("claim_ical_sync", {
          p_source_id: source.id,
          p_owner_id: ownerFilter,
        }),
      ).catch(() => ({ data: null, error: true }));
      if (claim.error) throw new Error("kalendersynken kunde inte låsas");
      if (!claim.data) {
        results.push({
          source: source.name,
          ok: false,
          skipped: true,
          error: "synk pågår eller källan är pausad",
        });
        continue;
      }
      claimToken = claim.data.token;
      source = { ...source, ...claim.data.source };
      const writeBooking = async (
        bookingId: string | null,
        uid: string,
        patch: Record<string, unknown>,
      ) => {
        const result = await Promise.resolve(
          admin.rpc("write_ical_sync_booking", {
            p_source_id: source.id,
            p_token: claimToken,
            p_booking_id: bookingId,
            p_uid: uid,
            p_patch: patch,
          }),
        ).catch(() => ({ data: null, error: true }));
        if (result.error || !result.data)
          throw new Error("kalenderändringen kunde inte sparas med aktuellt synklås");
      };
      const finish = async (status: string, etag: string | null, lastModified: string | null) => {
        const result = await Promise.resolve(
          admin.rpc("finish_ical_sync", {
            p_source_id: source.id,
            p_token: claimToken,
            p_success: true,
            p_status: status,
            p_etag: etag,
            p_last_modified: lastModified,
          }),
        ).catch(() => ({ data: false, error: true }));
        if (result.error || result.data !== true)
          throw new Error("kalendersynken kunde inte färdigställas");
        claimToken = null;
      };
      if (!safeFeedUrl(source.url)) throw new Error("otillåten kalender-URL");

      const response = await fetchFeed(source.url, {
        etag: source.http_etag,
        lastModified: source.http_last_modified,
        signal: AbortSignal.timeout(15000),
      });

      const nowIso = new Date().toISOString();

      if (response.status === 304) {
        if (!source.http_etag && !source.http_last_modified) {
          throw new Error("kalendern måste hämtas fullständigt efter ofärdig synk");
        }
        await finish("ok (304 not modified)", source.http_etag, source.http_last_modified);
        results.push({
          source: source.name,
          ok: true,
          notModified: true,
          created: 0,
          updated: 0,
          cancelled: 0,
          conflicts: 0,
          protectedMissing: 0,
        });
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`HTTP ${response.status}`);
      }
      const parsedEvents = await readCalendar(response);
      // Sirvoy exports real unavailable dates as Closed events. Keep these out
      // of customer bookings, but apply them through the same fenced attempt.
      const blockEvents =
        source.channel_type === "sirvoy" ? parsedEvents.filter((event) => isBlockEvent(event)) : [];
      for (const event of blockEvents) {
        const block = await Promise.resolve(
          admin.rpc("write_ical_sync_block", {
            p_source_id: source.id,
            p_token: claimToken,
            p_uid: event.uid,
            p_start: event.startDate,
            p_end: event.endDate,
            p_cancelled: event.status === "CANCELLED",
          }),
        ).catch(() => ({ data: null, error: true }));
        if (block.error) throw new Error("kalenderns stängda datum kunde inte sparas");
      }
      let protectedMissingBlocks = 0;
      if (source.channel_type === "sirvoy") {
        const missing = await Promise.resolve(
          admin.rpc("count_missing_ical_sync_blocks", {
            p_source_id: source.id,
            p_token: claimToken,
            p_seen_uids: blockEvents.map((event) => event.uid),
          }),
        ).catch(() => ({ data: null, error: true }));
        if (missing.error || !Number.isInteger(missing.data) || missing.data < 0) {
          throw new Error("kalenderns tidigare stängningar kunde inte kontrolleras");
        }
        protectedMissingBlocks = missing.data;
      }
      const reservationEvents = parsedEvents.filter((event) => !isBlockEvent(event));
      const activeEvents = reservationEvents.filter((event) => event.status !== "CANCELLED");
      const explicitCancelledEvents = reservationEvents.filter(
        (event) => event.status === "CANCELLED",
      );

      const { data: existing, error: existingError } = await admin
        .from("bookings")
        .select(
          "id, ical_uid, guest_name, checkin_date, checkout_date, status, ical_missing_since, ical_missing_count, ical_cancelled_at, ical_cancel_reason, source_accommodation_record_id",
        )
        .eq("ical_source_id", source.id);
      if (existingError) throw existingError;

      const byUid = new Map((existing ?? []).map((booking) => [booking.ical_uid, booking]));
      const activeUids = new Set(activeEvents.map((event) => event.uid));
      const explicitCancelledUids = new Set(explicitCancelledEvents.map((event) => event.uid));

      for (const event of activeEvents) {
        const previous = byUid.get(event.uid);
        if (!previous) {
          // Externa krockar måste importeras, inte döljas. BP-1:s DB-lås serialiserar
          // skrivningen men tillåter extern source truth att representeras.
          if (source.unit_id) {
            const { data: overlapping, error: overlapError } = await admin
              .from("bookings")
              .select("id")
              .eq("unit_id", source.unit_id)
              .eq("status", "confirmed")
              .lt("checkin_date", event.endDate)
              .gt("checkout_date", event.startDate)
              .limit(1);
            if (overlapError) throw overlapError;
            if ((overlapping ?? []).length > 0) conflicts++;
          }

          await writeBooking(null, event.uid, {
            guest_name: guestNameFrom(event.summary),
            checkin_date: event.startDate,
            checkout_date: event.endDate,
            ical_missing_since: null,
            ical_missing_count: 0,
            ical_cancelled_at: null,
            ical_cancel_reason: null,
          });
          created++;
          continue;
        }

        const patch: Record<string, unknown> = {};
        if (previous.checkin_date !== event.startDate) patch.checkin_date = event.startDate;
        if (previous.checkout_date !== event.endDate) patch.checkout_date = event.endDate;
        if (previous.status !== "confirmed") patch.status = "confirmed";
        if (!previous.guest_name && guestNameFrom(event.summary)) {
          patch.guest_name = guestNameFrom(event.summary);
        }
        if (previous.ical_missing_since) patch.ical_missing_since = null;
        if ((previous.ical_missing_count ?? 0) !== 0) patch.ical_missing_count = 0;
        if (previous.ical_cancelled_at) patch.ical_cancelled_at = null;
        if (previous.ical_cancel_reason) patch.ical_cancel_reason = null;

        if (Object.keys(patch).length > 0) {
          await writeBooking(previous.id, event.uid, patch);
          updated++;
        }
      }

      // STATUS:CANCELLED är uttryckligt källbevis och kan behandlas direkt.
      for (const event of explicitCancelledEvents) {
        const previous = byUid.get(event.uid);
        if (!previous || previous.status === "cancelled") continue;
        await writeBooking(previous.id, event.uid, {
          status: "cancelled",
          ical_missing_since: null,
          ical_missing_count: 0,
          ical_cancelled_at: nowIso,
          ical_cancel_reason: "explicit",
        });
        cancelled++;
      }

      const futureConfirmed = (existing ?? []).filter(
        (booking) =>
          booking.ical_uid &&
          booking.status === "confirmed" &&
          booking.checkin_date >= today &&
          !explicitCancelledUids.has(booking.ical_uid),
      );
      const missingCandidates = futureConfirmed.filter(
        (booking) => booking.ical_uid && !activeUids.has(booking.ical_uid),
      );
      const disappearancePolicy = classifyDisappearancePolicy({
        channelType: source.channel_type,
        activeFeedEvents: activeEvents.length,
        confirmedFutureBookings: futureConfirmed.length,
        missingCandidates: missingCandidates.length,
      });

      for (const booking of missingCandidates) {
        const decision = nextMissingObservation({
          previousMissingSince: booking.ical_missing_since,
          previousMissingCount: booking.ical_missing_count,
          nowIso,
          policy: disappearancePolicy,
          sourceLinked: Boolean(booking.source_accommodation_record_id),
        });
        const patch: Record<string, unknown> = {
          ical_missing_since: decision.missingSince,
          ical_missing_count: decision.missingCount,
        };
        if (decision.shouldCancel) {
          patch.status = "cancelled";
          patch.ical_cancelled_at = nowIso;
          patch.ical_cancel_reason = "disappearance";
          cancelled++;
        } else {
          protectedMissing++;
        }
        await writeBooking(booking.id, booking.ical_uid, patch);
      }

      await finish(
        `ok (${activeEvents.length} aktiva event${blockEvents.length ? `, ${blockEvents.length} kalenderstängningar` : ""}, +${created} nya, ${updated} uppdaterade, ${cancelled} avbokade${protectedMissing > 0 ? `, ⚠ ${protectedMissing} försvinnanden skyddade (${disappearancePolicy})` : ""}${conflicts > 0 ? `, ⚠ ${conflicts} konflikter importerade` : ""}${protectedMissingBlocks > 0 ? `, ⚠ ${protectedMissingBlocks} kalenderstängningar saknas och behålls för granskning` : ""})`,
        protectedMissingBlocks > 0 ? null : response.headers.get("etag"),
        protectedMissingBlocks > 0 ? null : response.headers.get("last-modified"),
      );
      results.push({
        source: source.name,
        ok: true,
        created,
        updated,
        cancelled,
        conflicts,
        protectedMissing,
        disappearancePolicy: missingCandidates.length > 0 ? disappearancePolicy : undefined,
        calendarBlocks: blockEvents.length,
        protectedMissingBlocks,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (claimToken) {
        // A failed result write cannot preserve old freshness: claim already
        // cleared it. A lost claim must not change its successor's result.
        const failure = await Promise.resolve(
          admin.rpc("finish_ical_sync", {
            p_source_id: source.id,
            p_token: claimToken,
            p_success: false,
            p_status: `fel: ${message}`.slice(0, 2048),
            p_etag: null,
            p_last_modified: null,
          }),
        ).catch(() => ({ data: false, error: true }));
        if (failure.error || failure.data !== true) {
          results.push({
            source: source.name,
            ok: false,
            error: "synken avbröts; kalendertillgängligheten kunde inte bekräftas",
          });
          continue;
        }
      }
      results.push({ source: source.name, ok: false, error: message });
    }
  }

  const synced = results.filter((result) => result.ok === true).length;
  const skipped = results.filter((result) => result.skipped === true).length;
  return json({
    attempted: results.length,
    synced,
    skipped,
    failed: results.length - synced - skipped,
    results,
  });
});
