import { createFileRoute, notFound } from "@tanstack/react-router";
import articles from "@/content/editorial/articles.json";
import { EditorialLayout } from "@/components/EditorialLayout";
import { Bokningskollen } from "@/components/Bokningskollen";
import { EditorialBody } from "@/components/EditorialBody";
import { canonicalUrl } from "@/lib/site-url";
export const Route = createFileRoute("/blogg/$slug")({
  loader: ({ params }) => {
    const article = articles.find((a) => a.slug === params.slug);
    if (!article) throw notFound();
    return article;
  },
  head: ({ loaderData: article }) =>
    article
      ? {
          meta: [
            { title: `${article.title} | StayBoost` },
            { name: "description", content: article.metaDescription },
            { name: "robots", content: "index,follow" },
            { property: "og:title", content: article.title },
            { property: "og:description", content: article.metaDescription },
            { property: "og:url", content: canonicalUrl(`/blogg/${article.slug}`) },
            { property: "og:type", content: "article" },
            { property: "article:published_time", content: article.publishedDate },
            ...(article.updatedDate
              ? [{ property: "article:modified_time", content: article.updatedDate }]
              : []),
            { name: "twitter:title", content: article.title },
            { name: "twitter:description", content: article.metaDescription },
          ],
          links: [{ rel: "canonical", href: canonicalUrl(`/blogg/${article.slug}`) }],
          scripts: [
            {
              type: "application/ld+json",
              children: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "BlogPosting",
                headline: article.title,
                description: article.metaDescription,
                url: canonicalUrl(`/blogg/${article.slug}`),
                inLanguage: "sv-SE",
                datePublished: article.publishedDate,
                ...(article.updatedDate ? { dateModified: article.updatedDate } : {}),
                mainEntityOfPage: canonicalUrl(`/blogg/${article.slug}`),
                author: { "@type": "Organization", name: "StayBoost", url: canonicalUrl("/") },
                publisher: { "@type": "Organization", name: "StayBoost", url: canonicalUrl("/") },
              }).replaceAll("<", "\\u003c"),
            },
            {
              type: "application/ld+json",
              children: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "BreadcrumbList",
                itemListElement: [
                  { "@type": "ListItem", position: 1, name: "StayBoost", item: canonicalUrl("/") },
                  { "@type": "ListItem", position: 2, name: "Blogg", item: canonicalUrl("/blogg") },
                  {
                    "@type": "ListItem",
                    position: 3,
                    name: article.title,
                    item: canonicalUrl(`/blogg/${article.slug}`),
                  },
                ],
              }).replaceAll("<", "\\u003c"),
            },
          ],
        }
      : { meta: [{ name: "robots", content: "noindex" }] },
  component: BlogPost,
});
function BlogPost() {
  const article = Route.useLoaderData();
  return (
    <EditorialLayout>
      <nav
        aria-label="Brödsmulor"
        className="flex flex-wrap items-center gap-2 text-sm text-ink/70"
      >
        <a href="/" className="underline underline-offset-4">
          StayBoost
        </a>
        <span aria-hidden="true">/</span>
        <a href="/blogg" className="underline underline-offset-4">
          Blogg
        </a>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{article.title}</span>
      </nav>
      <article>
        <h1 className="text-3xl sm:text-4xl leading-tight font-semibold mt-8 mb-5">
          {article.title}
        </h1>
        <p className="text-sm mb-8">
          Publicerad <time dateTime={article.publishedDate}>{article.publishedDate}</time>
          {article.updatedDate && (
            <>
              {" "}
              · Uppdaterad <time dateTime={article.updatedDate}>{article.updatedDate}</time>
            </>
          )}{" "}
          · AI-assisterad guide
        </p>
        {article.slug === "testa-bokningsflode-fore-direktbokning" && <Bokningskollen />}
        <EditorialBody article={article} />
        <a className="btn-primary inline-block mt-8" href={article.ctaHref}>
          {article.ctaLabel}
        </a>
      </article>
    </EditorialLayout>
  );
}
