import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PLAN_PRICES,
  PRICES_CHECKED_AT,
  SIRVOY_PRICING_URL,
  STAYBOOST_ALL,
  STAYBOOST_BOOKING,
  UNIT_COUNTS,
  priceRange,
} from "@/content/booking-system-prices";
import { Route as PriceGuideRoute } from "@/routes/vad-kostar-bokningssystem-stugor";
import { Route as ICalGuideRoute } from "@/routes/produkten/kanaler";
import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";

const page = readFileSync(
  new URL("../routes/vad-kostar-bokningssystem-stugor.tsx", import.meta.url),
  "utf8",
).replace(/\s+/g, " ");

type HeadMeta = { name?: string; content?: string; title?: string };
type Head = { meta?: HeadMeta[]; links?: { rel?: string; href?: string }[] };

async function headOf(route: { options: { head?: unknown } }): Promise<Head> {
  return await (route.options.head as () => Head | Promise<Head>)();
}

describe("price guide", () => {
  it("takes StayBoost's prices from checkout, so the page cannot drift from what we charge", () => {
    for (const units of UNIT_COUNTS) {
      expect(STAYBOOST_BOOKING.monthly[units]).toBe(amountForPlan("booking", "month") / 100);
      expect(STAYBOOST_ALL.monthly[units]).toBe(amountForPlan("all", "month") / 100);
    }
  });

  it("states a range that covers every compared plan", () => {
    const { lowest, highest } = priceRange(3);
    for (const { monthly } of PLAN_PRICES) {
      if (monthly[3] === null) continue;
      expect(monthly[3]).toBeGreaterThanOrEqual(lowest);
      expect(monthly[3]).toBeLessThanOrEqual(highest);
    }
  });

  it("shows when and where the competitor's prices were read", () => {
    expect(PRICES_CHECKED_AT).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Date.parse(PRICES_CHECKED_AT)).toBeLessThanOrEqual(Date.now());
    expect(SIRVOY_PRICING_URL).toMatch(/^https:\/\/sirvoy\.com\//);
    expect(page).toContain("href={SIRVOY_PRICING_URL}");
  });

  it("tells the reader who wrote it and what StayBoost cannot do", () => {
    expect(page).toContain("Vi gör StayBoost");
    expect(page).toContain("StayBoost är inte en kanalhanterare");
    expect(page).toContain("uppdateras med fördröjning");
    expect(page).toContain("AI-assisterad");
  });

  it("lets Google index the price guide and the iCal guide, but not the demo around it", async () => {
    for (const [route, path] of [
      [PriceGuideRoute, "/vad-kostar-bokningssystem-stugor"],
      [ICalGuideRoute, "/produkten/kanaler"],
    ] as const) {
      const head = await headOf(route);
      expect(head.meta).toContainEqual({ name: "robots", content: "index,follow" });
      expect(head.links).toContainEqual({ rel: "canonical", href: `https://stayboost.se${path}` });
    }
    const demo = readFileSync(new URL("../routes/produkten.tsx", import.meta.url), "utf8");
    expect(demo).toContain('{ name: "robots", content: "noindex" }');
  });
});
