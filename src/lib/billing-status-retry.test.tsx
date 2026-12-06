// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SubscriptionCard } from "../components/app/SubscriptionCard";
import { BillingPanel } from "../components/app/BillingPanel";
import { forgetBillingStatus, type BillingStatus } from "./billing-status";

type AuthSession = { user: { id: string } } | null;
const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  getSession: vi.fn(),
  session: { user: { id: "owner-a" } } as AuthSession,
  authCallbacks: new Set<(event: string, session: AuthSession) => void>(),
}));
vi.mock("./supabase", () => ({
  supabase: {
    functions: { invoke: mocks.invoke },
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: (callback: (event: string, session: AuthSession) => void) => {
        mocks.authCallbacks.add(callback);
        return {
          data: { subscription: { unsubscribe: () => mocks.authCallbacks.delete(callback) } },
        };
      },
    },
  },
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, hash, ...props }: { children: ReactNode; to: string; hash?: string }) => (
    <a href={`${to}${hash ? `#${hash}` : ""}`} {...props}>
      {children}
    </a>
  ),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const trial: BillingStatus = {
  enabled: true,
  subscription: null,
  trialEndsAt: "2099-12-30T12:00:00Z",
  bookingPaused: false,
};
const disabled: BillingStatus = {
  enabled: false,
  subscription: null,
  trialEndsAt: null,
  bookingPaused: false,
};
const active: BillingStatus = {
  ...trial,
  subscription: {
    status: "active",
    currentPeriodEnd: "2099-12-30T12:00:00Z",
    cancelAtPeriodEnd: false,
    hasCustomer: true,
    hasSubscription: true,
    plan: "all",
    planInterval: "month",
  },
};
type Result = { data: BillingStatus | null; error: object | null };
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  forgetBillingStatus();
  mocks.invoke.mockReset();
  mocks.getSession.mockReset();
  mocks.authCallbacks.clear();
  mocks.session = { user: { id: "owner-a" } };
  mocks.getSession.mockImplementation(async () => ({
    data: { session: mocks.session },
    error: null,
  }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.history.replaceState({}, "", "/app/installningar");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  forgetBillingStatus();
  vi.unstubAllGlobals();
});

function button(text: string) {
  const match = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
    (element) => element.textContent?.trim() === text,
  );
  expect(match, `Button ${text}`).toBeDefined();
  return match!;
}

async function authChange(session: AuthSession) {
  await act(async () => {
    mocks.session = session;
    for (const callback of mocks.authCallbacks)
      callback(session ? "SIGNED_IN" : "SIGNED_OUT", session);
  });
}

