import { describe, expect, it } from "vitest";
import {
  checkoutReturnKind,
  siteTakesCancelledReturn,
  bookingLanguage,
  EMBED_MAX_HEIGHT,
  EMBED_MIN_HEIGHT,
  embedFrameHeight,
  extraAddedEvent,
  GLAMPING_ORIGINS,
  GOGLAMPING_PROPERTY_SLUG,
  glampingEmbedTarget,
  isGlampingProperty,
  isHostedStripeCheckout,
  parseEmbedViewport,
  siteTakesPaidReturn,
} from "./glamping-embed";

describe("Glamping embed contract", () => {
  it("connects the canonical glamping property when no build-time override is supplied", () => {
    expect(GOGLAMPING_PROPERTY_SLUG).toBe("anlaggning-c96440");
    expect(
      glampingEmbedTarget(
        GOGLAMPING_PROPERTY_SLUG,
        GOGLAMPING_PROPERTY_SLUG,
        "?embed=goglamping",
        "https://goglampingsweden.se/boka",
      ),
    ).toBe("https://goglampingsweden.se");
    expect(
      glampingEmbedTarget(
        "another-property",
        GOGLAMPING_PROPERTY_SLUG,
        "?embed=goglamping",
        "https://goglampingsweden.se/boka",
      ),
    ).toBeNull();
  });
  it("requires a configured property, explicit embed mode and the correct parent", () => {
    expect(
      glampingEmbedTarget(
        "example",
        "example",
        "?embed=goglamping",
        "https://goglampingsweden.se/boka",
      ),
    ).toBe("https://goglampingsweden.se");
    expect(
      glampingEmbedTarget("example", undefined, "?embed=goglamping", "https://goglampingsweden.se"),
    ).toBeNull();
    expect(
      glampingEmbedTarget("other", "example", "?embed=goglamping", "https://goglampingsweden.se"),
    ).toBeNull();
    expect(glampingEmbedTarget("example", "example", "", "https://goglampingsweden.se")).toBeNull();
    expect(
      glampingEmbedTarget(
        "example",
        "example",
        "?embed=goglamping",
        "https://goglampingsweden.se.evil.example",
      ),
    ).toBeNull();
    expect(glampingEmbedTarget("example", "example", "?embed=goglamping", "")).toBeNull();
  });
  it("does not change other properties' booking terms", () => {
    expect(isGlampingProperty("other", "example")).toBe(false);
    expect(isGlampingProperty("example", "example")).toBe(true);
    expect(isGlampingProperty("", undefined)).toBe(false);
  });
  it("only accepts supported languages", () => {
    for (const lang of ["sv", "en", "de", "da", "no"])
      expect(bookingLanguage(`?lang=${lang}`)).toBe(lang);
    expect(bookingLanguage("?lang=unknown")).toBeNull();
    expect(bookingLanguage("")).toBeNull();
  });
  it("answers the website on both its apex and www host but no look-alike", () => {
    expect(
      glampingEmbedTarget(
        "example",
        "example",
        "?embed=goglamping",
        "https://www.goglampingsweden.se/",
      ),
    ).toBe("https://www.goglampingsweden.se");
    expect(GLAMPING_ORIGINS).toEqual([
      "https://goglampingsweden.se",
      "https://www.goglampingsweden.se",
    ]);
    for (const referrer of [
      "http://goglampingsweden.se/",
      "https://www.goglampingsweden.se.evil.example/",
      "https://evil-goglampingsweden.se/",
      "https://goglampingsweden.se:8443/",
    ])
      expect(glampingEmbedTarget("example", "example", "?embed=goglamping", referrer)).toBeNull();
  });
  it("bounds the frame height reported to the parent", () => {
    expect(embedFrameHeight(1234.2)).toBe(1235);
    expect(embedFrameHeight(10)).toBe(EMBED_MIN_HEIGHT);
    expect(embedFrameHeight(10_000_000)).toBe(EMBED_MAX_HEIGHT);
    for (const invalid of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, "900", null])
      expect(embedFrameHeight(invalid)).toBeNull();
  });
  it("accepts only a well-formed visible-area report from the parent", () => {
    expect(parseEmbedViewport({ type: "stayboost:viewport", top: 120.4, height: 700.6 })).toEqual({
      top: 120,
      height: 701,
    });
    expect(parseEmbedViewport({ type: "stayboost:viewport", top: 0, height: 640 })).toEqual({
      top: 0,
      height: 640,
    });
    for (const invalid of [
      null,
      "stayboost:viewport",
      { type: "stayboost:resize", top: 0, height: 640 },
      { type: "stayboost:viewport", top: -1, height: 640 },
      { type: "stayboost:viewport", top: 0, height: 0 },
      { type: "stayboost:viewport", top: "0", height: 640 },
      { type: "stayboost:viewport", top: 0, height: Number.NaN },
    ])
      expect(parseEmbedViewport(invalid)).toBeNull();
  });
  it("rejects a substituted payment destination", () => {
    expect(isHostedStripeCheckout("https://checkout.stripe.com/c/pay/test")).toBe(true);
    expect(isHostedStripeCheckout("https://checkout.stripe.com.evil.example/pay")).toBe(false);
    expect(isHostedStripeCheckout("javascript:alert(1)")).toBe(false);
    expect(isHostedStripeCheckout("https://user@checkout.stripe.com/pay")).toBe(false);
  });
  it("reports an extra once, when it goes from none to some", () => {
    expect(extraAddedEvent("Sen utcheckning", 0, 1)).toEqual({
      name: "extra_added",
      extra: "Sen utcheckning",
    });
    expect(extraAddedEvent("Sen utcheckning", 1, 2)).toBeNull();
    expect(extraAddedEvent("Sen utcheckning", 1, 0)).toBeNull();
    expect(extraAddedEvent(`  ${"x".repeat(60)}  `, 0, 1)).toEqual({
      name: "extra_added",
      extra: "x".repeat(40),
    });
  });
  it("takes the guest back to the site only when the site asks for it", () => {
    expect(siteTakesPaidReturn("?lang=sv&embed=goglamping&returnTo=goglamping")).toBe(true);
    expect(siteTakesPaidReturn("?lang=sv&embed=goglamping")).toBe(false);
    expect(siteTakesPaidReturn("?returnTo=https://evil.example")).toBe(false);
    expect(siteTakesCancelledReturn("?returnTo=goglamping&returnOnCancel=1")).toBe(true);
    expect(siteTakesCancelledReturn("?returnTo=goglamping")).toBe(false);
    expect(siteTakesCancelledReturn("?returnOnCancel=1")).toBe(false);
    expect(checkoutReturnKind("?embed=goglamping&payment=paid")).toBe("paid");
    expect(checkoutReturnKind("?embed=goglamping&payment=cancelled")).toBe("cancelled");
    expect(checkoutReturnKind("?payment=unknown")).toBeNull();
    expect(checkoutReturnKind("")).toBeNull();
  });
});
