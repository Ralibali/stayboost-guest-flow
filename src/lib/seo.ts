import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";
import { canonicalUrl } from "./site-url";

/** Google cuts long titles. Add the brand only when the whole title fits. */
export function pageTitle(subject: string) {
  const branded = `${subject} | StayBoost`;
  return branded.length <= 60 ? branded : subject;
}

/** Breadcrumb from the home page, as a head script. */
export function breadcrumbScript(...trail: { name: string; path: string }[]) {
  return {
    type: "application/ld+json",
    children: JSON.stringify({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [{ name: "StayBoost", path: "/" }, ...trail].map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: canonicalUrl(item.path),
      })),
    }).replaceAll("<", "\\u003c"),
  };
}

/** Use only on the sales page, where these plans and prices are visible. */
export function getSoftwareApplicationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${canonicalUrl("/")}#software`,
    name: "StayBoost",
    url: canonicalUrl("/"),
    description:
      "Bokningssystem för glamping, stugor och B&B. Ta emot direktbokningar på din hemsida, sälj tillval och samla den dagliga driften.",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: "sv",
    offers: (["booking", "all"] as const).map((plan) => ({
      "@type": "Offer",
      name: plan === "booking" ? "Bokningssystem" : "Allt i ett",
      url: `${canonicalUrl("/")}#pris`,
      price: String(amountForPlan(plan, "month") / 100),
      priceCurrency: "SEK",
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: String(amountForPlan(plan, "month") / 100),
        priceCurrency: "SEK",
        billingDuration: "P1M",
        valueAddedTaxIncluded: false,
      },
    })),
  };
}
