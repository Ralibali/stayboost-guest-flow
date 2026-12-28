import { createFileRoute } from "@tanstack/react-router";
import articles from "@/content/editorial/articles.json";
import { EditorialLayout } from "@/components/EditorialLayout";
import { BOOKING_GUIDES } from "@/content/booking-guides";
import { breadcrumbScript, pageTitle } from "@/lib/seo";
import { canonicalUrl } from "@/lib/site-url";
const title = pageTitle("Gästinformation för små boenden – guider och mallar");
const description =
  "Guider och mallar för dig som driver stugor, glamping eller B&B. Förbered ankomstinformation, besvara gästfrågor och förenkla personalens skiftbyten.";

export const Route = createFileRoute("/blogg/")({
  head: () => ({
    meta: [
      { title: title },
      {
        name: "description",
        content: description,
      },
      { property: "og:title", content: title },
      {
        property: "og:description",
        content: description,
      },
      { name: "twitter:title", content: title },
      {
        name: "twitter:description",
        content: description,
      },
      { name: "robots", content: "index,follow" },
      { property: "og:url", content: canonicalUrl("/blogg") },
    ],
    links: [{ rel: "canonical", href: canonicalUrl("/blogg") }],
    scripts: [breadcrumbScript({ name: "Blogg", path: "/blogg" })],
  }),
  component: Blog,
});
function Blog() {
  return (
    <EditorialLayout>
      <h1 className="text-3xl sm:text-4xl font-semibold mb-5">Gästinformation för små boenden</h1>
      <p className="text-lg leading-8 mb-10">
        Guider och mallar för ankomstbesked, gästfrågor och personalens skiftbyten.
      </p>
      <div className="space-y-8">
        {articles.map((article) => (
          <article key={article.slug} className="rounded-xl border border-[color:var(--line)] p-6">
            <time className="text-sm" dateTime={article.publishedDate}>
              {article.publishedDate}
            </time>
            <h2 className="text-2xl font-semibold my-4">
              <a className="underline" href={`/blogg/${article.slug}`}>
                {article.title}
              </a>
            </h2>
            <p className="leading-7">{article.intro}</p>
          </article>
        ))}
      </div>
      <section className="mt-14 border-t border-[color:var(--line)] pt-10">
        <h2 className="mb-2 text-2xl font-semibold">Ska du välja bokningssystem?</h2>
        <p className="mb-5 leading-7">
          Guiderna visar vad StayBoost klarar för olika boenden, vad det kostar och när ett annat
          system passar bättre.
        </p>
        <ul className="space-y-4">
          {BOOKING_GUIDES.map((guide) => (
            <li key={guide.to} className="leading-7">
              <a className="font-semibold underline" href={guide.to}>
                {guide.label}
              </a>
              <br />
              {guide.blurb}
            </li>
          ))}
        </ul>
      </section>
    </EditorialLayout>
  );
}
