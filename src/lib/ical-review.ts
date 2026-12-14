import { fetchAllRows } from "./operator-bookings";
import { supabase } from "./supabase";
type ReviewRow = { booking_id: string; marked: boolean };
export async function reviewCalendar<T extends { source: string; id: string }>(
  rows: T[],
  propertyId: string,
) {
  const client = supabase;
  const marks = new Map<string, boolean>();
  if (!client || !rows.some((b) => b.source === "ical"))
    return { visible: rows, review: [] as (T & { marked: boolean })[], failed: false };
  try {
    const review = await fetchAllRows<ReviewRow>((from, to) =>
      client
        .from("ical_duplicate_review")
        .select("booking_id,marked", { count: "exact" })
        .eq("property_id", propertyId)
        .order("booking_id")
        .range(from, to),
    );
    for (const mark of review) marks.set(mark.booking_id, mark.marked);
  } catch {
    // Fail open for visibility: no conflicts disappear if the review cannot load.
    return { visible: rows, review: [] as (T & { marked: boolean })[], failed: true };
  }
  return {
    visible: rows.filter((b) => b.source !== "ical" || !marks.get(b.id)),
    review: rows
      .filter((b) => b.source === "ical" && marks.has(b.id))
      .map((b) => ({ ...b, marked: marks.get(b.id) === true })),
    failed: false,
  };
}
