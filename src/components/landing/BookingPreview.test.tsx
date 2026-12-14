// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { BookingPreview } from "./BookingPreview";
import { BOOKING_UNITS } from "@/lib/booking-data";
import { ADDONS } from "@/lib/demo-data";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search }: { children: ReactNode; to: string; search: Record<string, string> }) =>
    <a href={to + "?" + new URLSearchParams(search)}>{children}</a>,
}));

it("uses the chosen tent, nights and extras in the example and opens the demo", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () => root.render(<BookingPreview />));
    const total = () => el.querySelector(".sales-preview-total strong")?.textContent;
    const unit = BOOKING_UNITS.find((u) => u.id === "lugnetsyta")!;
    const extra = ADDONS.find((a) => a.id === "sen-utcheckning")!;
    const pick = [...el.querySelectorAll("button")].find((b) => b.textContent === unit.name)!;
    await act(async () => pick.click());
    expect(el.querySelector(".sales-preview-photo img")?.getAttribute("src")).toBe(unit.photo);
    expect(total()).toBe((2 * unit.basePrice).toLocaleString("sv-SE") + " kr");
    await act(async () => {
      const nights = el.querySelector("select")!;
      nights.value = "3";
      nights.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const check = [...el.querySelectorAll("label")].find((l) =>
      l.textContent?.includes(extra.name),
    )!;
    await act(async () => check.querySelector("input")!.click());
    expect(total()).toBe((3 * unit.basePrice + extra.price).toLocaleString("sv-SE") + " kr");
    const url = new URL(el.querySelector("a")!.getAttribute("href")!, "https://stayboost.se");
    expect(url.pathname).toBe("/produkten/boka");
    expect(Object.fromEntries(url.searchParams)).toEqual({ tent: unit.id, nights: "3", extras: extra.id });
    await act(async () => check.querySelector("input")!.click());
    expect(el.querySelector("a")!.getAttribute("href")).not.toContain("extras=");
    expect(el.textContent).not.toMatch(/frukost/i);
  } finally {
    await act(async () => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});

it("keeps the demo link but never presents unresponsive controls in static HTML", () => {
  const box = document.createElement("div");
  box.innerHTML = renderToString(<BookingPreview />);
  expect(box.querySelectorAll(".sales-unit-picker button[disabled]")).toHaveLength(3);
  expect(box.querySelector("select")?.disabled).toBe(true);
  expect(box.querySelector("fieldset")?.disabled).toBe(true);
  expect(box.querySelector("a")?.getAttribute("href")).toMatch(/^\/produkten\/boka\?/);
});
