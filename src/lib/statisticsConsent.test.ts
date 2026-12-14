import { describe, expect, it } from "vitest";
import { CONSENT_TTL_MS, hasOwnConsentLink, parseStatisticsConsent } from "./statisticsConsent";
describe("explicit statistics consent", () => {
  it("uses the footer on the landing page, demo and guest booking routes", () => {
    for (const path of ["/", "/produkten", "/produkten/boka", "/produkten/gast", "/boka/stuga"]) {
      expect(hasOwnConsentLink(path)).toBe(true);
    }
    for (const path of ["/produkten-extra", "/app/login", "/blogg"]) {
      expect(hasOwnConsentLink(path)).toBe(false);
    }
  });

  const now = 2000000000000;
  const choice = (analytics: boolean, timestamp = now) =>
    JSON.stringify({ version: 2, analytics, timestamp });
  it("accepts only a current explicit choice", () => {
    expect(parseStatisticsConsent(choice(true), now)?.analytics).toBe(true);
    expect(parseStatisticsConsent(choice(false), now)?.analytics).toBe(false);
  });
  it("requires a new choice after expiry or legacy, corrupt or future records", () => {
    for (const raw of [
      "accepted",
      "declined",
      "{}",
      "{",
      null,
      choice(true, now + 1),
      choice(true, now - CONSENT_TTL_MS),
    ]) {
      expect(parseStatisticsConsent(raw, now)).toBeNull();
    }
  });
});
