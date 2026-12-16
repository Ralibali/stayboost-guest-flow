import { canonicalUrl } from "./site-url";
import type { Lang } from "./boka-i18n";

// These links always refer to the saved property on the public host.
export function propertyLinks(slug: string, name: string, language?: Lang) {
  const calendar = new URL(canonicalUrl("/boka/" + encodeURIComponent(slug)));
  if (language) calendar.searchParams.set("lang", language);
  const page = new URL(calendar);
  page.searchParams.set("view", "stay");
  const title = ("Boka " + name)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return {
    calendar: calendar.href,
    page: page.href,
    embed:
      '<iframe src="' +
      calendar.href +
      '" title="' +
      title +
      '" style="width:100%;height:1100px;border:0"></iframe>',
  };
}

export function wantsPropertyPage(search: string, framed: boolean): boolean {
  const query = new URLSearchParams(search);
  return (
    !framed &&
    query.get("view") === "stay" &&
    !query.has("embed") &&
    !query.has("payment") &&
    !query.has("unit")
  );
}

/** Standalone preview only. Never change embedded booking or checkout returns. */
export function wantsReception(search: string, framed: boolean): boolean {
  const query = new URLSearchParams(search);
  return (
    !framed &&
    query.getAll("reception").length === 1 &&
    query.get("reception") === "1" &&
    !query.has("embed") &&
    !query.has("payment")
  );
}
