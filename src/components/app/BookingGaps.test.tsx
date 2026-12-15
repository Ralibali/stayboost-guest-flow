// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { BookingGaps } from "./BookingGaps";
import { fetchBookingOffer, type EngineData } from "@/lib/booking-offer";
import { copyToClipboard } from "@/lib/clipboard";
import { addIsoDays } from "@/lib/booking-search";
import { stockholmDay } from "../../../supabase/functions/_shared/guest-stay";

vi.mock("@/lib/booking-offer", () => ({ fetchBookingOffer: vi.fn() }));
vi.mock("@/lib/clipboard", () => ({ copyToClipboard: vi.fn() }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const today = stockholmDay();
const data: EngineData = {
  property: {
    name: "Viken",
    slug: "viken",
    contactEmail: null,
    bookingEnabled: true,
    maxStay: 30,
    availableThrough: addIsoDays(today, 365),
    checkinTime: "15:00",
    checkoutTime: "11:00",
    swishNumber: null,
    stripeAvailable: true,
  },
  units: [
    {
      id: "tent",
      name: "Tält",
      description: null,
      imageUrl: null,
      maxGuests: 4,
      minStay: 1,
      basePrice: 1000,
      weekendPct: 0,
      cleaningFee: 200,
      monthlyMult: [],
      amenities: [],
      bedDescription: null,
      sizeSqm: null,
      rateRules: [],
      booked: [
        { from: today, to: addIsoDays(today, 2) },
        { from: addIsoDays(today, 4), to: addIsoDays(today, 6) },
      ],
    },
  ],
  addons: [],
};

it("copies real selections, hides expired results on refresh, and recovers after failure", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.mocked(fetchBookingOffer).mockResolvedValue(data);
  vi.mocked(copyToClipboard).mockResolvedValue(true);
  const el = document.createElement("div");
  const root = createRoot(el);
  const button = (text: string) =>
    [...el.querySelectorAll("button")].find((b) => b.textContent === text)!;
  try {
    await act(async () => root.render(<BookingGaps slug="viken" />));
    expect(el.querySelectorAll(".gap-card")).toHaveLength(1);
    await act(async () => el.querySelector<HTMLButtonElement>(".gap-card")!.click());
    expect(el.querySelector<HTMLTextAreaElement>("textarea")!.value).toContain("adults=2");
    await act(async () => button("Kopiera text").click());
    expect(vi.mocked(copyToClipboard).mock.calls.at(-1)![0].replace(/\s/g, " ")).toContain(
      "2 200 kr",
    );
    expect(copyToClipboard).toHaveBeenLastCalledWith(
      expect.stringContaining("Aktuellt pris och tillgänglighet"),
    );
    vi.mocked(fetchBookingOffer).mockRejectedValueOnce(new Error("Offline"));
    await act(async () => button("Uppdatera tillgänglighet").click());
    expect(el.querySelector('[role="alert"]')?.textContent).toContain("kunde inte kontrolleras");
    expect(el.querySelector("textarea")).toBeNull();
    expect(el.querySelector(".gap-card")).toBeNull();
    vi.mocked(fetchBookingOffer).mockResolvedValueOnce({
      ...data,
      property: { ...data.property, bookingEnabled: false },
    });
    await act(async () => button("Uppdatera tillgänglighet").click());
    expect(el.textContent).toContain("Bokningen är pausad");
    expect(el.querySelector(".gap-card")).toBeNull();
  } finally {
    await act(async () => root.unmount());
  }
});

it("discards a late response from another property", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let finish: (value: EngineData) => void = () => undefined;
  vi.mocked(fetchBookingOffer)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ ...data, property: { ...data.property, slug: "empty" }, units: [] });
  const el = document.createElement("div");
  const root = createRoot(el);
  try {
    await act(async () => root.render(<BookingGaps slug="viken" />));
    await act(async () => root.render(<BookingGaps slug="empty" />));
    await act(async () => finish(data));
    expect(el.querySelector(".gap-card")).toBeNull();
    expect(el.textContent).toContain("Inga bokningsbara luckor");
  } finally {
    await act(async () => root.unmount());
  }
});
