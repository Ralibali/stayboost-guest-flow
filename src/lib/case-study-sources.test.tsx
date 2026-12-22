import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CaseStudy } from "@/components/landing/CaseStudy";
import { HeroProofBadge } from "@/components/landing/HeroProofBadge";
import { STAYBOOST_LIVE_SNAPSHOT, type StayBoostStats } from "./stats";

vi.mock("./stats.functions", () => ({ getStayBoostStats: vi.fn() }));
vi.mock("@/components/landing/SignupCta", () => ({ SignupCta: () => null }));

function renderReport(live?: StayBoostStats) {
  const client = new QueryClient();
  if (live) client.setQueryData(["stayboost-stats"], live);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <HeroProofBadge />
      <CaseStudy />
    </QueryClientProvider>,
  );
  client.clear();
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

describe("public results from Bergs Slussar Glamping", () => {
  it("attributes the dated StayBoost snapshot and keeps the Sirvoy export separate", () => {
    const report = renderReport();
    expect(report).toContain("13 904 kr i merförsäljning");
    expect(report).toContain("32 betalda beställningar");
    expect(report).toMatch(
      /4 september 2026.*156 registrerade bokningar.*139 digitala incheckningar/,
    );
    expect(report).toMatch(/Sirvoy den 3 september 2026.*152 bokningar och 27 953 kr/);
    expect(report).not.toMatch(/41 857 kr|308 bokningar|av bokningarna ledde till/);
  });

  it("uses refreshed StayBoost figures as-is, even if there are several orders per booking", () => {
    const report = renderReport({
      ...STAYBOOST_LIVE_SNAPSHOT,
      bookings2026: 2,
      paidAddonOrders: 4,
      paidAddonRevenueSek: 1600,
      avgPaidAddonSek: 400,
      addonDistribution: [
        { slug: "breakfast", name: "Frukost", orders: 4, units: 8, revenue: 1600 },
      ],
      updatedAt: "2026-09-08T12:00:00Z",
    });
    expect(report).toContain("1 600 kr i merförsäljning");
    expect(report).toMatch(/8 september 2026.*2 registrerade bokningar/);
    expect(report).toContain("4 tillvalsbeställningar med ett genomsnittligt köp på 400 kr");
    expect(report).not.toMatch(/200 %|29 553 kr|154 bokningar/);
    expect(report).toContain("152 bokningar och 27 953 kr");
  });
});
