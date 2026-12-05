// @vitest-environment happy-dom
import { act, useState, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CheckoutForm } from "@/routes/boka/$slug";
import { getStrings, LOCALES } from "@/lib/boka-i18n";
import { bookingExtraStrings } from "@/lib/booking-extra-i18n";
import type { EngineUnit } from "@/lib/booking-offer";
import { quoteStay } from "../../../supabase/functions/_shared/pricing";
import type { ChosenAddon } from "./StaySummary";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children, ...props }: ComponentProps<"a"> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
  motion: {
    p: ({ children, id, role, className, style }: ComponentProps<"p">) => (
      <p id={id} role={role} className={className} style={style}>
        {children}
      </p>
    ),
  },
}));

const unit: EngineUnit = {
  id: "stay",
  name: "Exempelboende",
  description: null,
  imageUrl: null,
  maxGuests: 2,
  bedDescription: null,
  sizeSqm: null,
  amenities: [],
  basePrice: 1000,
  weekendPct: 0,
  minStay: 1,
  cleaningFee: 200,
  monthlyMult: [],
  booked: [],
  rateRules: [],
};
const quote = quoteStay(
  { base_price: 1000, weekend_pct: 0, cleaning_fee: 200, monthly_mult: [] },
  "2027-06-01",
  "2027-06-03",
);
const extra: ChosenAddon = {
  id: "pet",
  name: "Husdjur",
  description: null,
  imageUrl: null,
  price: 100,
  priceType: "per_night",
  availableFrom: null,
  availableTo: null,
  maxQuantity: 2,
  qty: 2,
  lineTotal: 400,
};
const submit = vi.fn();
const noop = () => {};

function Review({
  sending = false,
  formError = null,
}: {
  sending?: boolean;
  formError?: string | null;
}) {
  const [addons, setAddons] = useState([extra]);
  const [name, setName] = useState("Anna Andersson");
  return (
    <CheckoutForm
      unit={unit}
      quote={quote}
      grandTotal={quote.total - 200 + addons.reduce((sum, item) => sum + item.lineTotal, 0)}
      discount={{ code: "SOMMAR", amount: 200 }}
      addons={addons}
      onRemoveAddon={(id) => setAddons((current) => current.filter((item) => item.id !== id))}
      name={name}
      email="anna@example.test"
      phone="0701234567"
      guests={2}
      payMethod="stripe"
      termsAccepted={false}
      formError={formError}
      sending={sending}
      canSubmit
      checkin="2027-06-01"
      checkout="2027-06-03"
      t={getStrings("sv")}
      locale={LOCALES.sv}
      lang="sv"
      onName={setName}
      onEmail={noop}
      onPhone={noop}
      onTerms={noop}
      onSubmit={submit}
    />
  );
}

let container: HTMLDivElement, root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  submit.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("reviews every charge before payment and removes an extra without losing contact details", async () => {
  await act(async () => root.render(<Review />));
  const details = container.querySelector("details")!;
  expect(details.open).toBe(true);
  const text = () => details.textContent!.replace(/\s+/g, " ");
  expect(text()).toContain("Städning");
  expect(text()).toContain("Husdjur ×2 ×2");
  expect(text()).toContain("Rabattkod SOMMAR");
  expect(text()).toContain("2 400 kr");
  const remove = container.querySelector<HTMLButtonElement>('[aria-label="Ta bort: Husdjur"]')!;
  await act(async () => {
    remove.focus();
    remove.click();
  });
  expect(text()).not.toContain("Husdjur");
  expect(text()).toContain("2 000 kr");
  expect(text()).toContain("Rabattkod SOMMAR");
  expect(container.querySelector<HTMLInputElement>('[autocomplete="name"]')!.value).toBe(
    "Anna Andersson",
  );
  expect(container.querySelector<HTMLInputElement>('[autocomplete="email"]')!.value).toBe(
    "anna@example.test",
  );
  expect(document.activeElement?.textContent!.replace(/\s+/g, " ")).toContain("2 000 kr");
  expect(submit).not.toHaveBeenCalled();
});

it("keeps controls still while payment starts and ignores a repeated form submission", async () => {
  await act(async () => root.render(<Review sending />));
  const form = container.querySelector("form")!;
  expect(form.getAttribute("aria-busy")).toBe("true");
  expect(container.querySelector<HTMLFieldSetElement>("fieldset")!.disabled).toBe(true);
  expect(container.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
  await act(async () =>
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  expect(submit).not.toHaveBeenCalled();
});

it("connects a missing terms error to the checkbox for screen readers", async () => {
  const error = bookingExtraStrings("sv").errTerms;
  await act(async () => root.render(<Review formError={error} />));
  const input = container.querySelector<HTMLInputElement>('[data-booking-field="terms"]')!;
  expect(input.getAttribute("aria-invalid")).toBe("true");
  const describedBy = input.getAttribute("aria-describedby")!;
  expect(document.getElementById(describedBy)?.textContent).toBe(error);
});
