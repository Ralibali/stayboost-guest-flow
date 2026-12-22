import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ANALYTICS_EVENTS } from "./analytics";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const read = (...parts: string[]) => readFileSync(join(root, ...parts), "utf8");

const LANDING = "src/routes/index.tsx";
const ROOT = "src/routes/__root.tsx";
const SIGNUP = "src/components/landing/SignupCta.tsx";
const STICKY = "src/components/landing/StickyMobileCTA.tsx";
const LEAD = "src/components/landing/LeadMagnet.tsx";
const SMS = "src/components/landing/DemoSms.tsx";
const LIVE = "src/components/landing/LiveDemo.tsx";
const PRODUKTEN = "src/routes/produkten/index.tsx";
const FAQ = "src/components/landing/FAQ.tsx";
const CALC = "src/components/landing/RevenueCalculator.tsx";
const FOUNDER = "src/components/landing/BookFounder.tsx";
const HELPER = "src/lib/analytics.ts";

const FORBIDDEN_EVENT_NAMES = [
  "Signup CTA",
  "Sticky CTA Click",
  "Hero Sms Link Clicked",
  "Lead Magnet Download",
  "Demo SMS Sent",
  "Live Demo Opened",
  "Live Demo:",
  "FAQ Opened",
  "Calculator Used",
  "Founder Call Booked",
  "Form: Submission",
];

const INSTRUMENTED = [
  LANDING,
  ROOT,
  SIGNUP,
  STICKY,
  LEAD,
  SMS,
  LIVE,
  PRODUKTEN,
  FAQ,
  CALC,
  FOUNDER,
];

describe("GA4 installation", () => {
  it("uses the consent-gated transport and removes the Plausible dependency", () => {
    expect(read("package.json")).not.toContain('"@plausible-analytics/tracker"');
    expect(read(HELPER)).toContain("sendAnalyticsEvent");
    expect(read(ROOT)).toContain("initAnalytics");
    expect(read(ROOT)).toContain("AnalyticsConsent");
    expect(read(ROOT)).not.toContain("plausible.io");
  });
});

