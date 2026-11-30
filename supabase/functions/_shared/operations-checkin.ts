// The property website reports that a guest checked in there. The request
// carries the StayBoost booking ids the website got from the operations feed.

const BOOKING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_CHECK_IN_IDS = 20;

/** The booking ids of a check-in report, or null when the body is not one. */
export function checkInRequestIds(body: unknown): string[] | null {
  if (!body || typeof body !== "object") return null;
  const ids = (body as { ids?: unknown }).ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_CHECK_IN_IDS) return null;
  if (!ids.every((id) => typeof id === "string" && BOOKING_ID.test(id))) return null;
  return [...new Set(ids.map((id) => (id as string).toLowerCase()))];
}

export type CheckInResult = {
  booking_id: string;
  result: "checked_in" | "unchanged" | "not_confirmed" | "outside_stay";
};
