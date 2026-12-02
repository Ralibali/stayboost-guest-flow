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

function Extras() {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  return (
    <ExtrasList
      addons={[lateCheckout]}
      quantities={quantities}
      nights={2}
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
  expect(document.activeElement).toBe(button("Minska: Sen utcheckning"));
  expect(container.textContent).toContain("400");

  await press("Minska: Sen utcheckning");
  expect(document.activeElement).toBe(button("Lägg till: Sen utcheckning"));
});