describe("canonical events only", () => {
  it("does not send legacy or invented event names from instrumented files", () => {
    const corpus = INSTRUMENTED.map((p) => read(p)).join("\n");
    for (const name of FORBIDDEN_EVENT_NAMES) {
      expect(corpus).not.toContain(name);
    }
    expect(corpus).not.toMatch(/w\.plausible\?\.|window\.plausible\(/);
  });

  it("only the three Aurora names exist as event strings in the helper", () => {
    const helper = read(HELPER);
    expect(helper).toContain(`CTA_CLICKED: "${ANALYTICS_EVENTS.CTA_CLICKED}"`);
    expect(helper).toContain(`FORM_STARTED: "${ANALYTICS_EVENTS.FORM_STARTED}"`);
    expect(helper).toContain(`FORM_SUBMITTED: "${ANALYTICS_EVENTS.FORM_SUBMITTED}"`);
    const named = [...helper.matchAll(/"[A-Z][A-Za-z]+(?: [A-Z][A-Za-z]+)+"/g)].map((m) => m[0]);
    expect(named).toEqual(['"CTA Clicked"', '"Form Started"', '"Form Submitted"']);
  });
});

describe("instrumented surfaces", () => {
  it("tracks Prova gratis as the primary landing CTA, the demo second and the walkthrough as help", () => {
    const landing = read(LANDING);
    const signup = read(SIGNUP);
    const sticky = read(STICKY);
    expect(landing).toContain("ANALYTICS_CTAS.PROVA_GRATIS");
    expect(landing).toContain('location: "header"');
    expect(signup).toContain("trackCtaClicked");
    const [primaryTrack, demoTrack, helpTrack] =
      signup.match(/trackCtaClicked\(\{[\s\S]*?\}\)/g) ?? [];
    expect(primaryTrack).toContain("ANALYTICS_CTAS.PROVA_GRATIS");
    expect(demoTrack).toContain("ANALYTICS_CTAS.OPPN_A_PRODUKTDEMON");
    expect(helpTrack).toContain("ANALYTICS_CTAS.BOKA_GENOMGANG");
    expect(signup).toContain('to="/app/login"');
    expect(signup).toContain('search={{ mode: "up" }}');
    expect(signup).toContain('demo = "overview"');
    expect(signup).toContain('to={demo === "addons" ? "/produkten/gast" : "/produkten"}');
    expect(signup).toContain('hash={demo === "addons" ? "tillval" : undefined}');
    expect(read("src/components/landing/CaseStudy.tsx")).toContain('demo="addons"');
    const guest = read("src/routes/produkten/gast.tsx");
    expect(guest).toContain('id="tillval"');
    expect(guest).toContain('location: "addon_demo_receipt"');
    expect(signup).toContain('href="/#boka-samtal"');
    for (const track of [primaryTrack, demoTrack, helpTrack]) {
      expect(track).not.toMatch(/\bemail\b|\btrimmed\b/);
      expect(track).not.toContain("KOM_IGANG");
    }
    expect(sticky).toContain('location: "sticky_mobile"');
    expect(sticky).toContain("ANALYTICS_CTAS.PROVA_GRATIS");
    // The demo itself leads on to the trial.
    expect(read("src/components/produkten/DemoShell.tsx")).toContain("ANALYTICS_CTAS.PROVA_GRATIS");
    expect(landing).toContain('location: "footer"');
  });

  it("names the trial plainly and never collects e-mail on the landing page", () => {
    const landing = read(LANDING);
    const signup = read(SIGNUP);
    const sticky = read(STICKY);
    const primary = [landing, signup, sticky].join("\n");
    expect(signup).toContain("Prova gratis i 30 dagar");
    expect(signup).toContain("Inget kort behövs");
    expect(signup).toContain("Öppna produktdemon");
    expect(sticky).toContain("Prova gratis");
    expect(landing).toContain("Prova gratis");
    expect(primary).not.toMatch(/ANALYTICS_CTAS\.KOM_IGANG/);
    // Signup itself happens on /app/login, with the terms accepted there.
    expect(signup).not.toContain("useNavigate");
    expect(signup).not.toMatch(/type="email"/);
  });

  it("tracks the actual pricing CTA without mislabelling a package as annual billing", () => {
    const landing = read(LANDING);
    expect(landing).toContain("location: `pricing_${plan.key}`");
    expect(landing).toContain("ANALYTICS_CTAS.PROVA_GRATIS");
    expect(landing).not.toContain("ANALYTICS_PLANS.ANNUAL");
  });

  it("tracks /produkten demo CTAs from landing and produkten index", () => {
    const live = read(LIVE);
    const produkten = read(PRODUKTEN);
    const landing = read(LANDING);
    expect(live).toContain("ANALYTICS_CTAS.DEMO");
    expect(live).toContain("demoLocationFromPath");
    expect(produkten).toContain("ANALYTICS_SURFACES.PRODUKTEN");
    expect(produkten).toContain("demoLocationFromPath(c.to)");
    expect(landing).toContain("ANALYTICS_CTAS.DEMO");
    expect(landing).toContain('location: "oversikt"');
  });

  it("tracks SMS test as CTA Clicked without phone", () => {
    const sms = read(SMS);
    const landing = read(LANDING);
    expect(sms).toContain("ANALYTICS_CTAS.SMS_TEST");
    expect(sms).toContain('location: "demo_sms"');
    expect(sms).toContain("trackCtaClicked");
    expect(sms).not.toContain("trackFormSubmitted");
    const smsTrack = sms.match(/trackCtaClicked\(\{[\s\S]*?\}\)/)?.[0] ?? "";
    expect(smsTrack).toContain("SMS_TEST");
    expect(smsTrack).not.toMatch(/phone|email|message/i);
    // The hero keeps one action; the SMS test is no longer linked from it.
    expect(landing).not.toContain("ANALYTICS_CTAS.SMS_TEST");
  });

  it("starts the free-templates form once-helper and submits only after res.ok", () => {
    const lead = read(LEAD);
    expect(lead).toContain("ANALYTICS_FORMS.FREE_TEMPLATES");
    expect(lead).toContain("trackFormStarted");
    expect(lead).toContain("trackFormSubmitted");
    expect(lead).toContain("onFocus={markFormStarted}");

    const submitFn = lead.slice(lead.indexOf("const submit = async"));
    const submittedAt = submitFn.indexOf("trackFormSubmitted");
    const okAt = submitFn.indexOf("if (res.ok)");
    const failAt = submitFn.indexOf('setState("error")');
    expect(okAt).toBeGreaterThan(-1);
    expect(submittedAt).toBeGreaterThan(okAt);
    expect(failAt).toBeGreaterThan(submittedAt);

    const parsedFail = submitFn.indexOf("if (!parsed.success)");
    expect(parsedFail).toBeGreaterThan(-1);
    expect(parsedFail).toBeLessThan(okAt);
    expect(submitFn.slice(parsedFail, okAt)).not.toContain("trackFormSubmitted");
  });

  it("does not put email, phone or free-text into track payloads", () => {
    const files = [LANDING, SIGNUP, STICKY, LEAD, SMS, LIVE, PRODUKTEN];
    for (const file of files) {
      const src = read(file);
      const trackBlocks =
        src.match(/track(?:CtaClicked|FormStarted|FormSubmitted)\(\{[\s\S]*?\}\)/g) ?? [];
      expect(trackBlocks.length).toBeGreaterThan(0);
      for (const block of trackBlocks) {
        expect(block).not.toMatch(/\bemail\b|\bphone\b|\bname\b|\bmessage\b/i);
        expect(block).not.toContain("@");
      }
    }
  });
});
