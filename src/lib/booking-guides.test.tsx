import { readFileSync } from "node:fs";
import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Route as Glamping } from "@/routes/bokningssystem-glamping";
import { Route as Cottages } from "@/routes/bokningssystem-stuguthyrning";
import { Route as Hotels } from "@/routes/bokningssystem-sma-hotell";
import { Route as Switch } from "@/routes/alternativ-till-sirvoy";
import { Route as Commission } from "@/routes/bokningssystem-utan-provision";
import { Route as Prices } from "@/routes/vad-kostar-bokningssystem-stugor";

const pages = [
  ["/bokningssystem-glamping", Glamping, "/produkten/boka"],
  ["/bokningssystem-stuguthyrning", Cottages, "/vad-kostar-bokningssystem-stugor"],
  ["/bokningssystem-sma-hotell", Hotels, "/produkten/dagsoversikt"],
  ["/alternativ-till-sirvoy", Switch, "/produkten/boka"],
  ["/bokningssystem-utan-provision", Commission, "/#calculator-heading"],
] as const;

const xml = readFileSync(new URL("../../public/sitemap.xml", import.meta.url), "utf8");
const home = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
const pricing = home.slice(home.indexOf("function Pricing()"), home.indexOf("function Footer()"));
const PriceGuide = Prices.options.component as ComponentType;
const priceHtml = renderToStaticMarkup(<PriceGuide />);

describe("vägar från pris till bokningsdemo", () => {
  it("visar prisguiden vid abonnemangen och gästdemon efter första tabellen", () => {
    expect(pricing).toContain('to="/vad-kostar-bokningssystem-stugor"');
    const afterFirstTable = priceHtml.split("</table>")[1].split("<table")[0];
    expect(afterFirstTable).toContain('href="/produkten/boka"');
    expect(afterFirstTable).toContain("exempelpriser");
    expect(priceHtml).toContain('href="/app/login?mode=up"');
  });

  for (const [path, route, next] of pages) {
    it("gör guiden sökbar och visar ett relevant nästa steg på " + path, () => {
      const head = (route.options.head as () => { meta: unknown[]; links: unknown[] })();
      expect(head.meta).toContainEqual({ name: "robots", content: "index,follow" });
      expect(head.links).toEqual([{ rel: "canonical", href: "https://stayboost.se" + path }]);
      expect(xml.split("<loc>https://stayboost.se" + path + "</loc>")).toHaveLength(2);
      expect(pricing + priceHtml).toContain('="' + path + '"');
      const Page = route.options.component as ComponentType;
      const html = renderToStaticMarkup(<Page />);
      expect(html.match(/<h1\b/g)).toHaveLength(1);
      expect(html).toContain('href="' + next + '"');
      expect(html).not.toContain('href="/boka/');
    });
  }
});
