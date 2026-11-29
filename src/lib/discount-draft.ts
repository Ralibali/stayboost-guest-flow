import { normalizeDiscountCode } from "../../supabase/functions/_shared/discount";

export type DiscountDraft = {
  code: string;
  kind: "percent" | "amount";
  value: string;
  validFrom: string;
  validTo: string;
  minNights: string;
  maxUses: string;
  note: string;
};

export const EMPTY_DISCOUNT_DRAFT: DiscountDraft = {
  code: "",
  kind: "percent",
  value: "10",
  validFrom: "",
  validTo: "",
  minNights: "",
  maxUses: "",
  note: "",
};

export const optionalWhole = (value: string, max: number) => {
  if (!value.trim()) return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= max ? number : Number.NaN;
};

/** Why a draft cannot be saved, in words for the owner; null when it can. */
export function discountDraftIssue(draft: DiscountDraft): string | null {
  if (!normalizeDiscountCode(draft.code))
    return "Koden ska vara 2–32 tecken: bokstäver A–Z, siffror, bindestreck eller understreck.";
  const value = Number(draft.value);
  if (!Number.isInteger(value) || value < 1 || value > (draft.kind === "percent" ? 100 : 1_000_000))
    return draft.kind === "percent"
      ? "Rabatten ska vara ett heltal mellan 1 och 100 %."
      : "Rabatten ska vara ett helt antal kronor.";
  if (draft.validFrom && draft.validTo && draft.validFrom > draft.validTo)
    return "Slutdatumet kan inte vara före startdatumet.";
  if (Number.isNaN(optionalWhole(draft.minNights, 365)))
    return "Minsta antal nätter ska vara ett heltal mellan 1 och 365.";
  if (Number.isNaN(optionalWhole(draft.maxUses, 100_000)))
    return "Antal användningar ska vara ett heltal från 1.";
  if (draft.note.length > 300) return "Anteckningen får vara högst 300 tecken.";
  return null;
}
