import { BOOKING_UNITS } from "./booking-data";
import { ADDONS, getAddonById } from "./demo-data";

// The public example can only suggest items in the simulated guest flow.
// Dates, availability, quantities and prices always come from the demo itself.
export const previewExtras = ADDONS.filter(
  (item) => item.id === "sen-utcheckning" || item.id === "fika",
);

type PreviewSearch = { tent?: string; nights?: number; extras?: string };

export function parsePreviewSearch(input: Record<string, unknown>): PreviewSearch {
  const tent = BOOKING_UNITS.find((unit) => unit.id === input.tent);
  const nights =
    typeof input.nights === "string" && /^[123]$/.test(input.nights)
      ? Number(input.nights)
      : input.nights;
  if (!tent || (nights !== 1 && nights !== 2 && nights !== 3)) return {};
  const ids = typeof input.extras === "string" ? input.extras.split(",") : [];
  const extras = previewExtras.filter((item) => ids.includes(item.id)).map((item) => item.id);
  return { tent: tent.id, nights, ...(extras.length ? { extras: extras.join(",") } : {}) };
}

export function previewCart(search: PreviewSearch): Record<string, number> {
  const ids = search.extras?.split(",") ?? [];
  return Object.fromEntries(
    previewExtras
      .filter(({ id }) => ids.includes(id) && getAddonById(id)?.active)
      .map(({ id }) => [id, 1]),
  );
}
