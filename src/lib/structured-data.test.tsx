import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import articles from "../content/editorial/articles.json";
import { FAQ } from "../components/landing/FAQ";
import { Route } from "../routes/__root";
import { getSoftwareApplicationSchema } from "./seo";
import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";

vi.mock("@tanstack/react-router", () => ({
  createRootRouteWithContext: () => (options: unknown) => ({ options }),
  Outlet: () => null,
  Link: () => null,
  useRouter: vi.fn(),
  HeadContent: () => null,
  Scripts: () => null,
}));
vi.mock("../lib/analytics", () => ({ initAnalytics: vi.fn() }));
vi.mock("../lib/lovable-error-reporting", () => ({ reportLovableError: vi.fn() }));

describe("page-specific structured data", () => {
  const root = Route as unknown as {
    options: { head: () => { scripts?: { type: string; children: string }[] } };
  };
  const inheritedData = () =>
    (root.options.head().scripts ?? []).map((script) => JSON.parse(script.children));

  it("does not attach homepage questions or priced offers to blog and private routes", () => {
    const data = inheritedData();
    expect(data.some((item) => item["@type"] === "FAQPage")).toBe(false);
    expect(data.some((item) => item["@type"] === "SoftwareApplication")).toBe(false);
  });

  it("describes homepage monthly prices from the same amounts as billing", () => {
    const data = getSoftwareApplicationSchema();
    expect(data.offers.map((offer) => offer.price)).toEqual([
      String(amountForPlan("booking", "month") / 100),
      String(amountForPlan("all", "month") / 100),
    ]);
    for (const offer of data.offers) {
      expect(offer.priceSpecification).toMatchObject({
        price: offer.price,
        priceCurrency: "SEK",
        billingDuration: "P1M",
        valueAddedTaxIncluded: false,
      });
      expect(offer.url).toBe("https://stayboost.se/#pris");
    }
    expect(data).not.toHaveProperty("aggregateRating");
    expect(data).not.toHaveProperty("review");
  });

  it("links the direct booking answer to the demo and its published preflight guide", () => {
    const html = renderToStaticMarkup(<FAQ />);
    const answer = html.match(/<details open[^>]*>([\s\S]*?)<\/details>/)?.[1];
    const guide = "testa-bokningsflode-fore-direktbokning";
    expect(answer).toContain("Kan gästen boka direkt på min egen hemsida?");
    expect(answer).toContain("Demon använder exempeldata");
    expect(answer).toContain('href="/produkten/boka"');
    expect(answer).toContain(`href="/blogg/${guide}"`);
    expect(articles.some((article) => article.slug === guide)).toBe(true);
  });

  it("keeps one FAQ schema beside the homepage's visible questions", () => {
    const html = renderToStaticMarkup(<FAQ />);
    const scripts = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)];
    const data = [...inheritedData(), ...scripts.map((match) => JSON.parse(match[1]))];
    const faqs = data.filter((item) => item["@type"] === "FAQPage");
    expect(faqs).toHaveLength(1);
    expect(faqs[0].mainEntity.length).toBeGreaterThan(0);
    const visibleHtml = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
    for (const question of faqs[0].mainEntity) {
      expect(visibleHtml).toContain(question.name);
      expect(question.acceptedAnswer.text.length).toBeGreaterThan(0);
      expect(visibleHtml).toContain(
        question.acceptedAnswer.text
          .replaceAll("&", "&amp;")
          .replaceAll('"', "&quot;")
          .replaceAll("'", "&#x27;"),
      );
    }
  });
});