describe("retryable owner billing status", () => {
  it("shares one read and restores plan choices and sidebar after a failed read is retried", async () => {
    const first = deferred<Result>();
    mocks.invoke
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ data: trial, error: null });
    await act(async () =>
      root.render(
        <>
          <BillingPanel />
          <SubscriptionCard />
        </>,
      ),
    );
    expect(mocks.invoke).toHaveBeenCalledTimes(1);

    await act(async () => first.resolve({ data: null, error: { message: "Network failed" } }));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("kunde inte hämtas");
    expect(container.textContent).not.toContain("Stripe är inte inställd");
    expect(container.textContent).not.toContain("Inget abonnemang");
    expect(
      container.querySelector('a[href="/app/installningar#abonnemang"]')?.textContent,
    ).toContain("Status kunde inte hämtas");

    await act(async () => button("Försök igen").click());
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(button("Välj Bokningssystem").disabled).toBe(false);
    expect(button("Välj Allt i ett").disabled).toBe(false);
    expect(container.textContent).toContain("449 kr/mån");
    expect(container.textContent).toContain("499 kr/mån");
    expect(
      container.querySelector('a[href="/app/installningar#abonnemang"]')?.textContent,
    ).toContain("Gratis i");
  });

  it("does not cache a thrown provider error as disabled billing for the next view", async () => {
    mocks.invoke
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce({ data: trial, error: null });
    await act(async () =>
      root.render(
        <>
          <BillingPanel />
          <SubscriptionCard key="first" />
        </>,
      ),
    );
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    await act(async () =>
      root.render(
        <>
          <BillingPanel />
          <SubscriptionCard key="second" />
        </>,
      ),
    );
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    expect(button("Välj Allt i ett").disabled).toBe(false);
  });

  it("keeps a successfully confirmed disabled configuration separate from read errors", async () => {
    mocks.invoke.mockResolvedValue({ data: disabled, error: null });
    await act(async () =>
      root.render(
        <>
          <BillingPanel />
          <SubscriptionCard key="first" />
        </>,
      ),
    );
    expect(container.textContent).toContain("Betalning via Stripe är inte inställd ännu.");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    await act(async () =>
      root.render(
        <>
          <BillingPanel />
          <SubscriptionCard key="second" />
        </>,
      ),
    );
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
  });

  it("treats a malformed status response as retryable instead of a disabled configuration", async () => {
    mocks.invoke.mockResolvedValue({ data: { error: "upstream_failed" }, error: null });
    await act(async () => root.render(<SubscriptionCard />));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(button("Försök igen").disabled).toBe(false);
    expect(container.textContent).not.toContain("Stripe är inte inställd");
  });

  it("ignores a prior request after the billing cache is cleared at logout", async () => {
    const oldRequest = deferred<Result>();
    const newRequest = deferred<Result>();
    mocks.invoke.mockReturnValueOnce(oldRequest.promise).mockReturnValueOnce(newRequest.promise);
    await act(async () => root.render(<SubscriptionCard key="old-owner" />));
    await act(async () => {
      forgetBillingStatus();
      root.render(<SubscriptionCard key="new-owner" />);
    });
    await act(async () => newRequest.resolve({ data: trial, error: null }));
    await act(async () => oldRequest.resolve({ data: active, error: null }));
    expect(button("Välj Allt i ett").disabled).toBe(false);
    expect(container.textContent).not.toContain("Hantera abonnemang");
  });

  it("clears a cached owner's status on cross-tab sign-out and fetches the next owner's status", async () => {
    const nextOwner = deferred<Result>();
    mocks.invoke
      .mockResolvedValueOnce({ data: active, error: null })
      .mockReturnValueOnce(nextOwner.promise);
    await act(async () =>
      root.render(
        <>
          <BillingPanel />
          <SubscriptionCard />
        </>,
      ),
    );
    expect(container.textContent).toContain("Hantera abonnemang");
    expect(mocks.authCallbacks.size).toBe(1);

    await authChange(null);
    expect(container.textContent).not.toContain("Hantera abonnemang");
    expect(container.textContent).not.toContain("Allt i ett");
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    await authChange({ user: { id: "owner-b" } });
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    expect(container.textContent).not.toContain("Allt i ett");
    await act(async () => nextOwner.resolve({ data: trial, error: null }));
    expect(button("Välj Allt i ett").disabled).toBe(false);
    expect(container.textContent).not.toContain("Hantera abonnemang");
  });

  it("ignores owner A's late billing response after cross-tab sign-out and owner B sign-in", async () => {
    const ownerA = deferred<Result>();
    const ownerB = deferred<Result>();
    mocks.invoke.mockReturnValueOnce(ownerA.promise).mockReturnValueOnce(ownerB.promise);
    await act(async () =>
      root.render(
        <>
          <BillingPanel />
          <SubscriptionCard />
        </>,
      ),
    );
    await authChange(null);
    await authChange({ user: { id: "owner-b" } });
    await act(async () => ownerB.resolve({ data: trial, error: null }));
    await act(async () => ownerA.resolve({ data: active, error: null }));
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    expect(button("Välj Allt i ett").disabled).toBe(false);
    expect(container.textContent).not.toContain("Hantera abonnemang");
  });

  it("does not let a late initial session read overwrite a newer auth event", async () => {
    const oldSession = deferred<{ data: { session: AuthSession }; error: null }>();
    mocks.getSession.mockReturnValueOnce(oldSession.promise);
    mocks.invoke.mockResolvedValue({ data: trial, error: null });
    await act(async () => root.render(<SubscriptionCard />));
    expect(mocks.invoke).not.toHaveBeenCalled();
    await authChange({ user: { id: "owner-b" } });
    await act(async () =>
      oldSession.resolve({ data: { session: { user: { id: "owner-a" } } }, error: null }),
    );
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    expect(button("Välj Allt i ett").disabled).toBe(false);
  });

  it("does not treat a Checkout return URL as proof of an active subscription", async () => {
    window.history.replaceState({}, "", "/app/installningar?billing=success");
    mocks.invoke
      .mockResolvedValueOnce({ data: trial, error: null })
      .mockResolvedValueOnce({ data: active, error: null });
    await act(async () => root.render(<SubscriptionCard />));
    expect(container.textContent).toContain("Abonnemanget är inte bekräftat ännu");
    expect(container.textContent).not.toContain("Klart! Abonnemanget är igång.");
    await act(async () => button("Uppdatera betalningsstatus").click());
    expect(container.textContent).toContain("Klart! Abonnemanget är igång.");
    expect(button("Hantera abonnemang").disabled).toBe(false);
  });
});
