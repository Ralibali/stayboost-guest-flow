import { reviewCalendar } from "@/lib/ical-review";
import { bookingConflicts } from "@/lib/operator-bookings";
import { propertyDay } from "@/lib/property-dates";
import type { Booking } from "@/lib/supabase";
type Inventory = Pick<
  Booking,
  "source" | "id" | "unit_id" | "status" | "checkin_date" | "checkout_date"
>;
import { useEffect, useState } from "react";
import {
  icalSourceFresh,
  type IcalFreshnessSource,
} from "../../../supabase/functions/_shared/ical-freshness";
import { collectPages } from "../../../supabase/functions/_shared/pagination";
import { supabase, type Unit } from "@/lib/supabase";

export function useCalendarReadiness({
  propertyId,
  units,
  refresh,
}: {
  propertyId: string | undefined;
  units: Pick<Unit, "id" | "active" | "name">[];
  refresh: number;
}) {
  const [snapshot, setSnapshot] = useState<{
    propertyId: string;
    refresh: number;
    rows: IcalFreshnessSource[];
    clashes: number;
    error: boolean;
  } | null>(null);
  const current =
    snapshot?.propertyId === propertyId && snapshot?.refresh === refresh ? snapshot : null;
  const error = current?.error;
  const sources = current && !error ? current.rows : null;
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function load() {
      const client = supabase;
      if (!client || loading || !propertyId) return;
      loading = true;
      try {
        const [rows, bookings] = await Promise.all([
          collectPages<IcalFreshnessSource>((from, to) =>
            client
              .from("ical_sources")
              .select("property_id,unit_id,paused,last_success_at,consecutive_failures")
              .eq("property_id", propertyId)
              .is("retired_at", null)
              .order("id")
              .range(from, to)
              .abortSignal(controller.signal),
          ),
          collectPages<Inventory>((from, to) =>
            client
              .from("bookings")
              .select("id,unit_id,status,checkin_date,checkout_date,source")
              .eq("property_id", propertyId)
              .eq("status", "confirmed")
              .gt("checkout_date", propertyDay())
              .order("id")
              .range(from, to)
              .abortSignal(controller.signal),
          ),
        ]);
        const { visible } = await reviewCalendar(bookings, propertyId);
        if (!controller.signal.aborted)
          setSnapshot({
            propertyId,
            refresh,
            rows,
            clashes: bookingConflicts(visible).size,
            error: false,
          });
      } catch {
        if (!controller.signal.aborted) {
          setSnapshot({ propertyId, refresh, rows: [], clashes: 0, error: true });
        }
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [propertyId, refresh]);
  const active = units.filter((u) => u.active);
  const connected = active.filter((unit) => sources?.some((s) => s.unit_id === unit.id));
  const blocked = connected.filter((unit) =>
    sources?.some((s) => s.unit_id === unit.id && !icalSourceFresh(s)),
  );
  const detail = error
    ? "Kalenderstatus kunde inte hämtas. Uppdatera för att försöka igen."
    : !sources
      ? "Kontrollerar kalenderkällorna…"
      : blocked.length
        ? `Direktbokning spärrad för ${blocked.map((unit) => unit.name).join(", ")}.`
        : connected.length
          ? `Alla anslutna kalendrar för ${connected.length} av ${active.length} aktiva boenden är aktuella.`
          : "Inga iCal-källor är kopplade till de aktiva boendena.";
  return {
    loading: !current,
    error,
    detail,
    ok: !!sources && blocked.length === 0,
    clashes: current?.clashes ?? 0,
  };
}
