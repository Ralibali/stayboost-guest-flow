// @vitest-environment happy-dom
import { act, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Route } from "@/routes/produkten/boka";
import { addDays, demoOffers } from "@/lib/booking-data";
import { fmtKr, getAddonById } from "@/lib/demo-data";

// Exercise real controls and prices without waiting on animation timers.
vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: unknown }) => children,
  motion: { div: ({ children }: { children: unknown }) => children },
}));

it("brings a future stay from the public demo calendar to the simulated payment step", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const Demo = Route.options.component as ComponentType;
  const click = async (element: Element | null | undefined) => {
    expect(element).toBeTruthy();
    expect(element?.hasAttribute("disabled")).toBe(false);
    await act(async () => {
      (element as HTMLButtonElement).click();
    });
  };
  const button = (name: string) =>
    Array.from(container.querySelectorAll("button")).find(
      (el) => el.textContent?.trim() === name || el.getAttribute("aria-label") === name,
    );
  try {
    await act(async () => root.render(<Demo />));
    for (let i = 0; i < 6; i++) await click(button("Nästa månad"));
    const day = (n: number) =>
      Array.from(container.querySelectorAll("button")).find(
        (el) => el.firstElementChild?.textContent === String(n) && el.children.length === 2,
      );
    await click(day(4));
    await click(day(6));
    const now = new Date();
    const date = addDays(new Date(now.getFullYear(), now.getMonth() + 6, 1), 3);
    const free = demoOffers(date, 2, 2);
    const lodging = free.find((o) => o.unit.id === "lugnetsyta")!.total!;
    const price = fmtKr(lodging);
    const text = () => container.textContent!.replace(/\s+/g, " ");
    expect(text()).toContain("Från");
    await click(button("Fortsätt"));
    expect(container.querySelectorAll("article img").length).toBe(3);
    await click(button("Välj: Lugnets yta"));
    expect(text()).toContain("Slutstädning");
    expect(text()).not.toContain("Städavgift");
    expect(text()).toContain(price.replace(/\s+/g, " "));
    await click(button("Fortsätt"));
    expect(text()).not.toMatch(/frukost/i);
    await click(button("Lägg till Sen utcheckning"));
    const finalPrice = fmtKr(lodging + getAddonById("sen-utcheckning")!.price);
    await click(button("Till betalning"));
    expect(text()).toContain("Dina uppgifter");
    expect(text()).toContain("Betala " + finalPrice.replace(/\s+/g, " "));
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
