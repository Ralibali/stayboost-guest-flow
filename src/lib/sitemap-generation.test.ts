import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Article = { slug: string; publishedDate: string; updatedDate?: string };

function buildSitemap(articles: Article[], existing = "stale sitemap") {
  const directory = mkdtempSync(join(tmpdir(), "stayboost-sitemap-"));
  try {
    mkdirSync(join(directory, "scripts"));
    mkdirSync(join(directory, "public"));
    mkdirSync(join(directory, "src/content/editorial"), { recursive: true });
    copyFileSync(
      new URL("../../scripts/generate-editorial-sitemap.mjs", import.meta.url),
      join(directory, "scripts/generate-editorial-sitemap.mjs"),
    );
    writeFileSync(join(directory, "src/content/editorial/articles.json"), JSON.stringify(articles));
    writeFileSync(join(directory, "public/sitemap.xml"), existing);
    execFileSync(process.execPath, [join(directory, "scripts/generate-editorial-sitemap.mjs")], {
      cwd: tmpdir(),
      stdio: "pipe",
    });
    return readFileSync(join(directory, "public/sitemap.xml"), "utf8");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe("published editorial sitemap", () => {
  it("refreshes the index date from all posts and removes obsolete URLs on the next build", () => {
    const xml = buildSitemap(
      [
        { slug: "older-post", publishedDate: "2026-09-07" },
        { slug: "newer-post", publishedDate: "2026-11-21" },
      ],
      "<urlset><url><loc>https://stayboost.se/blogg/deleted-post</loc></url></urlset>",
    );
    expect(xml).toContain("<loc>https://stayboost.se/blogg</loc><lastmod>2026-11-21</lastmod>");
    expect(xml).not.toContain("deleted-post");
    // Guiden om iCal ligger under /produkten men är ingen demosida.
    expect(xml).toContain("<loc>https://stayboost.se/produkten/kanaler</loc>");
    expect(xml).toContain("<loc>https://stayboost.se/vad-kostar-bokningssystem-stugor</loc>");
    expect(xml).not.toMatch(/\/app|\/g\/|\/boka\/|\/produkten(?!\/kanaler<)/);
  });

  it("uses recorded content changes rather than build time and is stable when rerun", () => {
    const articles = [
      { slug: "updated-post", publishedDate: "2026-09-07", updatedDate: "2026-11-22" },
    ];
    const first = buildSitemap(articles);
    expect(first).toContain(
      "<loc>https://stayboost.se/blogg/updated-post</loc><lastmod>2026-11-22</lastmod>",
    );
    expect(buildSitemap(articles, first)).toBe(first);
  });

  it("fails rather than publishing duplicate URLs or malformed dates", () => {
    expect(() =>
      buildSitemap([
        { slug: "duplicate", publishedDate: "2026-09-07" },
        { slug: "duplicate", publishedDate: "2026-09-08" },
      ]),
    ).toThrow();
    expect(() => buildSitemap([{ slug: "invalid-date", publishedDate: "2026-02-31" }])).toThrow();
    expect(() => buildSitemap([{ slug: "../app/login", publishedDate: "2026-09-07" }])).toThrow();
  });
});
