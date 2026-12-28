import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

const origin = "https://stayboost.se";
const articles = JSON.parse(
  readFileSync(new URL("../src/content/editorial/articles.json", import.meta.url), "utf8"),
);

const staticPaths = [
  "/",
  "/vad-kostar-bokningssystem-stugor",
  "/bokningssystem-glamping",
  "/bokningssystem-stuguthyrning",
  "/bokningssystem-camping",
  "/bokningssystem-sma-hotell",
  "/alternativ-till-sirvoy",
  "/bokningssystem-utan-provision",
  "/gratis-bokningssystem-boende",
  "/produkten/kanaler",
  "/integritetspolicy",
  "/villkor",
  "/cookies",
  "/dpa",
];
const seen = new Set();
const posts = articles.map((article) => {
  assert.match(article.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid editorial slug");
  assert(!seen.has(article.slug), `Duplicate editorial slug: ${article.slug}`);
  seen.add(article.slug);

  // Only a recorded content change should update lastmod, never the build date.
  const lastmod = article.updatedDate ?? article.publishedDate;
  assert.match(lastmod, /^\d{4}-\d{2}-\d{2}$/, "Invalid editorial modification date");
  assert(
    new Date(`${lastmod}T00:00:00Z`).toISOString().slice(0, 10) === lastmod,
    "Invalid editorial calendar date",
  );
  assert(lastmod >= article.publishedDate, "Modification date precedes publication");
  return { path: `/blogg/${article.slug}`, lastmod };
});

const latestPostDate = posts
  .map((post) => post.lastmod)
  .sort()
  .at(-1);
const pages = [
  ...staticPaths.map((path) => ({ path })),
  { path: "/blogg", lastmod: latestPostDate },
  ...posts,
];

// Rebuild from published content so removed posts and stale dates cannot linger.
const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...pages.map(
    ({ path, lastmod }) =>
      `  <url><loc>${origin}${path}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`,
  ),
  "</urlset>",
  "",
].join("\n");

writeFileSync(new URL("../public/sitemap.xml", import.meta.url), xml);
