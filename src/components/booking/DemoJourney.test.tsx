// @vitest-environment happy-dom
import { act, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Route } from "@/routes/produkten/boka";
import { addDays, demoOffers, minAvailablePrice } from "@/lib/booking-data";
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
  const search = vi.spyOn(Route, "useSearch").mockReturnValue({});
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
    const approval = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(approval?.checked).toBe(false);
    expect(
      Array.from(container.querySelectorAll("button")).find((el) =>
        el.textContent?.includes("Betala "),
      )?.disabled,
    ).toBe(true);
    await click(approval);
    expect(approval?.checked).toBe(true);
    await click(button("Tillbaka till tillval"));
    await click(button("Tillbaka till boende"));
    await click(button("Tillbaka till datum"));
    await click(button("Fortsätt"));
    await click(button("Fortsätt"));
    await click(button("Till betalning"));
    expect(text()).toContain("Betala " + finalPrice.replace(/\s+/g, " "));
  } finally {
    await act(async () => root.unmount());
    search.mockRestore();
    container.remove();
    vi.unstubAllGlobals();
  }
});

it("carries the public example into the demo, reprices the chosen stay and lets the guest reset it", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const search = vi.spyOn(Route, "useSearch").mockReturnValue({
    tent: "lugnetsyta",
    nights: 2,
    extras: "sen-utcheckning",
  });
  const Demo = Route.options.component as ComponentType;
  const click = async (label: string) => {
    const button = [...container.querySelectorAll("button")].find(
      (item) =>
        item.textContent?.trim().startsWith(label) || item.getAttribute("aria-label") === label,
    );
    expect(button?.disabled).toBe(false);
    await act(async () => button!.click());
  };
  const text = () => container.textContent!.replace(/\s+/g, " ");
  try {
    await act(async () => root.render(<Demo />));
    expect(text()).toContain("Lugnets yta · 2 nätter · Sen utcheckning");
    for (let i = 0; i < 6; i++) await click("Nästa månad");
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() + 6, 4);
    await click(
      start.toLocaleDateString("sv-SE", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }) +
        ", från " +
        minAvailablePrice(start, 2)!.toLocaleString("sv-SE") +
        " kr",
    );
    await click("Välj avresa");
    const offer = demoOffers(start, 2, 2).find((o) => o.unit.id === "lugnetsyta")!;
    expect(offer.total).not.toBeNull();
    expect(text()).toContain(
      fmtKr(offer.total! + getAddonById("sen-utcheckning")!.price).replace(/\s+/g, " "),
    );
    await click("Öka");
    expect(text()).toContain("Lugnets yta har plats för högst 2 gäster");
    expect(text()).toContain("Från");
    await click("Minska");
    expect(text()).not.toContain("har plats för högst 2 gäster");
    await click("Rensa val");
    expect(text()).not.toContain("Sen utcheckning");
    expect(text()).not.toContain("Ditt exempel");
    expect(text()).toContain("Från");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    search.mockRestore();
    vi.unstubAllGlobals();
  }
});
