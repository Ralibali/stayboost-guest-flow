// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StayCard } from "./StayCard";
import { StayOptions } from "./StayOptions";
import { createStayPlanner, stayOffers } from "@/lib/stay-planner";
import {
  demoOffers,
  addDays,
  rangeTotal,
  minAvailablePrice,
  BOOKING_UNITS,
} from "@/lib/booking-data";
import { parseEmbedViewport } from "@/lib/glamping-embed";
import { type EngineUnit } from "@/lib/booking-offer";
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});
const tent: EngineUnit = {
  id: "a",
  name: "Ängen",
  imageUrl: null,
  description: "Med utsikt över kanalen.",
  maxGuests: 4,
  bedDescription: "Dubbelsäng",
  sizeSqm: 20,
  amenities: ["Wifi", "Minikyl"],
  basePrice: 1500,
  weekendPct: 0,
  minStay: 1,
  cleaningFee: 0,
  monthlyMult: [],
  booked: [],
  rateRules: [],
  gallery: [1, 2, 3, 4].map((n) => ({
    id: String(n),
    url: "/demo/" + n + ".webp",
    altText: "Vy " + n,
  })),
};
it("opens the right photo, retains the quoted price and chooses once from details", async () => {
  const select = vi.fn();
  await act(async () =>
    root.render(
      <StayCard
        unit={tent}
        lang="sv"
        price="3 990 kr"
        caption="2 nätter · 2 vuxna"
        selected={false}
        onChoose={select}
      />,
    ),
  );
  const click = async (selector: string) =>
    act(async () => document.querySelector<HTMLButtonElement>(selector)!.click());
  await click(".sb-tent-thumbs button:nth-child(3)");
  expect(container.querySelector("img")?.alt).toBe("Vy 3");
  await click(".sb-tent-main");
  expect(document.querySelector(".sb-tent-dialog > button:last-child")?.textContent).toBe("Stäng");
  const descriptionId = document.querySelector("[role=dialog]")?.getAttribute("aria-describedby");
  expect(document.getElementById(descriptionId ?? "")?.textContent).toBe(tent.description);
  expect(document.querySelector("[role=dialog] img")?.getAttribute("alt")).toBe("Vy 3");
  await click('[aria-label="Nästa bild"]');
  expect(document.querySelector("[role=dialog] img")?.getAttribute("alt")).toBe("Vy 4");
  expect(document.querySelector(".sb-dialog-book")?.textContent).toContain("3 990 kr");
  expect(select).not.toHaveBeenCalled();
  await click(".sb-dialog-book button");
  expect(select).toHaveBeenCalledTimes(1);
});
it("keeps a room without photos bookable and shows only genuinely shared amenities above the cards", async () => {
  const choose = vi.fn();
  const window_ = { today: "2027-06-01", through: "2027-08-31", maxNights: 14 };
  const planner = createStayPlanner(
    [tent, { ...tent, id: "b", name: "Bäcken", gallery: [], amenities: ["Wifi", "Bastu"] }],
    window_,
  );
  await act(async () =>
    root.render(
      <StayOptions
        offers={stayOffers(planner, { adults: 2, childrenAges: [] }, "2027-06-10", "2027-06-12")}
        nights={2}
        guestsText="2 vuxna"
        chosenId={null}
        lang="sv"
        locale="sv-SE"
        onChoose={choose}
        onAlternative={vi.fn()}
      />,
    ),
  );
  const common = container.querySelector(".sb-tent-common")!.textContent;
  expect(common).toContain("Wifi");
  expect(common).not.toContain("Bastu");
  const last = container.querySelectorAll("article")[1];
  expect(last.querySelector("img")).toBeNull();
  expect(last.textContent).toContain("Bastu");
  await act(async () => last.querySelector<HTMLButtonElement>(".sb-tent-select")!.click());
  expect(choose).toHaveBeenCalledWith("b");
});
it("omits an empty details dialog when the host only supplies a name and a price", async () => {
  const choose = vi.fn();
  await act(async () =>
    root.render(
      <StayCard
        unit={{ ...tent, gallery: [], description: null, amenities: [] }}
        lang="sv"
        price="1 500 kr"
        caption="1 natt"
        selected={false}
        onChoose={choose}
      />,
    ),
  );
  expect(container.querySelector("[aria-haspopup=dialog]")).toBeNull();
  await act(async () => container.querySelector<HTMLButtonElement>(".sb-tent-select")!.click());
  expect(choose).toHaveBeenCalledTimes(1);
});
it("shows the same price from calendar to demo cards, respecting capacity and included cleaning", () => {
  const date = addDays(new Date(), 60);
  const offers = demoOffers(date, 1, 3);
  const prices = offers.flatMap((o) => (o.total === null ? [] : [o.total]));
  expect(prices).toHaveLength(2);
  expect(Math.min(...prices)).toBe(minAvailablePrice(date, 3));
  expect(offers.at(-1)).toMatchObject({
    unit: { id: "lugnetsyta", capacity: 2 },
    fits: false,
    total: null,
  });
  expect(BOOKING_UNITS.every((u) => u.photo.endsWith(".webp"))).toBe(true);
  for (const { unit, total } of demoOffers(date, 2, 2))
    expect(total).toBe(rangeTotal(unit, date, 2));
});
it("accepts a measured embed width and safely ignores malformed values", () => {
  const msg = { type: "stayboost:viewport", top: 15, height: 610 };
  expect(parseEmbedViewport({ ...msg, width: 364.7 })?.width).toBe(364);
  for (const width of [undefined, 0, -1, "364px", Infinity, NaN, 99999])
    expect(parseEmbedViewport({ ...msg, width })).toEqual({ top: 15, height: 610 });
});
