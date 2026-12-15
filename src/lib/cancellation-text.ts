import type { Lang } from "./boka-i18n";
import { getGuestStrings } from "./guest-i18n";
import type {
  CancellationPolicy,
  CancellationTier,
} from "../../supabase/functions/_shared/cancellation";

/** Replaces {name} placeholders in a translated text. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

export function dayCount(lang: Lang, days: number): string {
  const t = getGuestStrings(lang);
  return days === 1 ? t.dayOne : fill(t.dayMany, { n: days });
}

/** The terms the guest booked under, as short lines. */
export function cancellationTermLines(
  quote: {
    tiers: CancellationTier[];
    protection: boolean;
    protectionMinDays: number | null;
    retainedProtectionFee?: number;
    refundProtectionFee?: boolean;
    protectionUntilStockholm?: string;
  },
  lang: Lang,
): string[] {
  const t = getGuestStrings(lang);
  const lines = [...quote.tiers]
    .sort((a, b) => b.minDays - a.minDays)
    .map((tier) =>
      tier.minDays === 0
        ? fill(t.tierArrival, { percent: tier.refundPercent })
        : fill(t.tierLine, { days: dayCount(lang, tier.minDays), percent: tier.refundPercent }),
    );
  if (!quote.tiers.some((tier) => tier.minDays === 0)) lines.push(t.tierRest);
  if (quote.protection && quote.protectionMinDays !== null) {
    const keepFee = quote.refundProtectionFee === false || (quote.retainedProtectionFee ?? 0) > 0;
    const arrival = keepFee ? t.protectionArrivalExcludingFee : t.protectionArrival;
    const before = keepFee ? t.protectionLineExcludingFee : t.protectionLine;
    lines.push(
      quote.protectionMinDays === 0
        ? arrival
        : fill(before, { days: dayCount(lang, quote.protectionMinDays) }),
    );
    if (quote.protectionMinDays === 0 && quote.protectionUntilStockholm) {
      lines.push(fill(t.protectionCutoff, { time: quote.protectionUntilStockholm }));
    }
    if (keepFee) lines.push(t.protectionNeverRefunded);
  }
  return lines;
}

/**
 * The terms a guest books under now, shown before paying. The line about
 * cancellation protection appears only when the guest can add it to this stay.
 */
export function policyTermLines(
  policy: CancellationPolicy,
  lang: Lang,
  protectionOffered: boolean,
  protectionUntilStockholm?: string,
): string[] {
  return cancellationTermLines(
    {
      tiers: policy.tiers,
      protection: protectionOffered && policy.protection !== null,
      protectionMinDays: policy.protection?.minDays ?? null,
      refundProtectionFee: policy.protection?.refundFee,
      protectionUntilStockholm,
    },
    lang,
  );
}
