import { describe, expect, it } from "vitest";
import { cancellationTermLines, policyTermLines } from "./cancellation-text";
import { getGuestStrings } from "./guest-i18n";
import type { CancellationPolicy } from "../../supabase/functions/_shared/cancellation";

const policy = (minDays: number, refundFee: boolean): CancellationPolicy => ({
  version: 1,
  tiers: [
    { minDays: 6, refundPercent: 100 },
    { minDays: 3, refundPercent: 50 },
  ],
  protection: { addonId: "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa", minDays, refundFee },
});

describe("cancellation protection at checkout and on the guest page", () => {
  it.each([
    ["sv", "återbetalas aldrig", "före incheckning", "allt tillbaka"],
    ["en", "never refunded", "before check-in", "everything back"],
    ["de", "nie erstattet", "vor dem Check-in", "alles zurück"],
    ["da", "tilbagebetales aldrig", "før indtjekning", "alt tilbage"],
    ["no", "tilbakebetales aldri", "før innsjekking", "alt tilbake"],
  ] as const)("excludes the fee explicitly in %s", (lang, never, deadline, misleading) => {
    const t = getGuestStrings(lang);
    for (const minDays of [0, 1, 5]) {
      const offer = policy(minDays, false);
      const lines = policyTermLines(offer, lang, true);
      expect(lines).toEqual(
        cancellationTermLines(
          {
            tiers: offer.tiers,
            protection: true,
            protectionMinDays: minDays,
            retainedProtectionFee: 399,
          },
          lang,
        ),
      );
      expect(lines.at(-1)).toContain(never);
      expect(lines.at(-2)).toContain(minDays ? String(minDays) : deadline);
      expect(lines.join(" ")).not.toContain(misleading);
      expect(lines.join(" ")).not.toContain("{days}");
      expect(t.protectionFeeKept).toContain(never);
      expect(policyTermLines(offer, lang, false)).not.toContain(t.protectionNeverRefunded);
      const refundable = policyTermLines(policy(minDays, true), lang, true);
      expect(refundable.at(-1)).toContain(misleading);
      expect(refundable).not.toContain(t.protectionNeverRefunded);
    }
  });
});
