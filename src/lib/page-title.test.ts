import { describe, expect, it } from "vitest";
import articles from "@/content/editorial/articles.json";
import { breadcrumbScript, pageTitle } from "./seo";

describe("sidtitlar", () => {
  it("lägger bara till varumärket när titeln ryms", () => {
    expect(pageTitle("Kort titel")).toBe("Kort titel | StayBoost");
    expect(pageTitle("a".repeat(49))).toBe("a".repeat(49));
  });

  it("håller alla artiklar inom 60 tecken", () => {
    for (const article of articles)
      expect(pageTitle(article.seoTitle ?? article.title).length, article.slug).toBeLessThanOrEqual(
        60,
      );
  });

  it("bygger brödsmulor från startsidan", () => {
    const data = JSON.parse(breadcrumbScript({ name: "Blogg", path: "/blogg" }).children);
    expect(data.itemListElement).toMatchObject([
      { position: 1, item: "https://stayboost.se/" },
      { position: 2, name: "Blogg", item: "https://stayboost.se/blogg" },
    ]);
  });
});
