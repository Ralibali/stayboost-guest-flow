import { afterEach, describe, expect, it, vi } from "vitest";

async function setup() {
  const gtag = vi.fn();
  vi.stubGlobal("window", {
    location: {
      hostname: "stayboost.se",
      origin: "https://stayboost.se",
      pathname: "/app/login",
      href: "https://stayboost.se/app/login?email=owner@example.invalid#access_token=private-token",
      search: "?email=owner@example.invalid",
    },
    history: { pushState: vi.fn(), replaceState: vi.fn() },
    addEventListener: vi.fn(),
    setTimeout: globalThis.setTimeout,
    gtag,
  });
  vi.stubGlobal("document", {
    referrer: "https://stayboost.se/g/private-guest-token",
    cookie: "",
    querySelector: () => ({}),
    addEventListener: vi.fn(),
  });
  vi.stubGlobal("localStorage", { getItem: () => null });
  const runtime = await import("./ga4Runtime");
  const funnel = await import("./owner-funnel");
  runtime.initGa4({
    measurementId: "G-TEST123",
    hosts: ["stayboost.se"],
    excluded: ["/app", "/g", "/admin"],
    consentKey: "test",
  });
  gtag.mockClear();
  return { runtime, funnel, gtag };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("owner funnel privacy", () => {
  it("does not send or later replay milestones collected without consent", async () => {
    const { runtime, funnel, gtag } = await setup();
    funnel.trackOwnerSignupSucceeded();
    funnel.trackOwnerOnboardingSucceeded();
    funnel.trackSubscriptionCheckoutOpened({ plan: "booking", interval: "month" });
    expect(gtag).not.toHaveBeenCalled();
    runtime.setAnalyticsConsent(true);
    expect(gtag.mock.calls.filter(([command]) => command === "event")).toEqual([]);
  });

  it("uses /internal and only controlled plan values, without private URLs or customer data", async () => {
    const { runtime, funnel, gtag } = await setup();
    runtime.setAnalyticsConsent(true);
    gtag.mockClear();
    const choice = {
      plan: "all" as const,
      interval: "year" as const,
      name: "Private Owner",
      email: "owner@example.invalid",
      user_id: "private-user-id",
      propertyId: "private-property-id",
      token: "private-token",
    };
    funnel.trackOwnerSignupSucceeded();
    funnel.trackOwnerOnboardingSucceeded();
    funnel.trackSubscriptionCheckoutOpened(choice);
    expect(gtag.mock.calls.map(([, event]) => event)).toEqual([
      "owner_signup_succeeded",
      "property_onboarding_succeeded",
      "subscription_checkout_opened",
    ]);
    for (const [, , payload] of gtag.mock.calls) {
      expect(payload).toMatchObject({
        page_location: "https://stayboost.se/internal",
        page_title: "/internal",
        page_referrer: "",
      });
      for (const key of ["name", "email", "user_id", "propertyId", "token", "value", "currency"])
        expect(payload).not.toHaveProperty(key);
    }
    expect(gtag.mock.calls[2][2]).toMatchObject({ plan: "all", interval: "year" });
    expect(JSON.stringify(gtag.mock.calls)).not.toMatch(
      /Private Owner|owner@|private-|access_token/,
    );

    gtag.mockClear();
    for (const path of ["/app/login", "/g/private-guest-token", "/admin"]) {
      window.location.href = `https://stayboost.se${path}`;
      runtime.sendAnalyticsEvent("pageview");
    }
    expect(gtag).not.toHaveBeenCalled();
    runtime.setAnalyticsConsent(false);
    gtag.mockClear();
    funnel.trackOwnerSignupSucceeded();
    funnel.trackOwnerOnboardingSucceeded();
    funnel.trackSubscriptionCheckoutOpened(choice);
    expect(gtag).not.toHaveBeenCalled();
  });

  it("drops values outside the plan and interval enums", async () => {
    const { runtime, funnel, gtag } = await setup();
    runtime.setAnalyticsConsent(true);
    gtag.mockClear();
    funnel.trackSubscriptionCheckoutOpened({
      plan: "owner@example.invalid",
      interval: "private-token",
    } as unknown as Parameters<typeof funnel.trackSubscriptionCheckoutOpened>[0]);
    expect(gtag).toHaveBeenCalledOnce();
    expect(gtag.mock.calls[0][2]).not.toHaveProperty("plan");
    expect(gtag.mock.calls[0][2]).not.toHaveProperty("interval");
    expect(JSON.stringify(gtag.mock.calls)).not.toMatch(/owner@|private-token/);
  });

  it("continues immediately without consent and bounds an analytics wait to 750 ms", async () => {
    vi.useFakeTimers();
    const { runtime, funnel, gtag } = await setup();
    const continueToCheckout = vi.fn();
    funnel.trackSubscriptionCheckoutOpened(undefined, continueToCheckout);
    expect(continueToCheckout).toHaveBeenCalledOnce();
    runtime.setAnalyticsConsent(true);
    gtag.mockClear();
    continueToCheckout.mockClear();
    funnel.trackSubscriptionCheckoutOpened(
      { plan: "booking", interval: "month" },
      continueToCheckout,
    );
    expect(continueToCheckout).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(749);
    expect(continueToCheckout).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(continueToCheckout).toHaveBeenCalledOnce();
    gtag.mock.calls[0][2].event_callback();
    expect(continueToCheckout).toHaveBeenCalledOnce();
  });
});
