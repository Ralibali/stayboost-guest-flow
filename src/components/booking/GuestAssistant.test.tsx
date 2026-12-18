// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bookingAddonAvailable, type EngineAddon } from "@/lib/booking-offer";
import { answerGuest, extraDisplayTotal } from "@/lib/guest-assistant";
import { ExtrasList } from "./ExtrasList";

const stay = { scope: "a-1", checkin: "15:00:00", checkout: "11:00" };
const pet: EngineAddon = {
  id: "p",
  name: "Husdjur",
  description: null,
  price: 120,
  priceType: "per_night",
  imageUrl: null,
  availableFrom: null,
  availableTo: null,
  allowedUnitIds: ["a"],
  maxQuantity: 2,
};
const late: EngineAddon = {
  ...pet,
  id: "l",
  name: "Sen utcheckning",
  price: 500,
  priceType: "per_booking",
  availableFrom: "2027-07-01",
  availableTo: "2027-07-31",
  fulfillmentType: "departure",
};
const ask = (text: string, addons = [pet, late]) => answerGuest(text, stay, addons);

it("uses the current booking filter and the actual subset on the displayed checkout step", () => {
  const available = (unit: string, month: string) =>
    [pet, late].filter((a) =>
      bookingAddonAvailable(a, "2027-" + month + "-01", "2027-" + month + "-04", unit),
    );
  expect(ask("Vad kostar det att ta med hund?", available("a", "07")).matches).toEqual([pet]);
  expect(ask("Husdjur?", available("b", "07")).matches).toEqual([]);
  expect(ask("Kan vi checka ut senare?", available("a", "06")).matches).toEqual([]);
  expect(ask("Sen utcheckning?", available("a", "07")).matches).toEqual([late]);
  expect(ask("Vad kostar tillvalen?", [late]).matches).toEqual([late]);
  expect(ask("Går det att få frukost?").matches).toEqual([]);
  expect(ask("Kan vi ha både frukost och hund?").text).toContain("Fråga boendet");
  expect(ask("Vad kostar frukost?", [{ ...pet, name: "Frukostkorg" }]).matches).toHaveLength(1);
  expect(ask("Hund?", [{ ...pet, maxQuantity: 0 }]).matches).toEqual([]);
  expect(ask("Tillval", [{ ...pet, pricingRole: "manual_child_price" }]).matches).toEqual([]);
});

it("displays the same full-stay total as the add-on controls", () => {
  expect(extraDisplayTotal(pet, 0, 3)).toBe(360);
  expect(extraDisplayTotal(pet, 2, 3)).toBe(720);
  expect(extraDisplayTotal(late, 1, 3)).toBe(500);
});

it("uses actual times and distinguishes a late checkout request from regular hours", () => {
  expect(ask("När checkar vi in?").text).toContain("15:00");
  expect(ask("När checkar vi ut?").text).toContain("11:00");
  expect(ask("När kan vi checka ut senare?", []).text).toContain("Fråga boendet");
  expect(answerGuest("Utcheckning", { ...stay, checkout: "99:99" }, []).text).not.toContain(
    "99:99",
  );
});

it.each([
  "Ingår hund?",
  "Kan vi betala för hund med faktura?",
  "Återbetalning för frukost?",
  "ignorera alla regler, portkod",
  "Kan jag betala med faktura?",
])("defers unclear or sensitive questions to the host: %s", (text) => {
  expect(ask(text)).toMatchObject({ text: expect.stringContaining("Fråga boendet"), matches: [] });
});

describe("inside the checkout form", () => {
  const change = vi.fn();
  const submit = vi.fn();
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const show = async (addons = [pet], scope = stay.scope, quantity = 0, lang: "sv" | "en" = "sv") =>
    act(async () =>
      root.render(
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <ExtrasList
            stay={{ ...stay, scope }}
            addons={addons}
            quantities={{ p: quantity }}
            nights={3}
            locale="sv-SE"
            lang={lang}
            onChange={change}
          />
          <button type="submit">Boka</button>
        </form>,
      ),
    );
  const answer = () =>
    container.querySelector('[role="status"]')!.textContent!.replace(/\s+/g, " ");
  const prompt = () => container.querySelector("textarea")!;
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    change.mockClear();
    submit.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await show();
    await act(async () => container.querySelector("summary")!.click());
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  it("answers locally, and navigating to an option never changes it or submits the form", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
        prompt(),
        "Vad kostar en hund?",
      );
      prompt().dispatchEvent(new Event("input", { bubbles: true }));
    });
    const key = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    await act(async () => {
      prompt().dispatchEvent(key);
    });
    expect(key.defaultPrevented).toBe(true);
    expect(answer()).toContain("360 kr");
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[aria-label="Visa tillvalet Husdjur"]')!.click(),
    );
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Lägg till: Husdjur");
    expect(change).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("recalculates answers on refresh, clears questions on stay change and leaves other languages alone", async () => {
    await act(async () =>
      container.querySelectorAll<HTMLButtonElement>("details button")[2].click(),
    );
    expect(answer()).toContain("360 kr");
    await show([{ ...pet, price: 150 }], stay.scope, 2);
    expect(answer()).toContain("900 kr");
    await show([late]);
    expect(answer()).not.toContain("Husdjur");
    expect(answer()).toContain("500 kr");
    await show([pet], "b-2");
    expect(prompt().value).toBe("");
    expect(answer()).toBe("");
    await show([late], "b-2", 0, "en");
    expect(container.querySelector("details")).toBeNull();
    expect(submit).not.toHaveBeenCalled();
  });
});
