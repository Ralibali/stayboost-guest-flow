import { readFileSync } from "node:fs";
import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BOOKING_GUIDES } from "@/content/booking-guides";
import { PRICES_CHECKED_AT, SIRVOY_PRICING_URL } from "@/content/booking-system-prices";
import { EditorialLayout } from "@/components/EditorialLayout";
import { Route as Glamping } from "@/routes/bokningssystem-glamping";
import { Route as Cottages } from "@/routes/bokningssystem-stuguthyrning";
import { Route as Hotels } from "@/routes/bokningssystem-sma-hotell";
import { Route as Switch } from "@/routes/alternativ-till-sirvoy";
import { Route as Commission } from "@/routes/bokningssystem-utan-provision";
import { Route as Camping } from "@/routes/bokningssystem-camping";
import { Route as Free } from "@/routes/gratis-bokningssystem-boende";
import { Route as Prices } from "@/routes/vad-kostar-bokningssystem-stugor";
import { Route as Blog } from "@/routes/blogg.index";
import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";

const pages = [
  [
    "/bokningssystem-glamping",
    Glamping,
    "/produkten/boka",
    "Bokningssystem för glamping med olika tält",
  ],
  [
    "/bokningssystem-stuguthyrning",
    Cottages,
    "/vad-kostar-bokningssystem-stugor",
    "Bokningssystem för stuguthyrning vecka för vecka",
  ],
  [
    "/bokningssystem-sma-hotell",
    Hotels,
    "/produkten/dagsoversikt",
    "Bokningssystem för små hotell med få i receptionen",
  ],
  [
    "/alternativ-till-sirvoy",
    Switch,
    "/produkten/boka",
    "Alternativ till Sirvoy för mindre boenden",
  ],
  [
    "/bokningssystem-utan-provision",
    Commission,
    "/#calculator-heading",
    "Bokningssystem utan provision på direktbokningar",
  ],
  [
    "/bokningssystem-camping",
    Camping,
    "/produkten/boka",
    "Bokningssystem för små campingar och campingstugor",
  ],
  [
    "/gratis-bokningssystem-boende",
    Free,
    "/app/login?mode=up",
    "Gratis bokningssystem för boenden? Så fungerar det",
  ],
] as const;

type Head = { meta: Record<string, string>[]; links: unknown[] };
const headOf = (route: { options: { head?: unknown } }) => (route.options.head as () => Head)();
const render = (route: { options: { component?: unknown } }) => {
  const Page = route.options.component as ComponentType;
  return renderToStaticMarkup(<Page />);
};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const xml = readFileSync(new URL("../../public/sitemap.xml", import.meta.url), "utf8");
const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
const pricing = home.slice(home.indexOf("function Pricing()"), home.indexOf("function Footer()"));
const priceHtml = render(Prices);
const bookingPrice = String(amountForPlan("booking", "month") / 100);

describe("vägar från pris till bokningsdemo", () => {
  it("visar prisguiden vid abonnemangen och gästdemon efter första tabellen", () => {
    expect(pricing).toContain('to="/vad-kostar-bokningssystem-stugor"');
    const afterFirstTable = priceHtml.split("</table>")[1].split("<table")[0];
    expect(afterFirstTable).toContain('href="/produkten/boka"');
    expect(afterFirstTable).toContain("exempelpriser");
    expect(priceHtml).toContain('href="/app/login?mode=up"');
  });

  it("länkar från prisguiden till de nya sidorna", () => {
    expect(priceHtml).toContain('href="/bokningssystem-camping"');
    expect(priceHtml).toContain('href="/gratis-bokningssystem-boende"');
  });
});

describe("startsidan", () => {
  it("har hela rubriken i en h1 och länkar till guiderna direkt efter priserna", () => {
    const h1 = home.slice(home.indexOf("<h1>"), home.indexOf("</h1>")).replace(/\s+/g, " ");
    expect(h1).toContain("Bokningssystem för små boenden.");
    expect(h1).toContain("Låt gästerna boka direkt hos dig.");
    expect(home.match(/<h1\b/g)).toHaveLength(1);
    expect(home).toMatch(/<Pricing \/>\s*<GuideLinks \/>/);
    expect(home).toContain("Vilket boende driver du?");
    expect(home).toContain("<Link to={guide.to}>{guide.label}</Link>");
    expect(home).not.toContain("Guider för dig som driver");
  });
});

