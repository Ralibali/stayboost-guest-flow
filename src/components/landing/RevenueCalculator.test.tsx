// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { DemoShell } from "@/components/produkten/DemoShell";
import { __setAnalyticsSinkForTests } from "@/lib/analytics";
import { amountForPlan } from "../../../supabase/functions/_shared/saas-stripe";
import { RevenueCalculator } from "./RevenueCalculator";

it("carries a custom estimate to the demo and back without query parameters or analytics values", async () => {
  const parent = createRootRoute();
  const home = createRoute({
    getParentRoute: () => parent,
    path: "/",
    component: RevenueCalculator,
  });
  const demo = createRoute({
    getParentRoute: () => parent,
    path: "/produkten/boka",
    component: () => (
      <DemoShell>
        Gästens bokning
        <input id="guests" type="number" defaultValue="2" />
      </DemoShell>
    ),
  });
  const history = createMemoryHistory({ initialEntries: ["/"] });
  const router = createRouter({ routeTree: parent.addChildren([home, demo]), history });
  const track = vi.fn();
  __setAnalyticsSinkForTests({ init: vi.fn(), track });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  const input = (id: string) => el.querySelector<HTMLInputElement>("#calc-" + id)!;
  const click = async (label: string) => {
    const link = [...el.querySelectorAll("a")].find((item) => item.textContent?.includes(label))!;
    await act(async () => {
      link.click();
    });
  };
  try {
    await router.load();
    await act(async () => root.render(<RouterProvider router={router} />));
    expect(el.querySelector('a[href="#pris"]')).toBeTruthy();
    for (const [id, value] of [
      ["bookings", "7"],
      ["value", "1200"],
      ["commission", "9"],
    ]) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          input(id),
          value,
        );
        input(id).dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    expect(track).not.toHaveBeenCalled();
    await click("Prova demon med min kalkyl");
    expect(history.location.href).toBe("/produkten/boka");
    expect(history.location.state.hostScenario).toEqual({
      bookings: 7,
      bookingValue: 1200,
      commissionPercent: 9,
    });
    expect(track.mock.calls).toEqual([
      [
        "CTA Clicked",
        {
          props: {
            surface: "landing",
            cta: "demo",
            location: "revenue_calculator",
          },
        },
      ],
    ]);
    const text = el.querySelector("details")!.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("7 bokningar × 1 200 kr · 9 % provision");
    expect(text).toContain(`${756 - amountForPlan("booking", "month") / 100} kr/mån`);
    expect(text).toContain("108 kr i undviken provision per bokning");
    expect(text).toContain("Exkl. moms");
    await click("Ändra min kalkyl");
    expect(history.location.href).toBe("/#kalkyl");
    expect(["bookings", "value", "commission"].map((id) => input(id).value)).toEqual([
      "7",
      "1200",
      "9",
    ]);
    await click("Prova demon med min kalkyl");
    el.querySelector<HTMLInputElement>("#guests")!.value = "4";
    const length = history.length;
    const reset = [...el.querySelectorAll("button")].find(
      (item) => item.textContent === "Rensa min kalkyl",
    )!;
    await act(async () => {
      reset.click();
    });
    expect(history.length).toBe(length);
    expect(history.location.href).toBe("/produkten/boka");
    expect(history.location.state).not.toHaveProperty("hostScenario");
    expect(el.querySelector<HTMLInputElement>("#guests")!.value).toBe("4");
    expect(el.textContent).toContain("Gästens bokning");
    expect(el.textContent).not.toContain("Din kalkyl som värd");
  } finally {
    await act(async () => root.unmount());
    history.destroy();
    el.remove();
    __setAnalyticsSinkForTests(null);
    vi.unstubAllGlobals();
  }
});
