import { sanitizedHttpsUrl } from "./public-links.ts";

/** Canonical guest links shared by the public form and its booking snapshot. */
export function guestAgreementLinks(
  slug: string,
  language: string,
  configured: unknown,
  glampingSlug?: string,
) {
  if (slug === (glampingSlug?.trim() || "anlaggning-c96440")) {
    const prefix = language === "en" || language === "de" ? "/" + language : "";
    const site = "https://goglampingsweden.se" + prefix;
    return { termsUrl: site + "/bokningsvillkor", privacyUrl: site + "/integritet" };
  }

  const url = sanitizedHttpsUrl(configured);
  if (url) {
    const { hostname, pathname } = new URL(url);
    const systemDocument =
      /^(?:www\.)?stayboost\.se\.?$/i.test(hostname) &&
      /^\/*(?:villkor|integritetspolicy)\/*$/i.test(pathname);
    if (!systemDocument) return { termsUrl: url, privacyUrl: null };
  }
  // The host may have set only the terms displayed inline in the booking.
  return { termsUrl: null, privacyUrl: null };
}

export function termsHaveChanged(displayed: unknown, current: string | null) {
  // Requests sent before this field existed cannot prove the URL. Keep them
  // compatible and mark their provenance explicitly in the stored snapshot.
  return displayed !== undefined && displayed !== current;
}
