import { amountForPlan } from "../../supabase/functions/_shared/saas-stripe";
import { canonicalUrl } from "./site-url";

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
