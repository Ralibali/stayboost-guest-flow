// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EngineAddon } from "@/lib/booking-offer";
import { ExtrasList } from "./ExtrasList";

const lateCheckout: EngineAddon = {
  id: "late",
  name: "Sen utcheckning",
  description: "Checka ut kl. 12.00 i stället för ordinarie kl. 11.00.",
  price: 400,
  priceType: "per_booking",
  imageUrl: null,
  availableFrom: null,
  availableTo: null,
  maxQuantity: 1,
  fulfillmentType: "departure",
  allowedUnitIds: null,
  pricingRole: "extra",
  vatRate: 12,
} as EngineAddon;

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

function Extras({ addon = lateCheckout, nights = 2 }: { addon?: EngineAddon; nights?: number }) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  return (
    <ExtrasList
      addons={[addon]}
      quantities={quantities}
      nights={nights}
      lang="sv"
      locale="sv-SE"
      onChange={(id, quantity) => setQuantities((current) => ({ ...current, [id]: quantity }))}
    />
  );
}

const button = (name: string) =>
  [...container.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === name);

const press = (name: string) =>
  act(async () => {
    const target = button(name);
    target?.focus();
    target?.click();
  });

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Extras />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("keeps focus on the extra when it is added and removed", async () => {
  await press("Lägg till: Sen utcheckning");
  expect(document.activeElement).toBe(button("Ta bort: Sen utcheckning"));
  expect(button("Öka: Sen utcheckning")).toBeUndefined();
  expect(container.textContent).toContain("400");

  await press("Ta bort: Sen utcheckning");
  expect(document.activeElement).toBe(button("Lägg till: Sen utcheckning"));
});

it("shows the whole-stay price before a nightly extra is selected and updates it with quantity", async () => {
  await act(async () =>
    root.render(
      <Extras
        addon={{
          ...lateCheckout,
          name: "Husdjur",
          price: 125,
          priceType: "per_night",
          maxQuantity: 2,
        }}
        nights={3}
      />,
    ),
  );
  const text = () => container.textContent!.replace(/\s+/g, " ");
  expect(text()).toContain("375 kr");
  expect(text()).toContain("Totalt · 3 nätter");
  expect(text()).toContain("125 kr per natt");
  expect(button("Minska: Husdjur")).toBeUndefined();
  await press("Lägg till: Husdjur");
  expect(text()).toContain("375 kr");
  await press("Öka: Husdjur");
  expect(text()).toContain("750 kr");
  expect(button("Öka: Husdjur")!.disabled).toBe(true);
  await press("Minska: Husdjur");
  await press("Minska: Husdjur");
  expect(text()).toContain("375 kr");
  expect(button("Lägg till: Husdjur")).toBeDefined();
});

it("does not offer a quantity above an unavailable extra's limit", async () => {
  const change = vi.fn();
  await act(async () =>
    root.render(
      <ExtrasList
        addons={[{ ...lateCheckout, maxQuantity: 0 }]}
        quantities={{}}
        nights={2}
        lang="sv"
        locale="sv-SE"
        onChange={change}
      />,
    ),
  );
  await press("Lägg till: Sen utcheckning");
  expect(button("Lägg till: Sen utcheckning")!.disabled).toBe(true);
  expect(change).not.toHaveBeenCalled();
});
