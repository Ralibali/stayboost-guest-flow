import { breadcrumbScript, pageTitle } from "@/lib/seo";
import { canonicalUrl } from "@/lib/site-url";

export function bookingGuideHead(path: string, subject: string, description: string) {
  const title = pageTitle(subject);
  const url = canonicalUrl(path);
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: subject },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:type", content: "article" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [breadcrumbScript({ name: subject, path })],
  };
}
