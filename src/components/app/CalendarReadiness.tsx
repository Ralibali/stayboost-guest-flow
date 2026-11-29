import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  icalSourceFresh,
  type IcalFreshnessSource,
} from "../../../supabase/functions/_shared/ical-freshness";
import { collectPages } from "../../../supabase/functions/_shared/pagination";
import { supabase, type Unit } from "@/lib/supabase";

export function CalendarReadiness({
  propertyId,
  units,
  refresh,
}: {
  propertyId: string;
  units: Pick<Unit, "id" | "active" | "name">[];
  refresh: number;
}) {
  const [sources, setSources] = useState<IcalFreshnessSource[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function load() {
      const client = supabase;
      if (!client || loading) return;
      loading = true;
      try {
        const rows = await collectPages<IcalFreshnessSource>((from, to) =>
          client
            .from("ical_sources")
            .select("property_id,unit_id,paused,last_success_at,consecutive_failures")
            .eq("property_id", propertyId)
            .order("id")
            .range(from, to)
            .abortSignal(controller.signal),
        );
        if (!controller.signal.aborted) {
          setSources(rows);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSources(null);
          setError(true);
        }
      } finally {
        loading = false;
      }
    }
    setSources(null);
    setError(false);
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
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <div>
        <span className="text-sm font-semibold">Kalendersynk för direktbokning</span>
        <p
          className={error || blocked.length ? "text-sm text-amber-800" : "text-sm text-ink/65"}
          role="status"
        >
          {detail}
        </p>
      </div>
      <Link to="/app/kallor" className="text-sm font-semibold text-forest">
        Öppna kalenderkällor
      </Link>
    </li>
  );
}
