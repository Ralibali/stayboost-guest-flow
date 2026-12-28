import { describe, expect, it } from "vitest";
import {
  guestAgreementLinks,
  termsHaveChanged,
} from "../../supabase/functions/_shared/guest-agreement";

describe("The guest agrees to this property's offer", () => {
  it.each(["sv", "en", "de", "da", "no"])("uses canonical glamping documents in %s", (lang) => {
    const site = "https://goglampingsweden.se" + (["en", "de"].includes(lang) ? "/" + lang : "");
    expect(guestAgreementLinks("anlaggning-c96440", lang, "https://other.invalid/doc")).toEqual({
      termsUrl: site + "/bokningsvillkor",
      privacyUrl: site + "/integritet",
    });
  });
  it("uses the configured glamping identifier and detects a deployment mismatch", () => {
    const url = "https://goglampingsweden.se/en/bokningsvillkor";
    const web = guestAgreementLinks("alt", "en", null, "alt");
    expect(web.termsUrl).toBe(url);
    expect(guestAgreementLinks("anlaggning-c96440", "en", null, "alt").termsUrl).toBeNull();
    expect(guestAgreementLinks("anlaggning-c96440", "en", null, "  ").termsUrl).toBe(url);
    expect(termsHaveChanged(web.termsUrl, guestAgreementLinks("alt", "en", null).termsUrl)).toBe(
      true,
    );
  });
  it.each([
    null,
    undefined,
    "",
    "http://host.example/rules",
    "/villkor",
    "https://host:password@example.test/terms",
    "https://stayboost.se/villkor?lang=sv",
    "https://www.stayboost.se/integritetspolicy/",
  ])("has no substitute links for missing or invalid documents (%s)", (url) => {
    expect(guestAgreementLinks("host", "sv", url)).toEqual({ termsUrl: null, privacyUrl: null });
  });
  it("uses the actual host's booking terms", () => {
    const url = "https://host.example/villkor?lang=sv";
    expect(guestAgreementLinks("host", "sv", " " + url + " ")).toEqual({
      termsUrl: url,
      privacyUrl: null,
    });
  });
  it("catches an added, removed or changed link before book or pay", () => {
    const url = "https://host.example/terms";
    expect(termsHaveChanged(null, url)).toBe(true);
    expect(termsHaveChanged(url, null)).toBe(true);
    expect(termsHaveChanged(url, url + "-new")).toBe(true);
    expect(termsHaveChanged(url, url)).toBe(false);
    expect(termsHaveChanged(null, null)).toBe(false);
    expect(termsHaveChanged(undefined, url)).toBe(false); // legacy clients only
  });
});
