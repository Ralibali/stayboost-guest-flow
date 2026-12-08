import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

const customerFacing = [
  "src/components/landing/FAQ.tsx",
  "src/components/landing/SignupCta.tsx",
  "src/components/landing/Comparison.tsx",
  "src/routes/index.tsx",
  "src/routes/__root.tsx",
  "src/routes/villkor.tsx",
];

describe("StayBoost commercial policy", () => {
  it("explains the optional per-message charge for booking and included SMS for Allt i ett", () => {
    const faq = read("src/components/landing/FAQ.tsx");
    const terms = read("src/routes/villkor.tsx").replace(/\s+/g, " ");
    expect(faq).toContain("Efter aktivering kostar varje levererat sms 2 kr");
    expect(faq).toContain("I Allt i ett ingår sms");
    expect(terms).toContain("2 kr exkl. moms per sms med bekräftad leverans");
    expect(terms).toContain("Äldre abonnemang följer sina avtalade sms-villkor");
    for (const source of customerFacing.map(read)) {
      expect(source).not.toMatch(/449 (kr|kronor)|sms-krediter|överskjutande sms/i);
    }
  });

  it("keeps live marketing honest: trial, demo and walkthrough CTAs, no channel manager", () => {
    const faq = read("src/components/landing/FAQ.tsx");
    const root = read("src/routes/__root.tsx");
    const homepage = read("src/routes/index.tsx");
    const cta = read("src/components/landing/SignupCta.tsx");
    const comparison = read("src/components/landing/Comparison.tsx");

    expect(cta).toContain("Öppna produktdemon");
    expect(cta).toContain('demo = "overview"');
    expect(cta).toContain('to={demo === "addons" ? "/produkten/gast" : "/produkten"}');
    expect(cta).toContain("Logga in");
    // Self-serve: the main action starts the 30-day trial on /app/login?mode=up.
    expect(cta).toContain('search={{ mode: "up" }}');
    expect(cta).toContain("Prova gratis i 30 dagar");
    expect(cta).toContain("Boka 20 min");
    expect(cta).not.toContain("Skapa konto");
    expect(homepage).toContain("Prova gratis");
    expect(homepage).not.toContain("Kom igång");
    // The trial promise matches the terms.
    expect(read("src/routes/villkor.tsx")).toContain("gratis i 30 dagar");
    // Bergs Slussar is our own place: never present it as one customer among many.
    expect(homepage).not.toContain("kundexempel");
    expect(homepage).not.toContain("Populärast");
    expect(homepage).not.toContain("Skapa konto");
    expect(homepage).not.toContain("Igång på en kväll");
    expect(root).not.toContain("igång på en kväll");

    expect(faq).toContain("StayBoost är inte en kanalhanterare för Booking.com eller Airbnb.");
    expect(faq).toContain("Produktdemon visar exempeldata.");

    for (const source of [faq, root]) {
      expect(source).not.toContain("hämtar dina bokningar automatiskt");
      expect(source).not.toContain("En kväll. Koppla bokningarna");
    }

    expect(comparison).toMatch(
      /label:\s*"Kanalhanterare \(Booking\.com, Airbnb\)"[\s\S]*stayboost:\s*"nej"/,
    );
    expect(homepage).toContain('amountForPlan("booking", "month")');
    expect(homepage).toContain('amountForPlan("all", "month")');
    expect(homepage).toContain("2 %");
    expect(homepage).not.toMatch(/\b399\b|\b549\b/);
  });
});
