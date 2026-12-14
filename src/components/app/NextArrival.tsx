import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase, type Booking } from "@/lib/supabase";
import { propertyDay, propertyDateLabel } from "@/lib/property-dates";
import { bookingConflicts, fetchAllRows } from "@/lib/operator-bookings";
import { reviewCalendar } from "@/lib/ical-review";

type Row = Pick<Booking, "id" | "checkin_date" | "checkout_date" | "status" | "unit_id" | "source">;
export function NextArrival({ propertyId }: { propertyId: string }) {
  const [result, setResult] = useState<{
    id: string;
    day?: string;
    conflicts: number;
    error?: boolean;
  }>();
  const today = propertyDay();
  useEffect(() => {
    let active = true;
    const client = supabase;
    if (!client) return;
    async function load() {
      if (!client) return;
      try {
        const data = await fetchAllRows<Row>((from, to) =>
          client
            .from("bookings")
            .select("id,checkin_date,checkout_date,status,unit_id,source", { count: "exact" })
            .eq("property_id", propertyId)
            .eq("status", "confirmed")
            .gte("checkout_date", today)
            .order("checkin_date")
            .order("id")
            .range(from, to),
        );
        const { visible } = await reviewCalendar(data, propertyId);
        const rows = visible.filter((b) => b.checkout_date > today && b.status === "confirmed");
        const conflicts = bookingConflicts(rows);
        const day = rows.find(
          (b) => b.unit_id && b.checkin_date > today && !conflicts.has(b.id),
        )?.checkin_date;
        if (active) setResult({ id: propertyId, day, conflicts: conflicts.size });
      } catch {
        if (active) setResult({ id: propertyId, conflicts: 0, error: true });
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [propertyId, today]);
  if (!result || result.id !== propertyId) return null;
  if (result.error)
    return (
      <p role="status" className="text-sm text-ink/75">
        Kommande ankomster kunde inte hämtas.
      </p>
    );
  if (!result.day && !result.conflicts) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-y border-line py-3 text-sm text-ink">
      {result.day && (
        <span>
          {result.conflicts ? "Nästa ankomst utan krock" : "Nästa ankomst"}{" "}
          <strong>
            {propertyDateLabel(result.day, { day: "numeric", month: "long", year: "numeric" })}
          </strong>
        </span>
      )}
      {result.conflicts > 0 && (
        <Link
          to="/app/bokningar"
          className="font-semibold text-red-800 underline underline-offset-4"
        >
          Granska {result.conflicts} överlappande poster
        </Link>
      )}
    </div>
  );
}
