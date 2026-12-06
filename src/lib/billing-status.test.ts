import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { billingSituation, openBilling, priceLabel, type BillingStatus } from "./billing-status";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), trackCheckout: vi.fn(), assign: vi.fn() }));
vi.mock("./supabase", () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock("./owner-funnel", () => ({ trackSubscriptionCheckoutOpened: mocks.trackCheckout }));

const now = new Date("2026-12-01T12:00:00Z");
const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString();
const status = (patch: Partial<BillingStatus>): BillingStatus => ({
  enabled: true,
  subscription: null,
  trialEndsAt: null,
  bookingPaused: false,
  ...patch,
});
const subscription = (value: string) => ({
  status: value,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  hasCustomer: true,
  hasSubscription: true,
});

describe("billing situation in the operator view", () => {
  it("counts down the free trial until a plan is chosen", () => {
    expect(billingSituation(status({ trialEndsAt: inDays(12) }), now)).toEqual({
      kind: "trial",
      daysLeft: 12,
    });
    expect(
      billingSituation(
        status({ trialEndsAt: inDays(12), subscription: subscription("trialing") }),
        now,
      ),
    ).toEqual({ kind: "paying" });
  });

  it("puts a paused booking page and a failed payment first", () => {
    expect(
      billingSituation(status({ trialEndsAt: inDays(-1), bookingPaused: true }), now).kind,
    ).toBe("paused");
    expect(billingSituation(status({ subscription: subscription("past_due") }), now).kind).toBe(
      "past_due",
    );
  });

  it("says nothing without Stripe, without a trial, or before the status loads", () => {
    expect(billingSituation(undefined, now).kind).toBe("none");
    expect(billingSituation(status({ enabled: false, trialEndsAt: inDays(2) }), now).kind).toBe(
      "none",
    );
    expect(billingSituation(status({}), now).kind).toBe("none");
  });

  it("shows the same prices as the landing page", () => {
    expect(priceLabel("all", "month")).toBe("499 kr/mån");
    expect(priceLabel("booking", "month")).toBe("449 kr/mån");
    expect(priceLabel("all", "year").replace(/\s/g, " ")).toBe("4 990 kr/år");
    expect(priceLabel("booking", "year").replace(/\s/g, " ")).toBe("4 490 kr/år");
  });
});

describe("subscription checkout measurement", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.trackCheckout.mockImplementation((_choice, callback) => callback?.());
    vi.stubGlobal("window", { location: { assign: mocks.assign } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("records a valid Checkout response before navigating, without sending its private URL", async () => {
    let respond!: (result: unknown) => void;
    let finish!: () => void;
    mocks.invoke.mockReturnValue(new Promise((resolve) => (respond = resolve)));
    mocks.trackCheckout.mockImplementation((_choice, callback) => (finish = callback));
    const choice = { plan: "all" as const, interval: "month" as const };
    const pending = openBilling("checkout", choice);
    expect(mocks.trackCheckout).not.toHaveBeenCalled();
    const url = "https://checkout.stripe.com/c/pay/private-session-token";
    respond({ data: { url }, error: null });
    await vi.waitFor(() => expect(mocks.trackCheckout).toHaveBeenCalledOnce());
    expect(mocks.trackCheckout).toHaveBeenCalledWith(choice, expect.any(Function));
    expect(JSON.stringify(mocks.trackCheckout.mock.calls)).not.toContain("private-session-token");
    expect(mocks.assign).not.toHaveBeenCalled();
    finish();
    expect(await pending).toBeNull();
    expect(mocks.assign).toHaveBeenCalledExactlyOnceWith(url);
  });

  it.each([
    { data: null, error: { message: "unavailable" } },
    { data: {}, error: null },
    { data: { url: "" }, error: null },
    { data: { url: "https://example.invalid/checkout" }, error: null },
    { data: { url: "https://checkout.stripe.com.evil.invalid/pay" }, error: null },
    { data: { url: "https://owner:secret@checkout.stripe.com/pay" }, error: null },
    { data: { url: "javascript:alert(1)" }, error: null },
  ])(
    "does not record or follow an unsuccessful or unsafe Checkout response: %j",
    async (result) => {
      mocks.invoke.mockResolvedValue(result);
      expect(await openBilling("checkout", { plan: "booking", interval: "year" })).toContain(
        "Kunde inte öppna Stripe",
      );
      expect(mocks.trackCheckout).not.toHaveBeenCalled();
      expect(mocks.assign).not.toHaveBeenCalled();
    },
  );

  it("returns a recoverable error after a network failure without recording a conversion", async () => {
    mocks.invoke.mockRejectedValue(new Error("fetch failed"));
    expect(await openBilling("checkout")).toContain("Kunde inte öppna Stripe");
    expect(mocks.trackCheckout).not.toHaveBeenCalled();
    expect(mocks.assign).not.toHaveBeenCalled();
  });

  it("does not count the existing customer's billing portal as a new Checkout", async () => {
    const url = "https://billing.stripe.com/p/session/private-portal-token";
    mocks.invoke.mockResolvedValue({ data: { url }, error: null });
    expect(await openBilling("portal")).toBeNull();
    expect(mocks.assign).toHaveBeenCalledExactlyOnceWith(url);
    expect(mocks.trackCheckout).not.toHaveBeenCalled();
  });
});