describe("guiderna", () => {
  it("finns alla i listan som startsidan, bloggen och sidfoten länkar till", () => {
    expect(BOOKING_GUIDES.map((guide) => guide.to).sort()).toEqual(
      pages.map(([path]) => path).sort(),
    );
    const footer = renderToStaticMarkup(<EditorialLayout>x</EditorialLayout>);
    const blog = render(Blog);
    for (const guide of BOOKING_GUIDES) {
      expect(footer).toContain(`href="${guide.to}"`);
      expect(blog).toContain(guide.label);
    }
  });

  for (const [path, route, next, heading] of pages) {
    it("gör guiden sökbar och visar ett relevant nästa steg på " + path, () => {
      const head = headOf(route);
      expect(head.meta).toContainEqual({ name: "robots", content: "index,follow" });
      expect(head.links).toEqual([{ rel: "canonical", href: "https://stayboost.se" + path }]);
      const title = head.meta.find((meta) => "title" in meta)?.["title"] ?? "";
      expect(title.length).toBeGreaterThan(10);
      expect(title.length).toBeLessThanOrEqual(60);
      const description = head.meta.find((meta) => meta["name"] === "description")?.["content"];
      expect(description).toContain(`${bookingPrice} kr/mån exkl. moms`);
      expect(description?.length).toBeLessThanOrEqual(165);
      expect(xml.split("<loc>https://stayboost.se" + path + "</loc>")).toHaveLength(2);

      const html = render(route);
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      expect(html).toContain(`>${heading}</h1>`);
      expect(html).toContain('href="' + next + '"');
      expect(html).not.toContain('href="/boka/');
      expect(html).not.toContain("FAQPage");
      expect(html).not.toMatch(/lovable\.app/);
    });

    it(
      "svarar på sökningen, säger när StayBoost inte passar och slutar med provperioden " + path,
      () => {
        const html = render(route);
        const body = text(html.slice(html.indexOf("<article"), html.indexOf("</article>")));
        expect(body).toContain(`${bookingPrice} kr i månaden exkl. moms`);
        expect(body).toMatch(/30 dagar/);
        expect(body).toMatch(/utan (att lämna )?kort/);
        expect(body).toMatch(/inte passar|inte gör det|bättre eller billigare|saknas/);
        expect(html).toContain("Vanliga frågor");
        const words = body.trim().split(" ").length;
        expect(words).toBeGreaterThanOrEqual(550);
        expect(words).toBeLessThanOrEqual(1000);
        const end = html.slice(html.lastIndexOf("<section"));
        expect(end).toContain('href="/app/login?mode=up"');
        expect(end).toContain("Prova gratis i 30 dagar");
        const guideLinks = BOOKING_GUIDES.filter(
          (guide) =>
            guide.to !== path && html.split("</article>")[0].includes(`href="${guide.to}"`),
        );
        expect(guideLinks.length).toBeGreaterThanOrEqual(2);
      },
    );
  }

  it("återanvänder inte samma stycke på två sidor", () => {
    const seen = new Map<string, string>();
    for (const [path, route] of pages) {
      const html = render(route);
      const article = html.slice(html.indexOf("<article"), html.lastIndexOf("<section"));
      for (const match of article.matchAll(/<(p|li|dd)\b[^>]*>(.*?)<\/\1>/gs)) {
        const paragraph = text(match[2] ?? "").trim();
        if (paragraph.length < 60) continue;
        expect(seen.get(paragraph), `${path}: ${paragraph}`).toBeUndefined();
        seen.set(paragraph, path);
      }
    }
  });
});

describe("sanningskrav", () => {
  it("visar var och när Sirvoys priser lästes av och att vi inte samarbetar med Sirvoy", () => {
    const html = render(Switch);
    expect(html).toContain(`href="${SIRVOY_PRICING_URL}"`);
    expect(html).toContain(`dateTime="${PRICES_CHECKED_AT}"`);
    expect(text(html)).toContain("Vi gör StayBoost. Vi har inget samarbete med Sirvoy");
    expect(text(html)).toContain("StayBoost har ingen egen kanalhanterare");
    expect(html).toContain("När Sirvoy är bättre eller billigare");
  });

  it("säger rakt ut vad som saknas för camping och fast bytesdag", () => {
    const camping = text(render(Camping));
    for (const missing of ["Platskarta", "Bom och skyltavläsning", "Elmätning", "Säsongsplatser"])
      expect(camping).toContain(missing);
    expect(text(render(Cottages))).toContain(
      "Det finns ingen inställning som säger ”bara lördag till lördag”",
    );
    expect(text(render(Hotels))).toContain("Det går inte att sälja ”dubbelrum, fyra stycken”");
  });

  it("lovar inte att StayBoost är gratis för alltid", () => {
    const free = text(render(Free));
    expect(free).toContain("StayBoost är gratis i 30 dagar, inte för alltid");
    expect(free).toContain("pausas bokningssidan");
    expect(free).toContain("Sirvoy Free");
  });
});
