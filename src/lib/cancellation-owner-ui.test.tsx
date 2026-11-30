// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CancellationTermsEditor } from "../components/app/CancellationTermsEditor";
import { RefundForm } from "../components/app/RefundForm";
import { cancellationPolicyIssue, propertySettingsPatch } from "./property-guest-info-save";
import type { CancellationPolicy } from "../../supabase/functions/_shared/cancellation";
import type { Booking, Property } from "./supabase";

const PROTECTION = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
vi.mock("./supabase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./supabase")>()),
  supabase: {
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () =>
          Promise.resolve({
            data: [
              { id: PROTECTION, name: "Avbokningsskydd", price: 399, active: true },
              {
                id: "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb",
                name: "Frukost",
                price: 189,
                active: true,
              },
            ],
            error: null,
          }),
      };
      return query;
    },
  },
}));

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

const text = () => container.textContent!.replace(/\s+/g, " ");
const button = (label: string) =>
  Array.from(container.querySelectorAll("button")).find((item) =>
    item.textContent?.replace(/\s+/g, " ").includes(label),
  );
const input = (label: string) =>
  container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
function change(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")!.set!;
  setter.call(element, value);
  element.dispatchEvent(
    new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
  );
}

describe("the owner's cancellation terms", () => {
  function Harness({
    initial,
    seen,
  }: {
    initial: CancellationPolicy | null;
    seen: (p: CancellationPolicy | null) => void;
  }) {
    const [policy, setPolicy] = useState(initial);
    return (
      <CancellationTermsEditor
        propertyId="property"
        policy={policy}
        onChange={(next) => {
          seen(next);
          setPolicy(next);
        }}
      />
    );
  }

  it("starts from the usual terms and previews what guests see", async () => {
    const seen = vi.fn();
    await act(async () => root.render(<Harness initial={null} seen={seen} />));
    expect(container.querySelector('input[aria-label="Dagar före ankomst, nivå 1"]')).toBeNull();
    await act(async () =>
      container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click(),
    );
    expect(seen).toHaveBeenLastCalledWith({
      version: 1,
      tiers: [
        { minDays: 6, refundPercent: 100 },
        { minDays: 3, refundPercent: 50 },
      ],
      protection: null,
    });
    expect(text()).toContain("Minst 6 dagar före ankomst: 100 % tillbaka");
    expect(text()).toContain("Senare: ingen återbetalning");
  });

  it("links the cancellation protection add-on", async () => {
    const seen = vi.fn();
    await act(async () =>
      root.render(
        <Harness
          initial={{ version: 1, tiers: [{ minDays: 6, refundPercent: 100 }], protection: null }}
          seen={seen}
        />,
      ),
    );
    const select = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Tillval som är avbokningsskydd"]',
    )!;
    expect(select.textContent).toContain("Avbokningsskydd · 399 kr");
    await act(async () => change(select, PROTECTION));
    expect(seen).toHaveBeenLastCalledWith(
      expect.objectContaining({ protection: { addonId: PROTECTION, minDays: 1, refundFee: true } }),
    );
    expect(text()).toContain("Återbetala även priset för avbokningsskyddet (399 kr)");
    expect(text()).toContain("Med avbokningsskydd: allt tillbaka till och med 1 dag före ankomst");
    await act(async () => change(input("Procent tillbaka, nivå 1"), "75"));
    expect(seen).toHaveBeenLastCalledWith(
      expect.objectContaining({ tiers: [{ minDays: 6, refundPercent: 75 }] }),
    );
  });

  it("saves valid terms and explains invalid ones", () => {
    const property = { cancellation_policy: null } as unknown as Property;
    expect(cancellationPolicyIssue(property)).toBeNull();
    expect(propertySettingsPatch(property)).toMatchObject({ cancellation_policy: null });
    const terms = {
      version: 1,
      tiers: [
        { minDays: 3, refundPercent: 50 },
        { minDays: 6, refundPercent: 100 },
      ],
      protection: null,
    } as CancellationPolicy;
    expect(
      propertySettingsPatch({ cancellation_policy: terms } as unknown as Property)
        .cancellation_policy?.tiers[0],
    ).toEqual({ minDays: 6, refundPercent: 100 });
    const issue = (tiers: CancellationPolicy["tiers"]) =>
      cancellationPolicyIssue({
        cancellation_policy: { version: 1, tiers, protection: null },
      } as unknown as Property);
    expect(issue([])).toMatch(/minst en nivå/);
    expect(issue([{ minDays: Number.NaN, refundPercent: 50 }])).toMatch(/antal dagar/);
    expect(issue([{ minDays: 3, refundPercent: 120 }])).toMatch(/0 och 100/);
    expect(
      issue([
        { minDays: 3, refundPercent: 50 },
        { minDays: 3, refundPercent: 20 },
      ]),
    ).toMatch(/samma antal dagar/);
    // Before the migration the settings form neither shows nor saves terms.
    expect(propertySettingsPatch({} as Property)).not.toHaveProperty("cancellation_policy");
  });
});

describe("the owner's refund form", () => {
  const booking = {
    guest_name: "Anna",
    payment_amount: 2000,
    payment_refund_amount: null,
  } as unknown as Booking;

  it("refunds everything by default and part when the owner says so", async () => {
    const submit = vi.fn();
    await act(async () =>
      root.render(
        <RefundForm
          booking={booking}
          method="stripe"
          busy={false}
          onSubmit={submit}
          onClose={vi.fn()}
        />,
      ),
    );
    await act(async () => button("Återbetala 2 000 kr")!.click());
    expect(submit).toHaveBeenLastCalledWith(null);
    await act(async () => change(input("Belopp att återbetala"), "1000"));
    await act(async () => button("Återbetala 1 000 kr")!.click());
    expect(submit).toHaveBeenLastCalledWith(1000);
    await act(async () => change(input("Belopp att återbetala"), "2500"));
    expect(button("Återbetala")!.disabled).toBe(true);
  });

  it("offers only a full refund before the database stores partial amounts", async () => {
    const legacy = { guest_name: "Anna", payment_amount: 2000 } as unknown as Booking;
    await act(async () =>
      root.render(
        <RefundForm
          booking={legacy}
          method="swish"
          busy={false}
          onSubmit={vi.fn()}
          onClose={vi.fn()}
        />,
      ),
    );
    expect(container.querySelector('input[aria-label="Belopp att återbetala"]')).toBeNull();
    expect(text()).toContain("Starta återbetalning av 2 000 kr");
  });
});
