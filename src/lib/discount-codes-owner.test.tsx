// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiscountCodes } from "../components/app/DiscountCodes";
import { discountDraftIssue } from "./discount-draft";

const mocks = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  inserts: [] as Record<string, unknown>[],
  updates: [] as Record<string, unknown>[],
  loadError: null as { message: string } | null,
}));
vi.mock("./supabase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./supabase")>()),
  supabase: {
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => Promise.resolve({ data: mocks.rows, error: mocks.loadError }),
        insert: (row: Record<string, unknown>) => {
          mocks.inserts.push(row);
          return Promise.resolve({ error: null });
        },
        update: (patch: Record<string, unknown>) => {
          mocks.updates.push(patch);
          const chain = {
            eq: () => chain,
            then: (resolve: (v: unknown) => unknown) => resolve({ error: null }),
          };
          return chain;
        },
      };
      return query;
    },
  },
}));

let container: HTMLDivElement, root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.rows = [];
  mocks.inserts = [];
  mocks.updates = [];
  mocks.loadError = null;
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
    item.textContent?.includes(label),
  );
function type(element: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("the owner's discount codes", () => {
  it("lists codes with their terms and use", async () => {
    mocks.rows = [
      {
        id: "1",
        property_id: "p",
        code: "SOMMAR10",
        kind: "percent",
        value: 10,
        valid_from: null,
        valid_to: "2027-08-31",
        min_nights: 2,
        max_uses: 20,
        uses: 3,
        active: true,
        note: "Nyhetsbrev",
        created_at: "2026-11-29T10:00:00Z",
      },
    ];
    await act(async () => root.render(<DiscountCodes propertyId="p" />));
    expect(text()).toContain("SOMMAR10");
    expect(text()).toContain(
      "10 % på boendet · minst 2 nätter · nu – 31 aug. 2027 · 3 av 20 använda",
    );
    expect(text()).toContain("Nyhetsbrev");
    await act(async () => container.querySelector<HTMLButtonElement>('[role="switch"]')!.click());
    expect(mocks.updates).toEqual([{ active: false }]);
  });

  it("creates a code in capitals", async () => {
    await act(async () => root.render(<DiscountCodes propertyId="p" />));
    expect(text()).toContain("Inga rabattkoder ännu.");
    await act(async () => button("Ny kod")!.click());
    const inputs = container.querySelectorAll<HTMLInputElement>("input");
    await act(async () => type(inputs[0], "vinter 27"));
    await act(async () => type(inputs[1], "15"));
    await act(async () => button("Spara koden")!.click());
    expect(mocks.inserts).toEqual([
      expect.objectContaining({
        property_id: "p",
        code: "VINTER27",
        kind: "percent",
        value: 15,
        max_uses: null,
      }),
    ]);
  });

  it("explains what cannot be saved", () => {
    const draft = {
      code: "SOMMAR10",
      kind: "percent" as const,
      value: "10",
      validFrom: "",
      validTo: "",
      minNights: "",
      maxUses: "",
      note: "",
    };
    expect(discountDraftIssue(draft)).toBeNull();
    expect(discountDraftIssue({ ...draft, code: "x" })).toMatch(/2–32 tecken/);
    expect(discountDraftIssue({ ...draft, value: "120" })).toMatch(/1 och 100 %/);
    expect(discountDraftIssue({ ...draft, kind: "amount", value: "99.5" })).toMatch(
      /helt antal kronor/,
    );
    expect(
      discountDraftIssue({ ...draft, validFrom: "2027-02-01", validTo: "2027-01-01" }),
    ).toMatch(/före startdatumet/);
    expect(discountDraftIssue({ ...draft, maxUses: "0" })).toMatch(/Antal användningar/);
  });

  it("waits quietly for the database update", async () => {
    mocks.loadError = { message: 'relation "discount_codes" does not exist' };
    await act(async () => root.render(<DiscountCodes propertyId="p" />));
    expect(text()).toContain("Rabattkoder blir tillgängliga när databasen har uppdaterats.");
    expect(button("Ny kod")).toBeUndefined();
  });
});
