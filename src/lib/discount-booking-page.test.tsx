// @vitest-environment happy-dom
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutForm, DiscountField } from "../routes/boka/$slug";
import { getStrings, LOCALES } from "./boka-i18n";
import { quoteStay } from "../../supabase/functions/_shared/pricing";
import type { EngineUnit } from "./booking-offer";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children, ...props }: ComponentProps<"a"> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

const unit: EngineUnit = {
  id: "tent",
  name: "Tält Ekbacken",
  description: null,
  imageUrl: null,
  maxGuests: 2,
  bedDescription: null,
  sizeSqm: null,
  amenities: [],
  basePrice: 1000,
  weekendPct: 0,
  minStay: 1,
  cleaningFee: 0,
  monthlyMult: [],
  booked: [],
  rateRules: [],
};
const quote = quoteStay(
  { base_price: 1000, weekend_pct: 0, cleaning_fee: 0, monthly_mult: [] },
  "2027-06-01",
  "2027-06-03",
);
const noop = () => {};

let container: HTMLDivElement, root: Root;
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

// The booking page's own Swedish texts and price formatting.
const strings = {
  discountCode: "Rabattkod",
  discountApply: "Använd",
  discountRemove: "Ta bort",
  discountChecking: "Kontrollerar…",
  discountRow: (code: string) => `Rabattkod ${code}`,
} as unknown as ComponentProps<typeof DiscountField>["x"];
const fmtKr = (value: number) => `${Math.round(value).toLocaleString("sv-SE")} kr`;
const text = () => container.textContent!.replace(/\s+/g, " ");

describe("discount codes on the booking page", () => {
  it("shows the discount as its own line and in the total", () => {
    const html = renderToStaticMarkup(
      <CheckoutForm
        unit={unit}
        quote={quote}
        grandTotal={quote.total - 200}
        discount={{ code: "SOMMAR10", amount: 200 }}
        discountField={<p>FÄLT</p>}
        addons={[]}
        name=""
        email=""
        phone=""
        guests={2}
        payMethods={["stripe"]}
        payMethod="stripe"
        termsAccepted={false}
        termsUrl="https://example.test/terms"
        formError={null}
        sending={false}
        canSubmit={false}
        checkin="2027-06-01"
        checkout="2027-06-03"
        t={getStrings("sv")}
        locale={LOCALES.sv}
        lang="sv"
        onName={noop}
        onEmail={noop}
        onPhone={noop}
        onGuests={noop}
        onPay={noop}
        onTerms={noop}
        onSubmit={noop}
      />,
    ).replace(/\s+|&nbsp;/g, " ");
    expect(html).toContain("Rabattkod SOMMAR10");
    expect(html).toContain("−200 kr");
    expect(html).toContain("1 800 kr");
    expect(html).toContain("FÄLT");
  });

  it("applies with Enter or the button and can be removed", async () => {
    const apply = vi.fn();
    const remove = vi.fn();
    const change = vi.fn();
    const render = (applied: boolean) =>
      root.render(
        <DiscountField
          value="sommar10"
          applied={
            applied ? { code: "SOMMAR10", kind: "percent", value: 10, minNights: null } : null
          }
          off={200}
          applies
          error={applied ? null : "Koden gäller inte. Kontrollera stavningen."}
          checking={false}
          x={strings}
          fmtKr={fmtKr}
          onChange={change}
          onApply={apply}
          onRemove={remove}
        />,
      );
    await act(async () => render(false));
    const input = container.querySelector<HTMLInputElement>("input")!;
    // An input's natural width once made the form wider than a phone screen,
    // clipping prices and buttons; the field must be free to shrink.
    expect(input.className).toContain("w-0");
    expect(input.className).toContain("min-w-0");
    await act(async () =>
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
    );
    expect(apply).toHaveBeenCalledOnce();
    await act(async () =>
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "Använd")!
        .click(),
    );
    expect(apply).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      "Koden gäller inte. Kontrollera stavningen.",
    );
    await act(async () => render(true));
    expect(text()).toContain("Rabattkod SOMMAR10 · −200 kr");
    await act(async () =>
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "Ta bort")!
        .click(),
    );
    expect(remove).toHaveBeenCalledOnce();
  });
});
