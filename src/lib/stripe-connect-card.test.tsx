// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StripeConnectCard } from "../components/app/StripeConnectCard";

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("./supabase", () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  mocks.invoke.mockReset();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

async function mount(propertyId = "place") {
  await act(async () => root.render(<StripeConnectCard propertyId={propertyId} />));
}

function button(label: string) {
  return Array.from(container.querySelectorAll("button")).find((b) => b.textContent === label);
}

function reply(data: unknown) {
  mocks.invoke.mockResolvedValueOnce({ data, error: null });
}

describe("Stripe Connect in owner settings", () => {
  it("explains unavailable Connect and rechecks without creating an account", async () => {
    reply({ available: false, legacy: false, account: null });
    await mount();
    expect(container.textContent).toContain("aktivera Stripe Connect");
    expect(container.querySelector('a[href^="mailto:"]')).toBeTruthy();
    expect(button("Koppla Stripe")).toBeUndefined();
    reply({ available: true, account: null });
    await act(async () => button("Kontrollera status")!.click());
    expect(button("Koppla Stripe")).toBeTruthy();
    expect(mocks.invoke.mock.calls.map(([, options]) => options.body.action)).toEqual([
      "status",
      "status",
    ]);
  });

  it("recognises the existing payment setup without asking for a second account", async () => {
    reply({ available: false, legacy: true, account: null });
    await mount();
    expect(container.textContent).toContain("Kortbetalning är redan inställd");
    expect(button("Koppla Stripe")).toBeUndefined();
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
  });

  it("distinguishes a failed status lookup from unavailable Connect", async () => {
    mocks.invoke.mockRejectedValueOnce(new Error("private diagnostic"));
    await mount();
    expect(container.textContent).not.toContain("private diagnostic");
    expect(container.textContent).not.toContain("aktivera Stripe Connect");
    reply({ available: true, account: null });
    await act(async () => button("Försök igen")!.click());
    expect(button("Koppla Stripe")).toBeTruthy();
  });

  it("checks payment and payout status separately after a Stripe return", async () => {
    window.history.replaceState(null, "", "/app/installningar?stripe=return");
    const account = { detailsSubmitted: true, chargesEnabled: false, payoutsEnabled: false };
    reply({ available: true, account });
    await mount();
    expect(container.textContent).not.toContain("Klart!");
    expect(container.textContent).toContain("ännu inte aktiverat kortbetalningar");
    reply({ available: true, account: { ...account, chargesEnabled: true } });
    await act(async () => button("Kontrollera status")!.click());
    expect(container.textContent).toContain("Utbetalningar till din bank är ännu inte aktiva");
    reply({ available: true, account: { ...account, chargesEnabled: true, payoutsEnabled: true } });
    await act(async () => button("Kontrollera status")!.click());
    expect(container.textContent).toContain("Stripe har aktiverat utbetalningar");
    expect(button("Fortsätt hos Stripe")).toBeUndefined();
    expect(button("Koppla Stripe")).toBeUndefined();
  });

  it("only requests one fresh link on click and rejects an unexpected destination", async () => {
    window.history.replaceState(null, "", "/app/installningar?stripe=refresh");
    reply({ available: true, account: { detailsSubmitted: false } });
    await mount();
    expect(container.textContent).toContain("Länken till Stripe hann gå ut");
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    reply({ url: "https://connect.stripe.com.example.test/setup" });
    const resume = button("Fortsätt hos Stripe")!;
    await act(async () => {
      resume.click();
      resume.click();
    });
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    expect(mocks.invoke).toHaveBeenLastCalledWith("stripe-connect", {
      body: { action: "onboard", propertyId: "place" },
    });
    expect(container.querySelector('[role="alert"]')).toBeTruthy();
    expect(container.textContent).not.toContain("example.test");
    expect(container.textContent).toContain("Kontakta StayBoost");
    await mount("another-place");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(button("Fortsätt hos Stripe")).toBeUndefined();
  });
});
