// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BookkeepingExport } from "../components/app/BookkeepingExport";
import { propertyMidnight, propertyMonth } from "./property-dates";
import type { Property } from "./supabase";

const mocks = vi.hoisted(() => ({
  filters: [] as Array<Record<string, unknown>>,
  rows: {} as Record<string, unknown[]>,
  blobs: [] as Blob[],
  downloads: [] as string[],
}));

vi.mock("./supabase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./supabase")>()),
  supabase: {
    from: (table: string) => {
      const filter: Record<string, unknown> = { table };
      mocks.filters.push(filter);
      const query = {
        select: (columns: string) => ((filter.columns = columns), query),
        eq: (column: string, value: unknown) => ((filter[`eq:${column}`] = value), query),
        gte: (column: string, value: unknown) => ((filter[`gte:${column}`] = value), query),
        lt: (column: string, value: unknown) => ((filter[`lt:${column}`] = value), query),
        order: () => query,
        range: () => query,
        returns: () => query,
        then: (resolve: (value: unknown) => unknown) => {
          const column = filter["gte:payment_paid_at"] ? "paid" : "refunded";
          const data = mocks.rows[column] ?? [];
          return Promise.resolve({ data, error: null, count: data.length }).then(resolve);
        },
      };
      return query;
    },
  },
}));

const snapshot = {
  nights: 2,
  subtotal: 2000,
  cleaningFee: 0,
  addons: [],
  addonsTotal: 0,
  grandTotal: 2000,
};

beforeEach(() => {
  mocks.filters = [];
  mocks.rows = {};
  mocks.blobs = [];
  mocks.downloads = [];
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    mocks.blobs.push(blob as Blob);
    return "blob:export";
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    mocks.downloads.push(this.download);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("exports last month's payments and refunds for the property, each booking once", async () => {
  const month = propertyMonth(-1);
  const paidAt = `${month.monthStart}T10:00:00.000Z`;
  const booking = {
    id: "b1",
    guest_name: "Anna Andersson",
    checkin_date: month.monthStart,
    checkout_date: month.monthEnd,
    payment_method: "stripe",
    payment_status: "refunded",
    payment_amount: 2000,
    payment_ref: "pi_1",
    payment_paid_at: paidAt,
    payment_refunded_at: `${month.monthEnd}T09:00:00.000Z`,
    quote_snapshot: snapshot,
    unit: { name: "Tält 1" },
  };
  // Paid and refunded in the same month: both queries return the booking.
  mocks.rows = { paid: [booking], refunded: [booking] };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(
        <BookkeepingExport property={{ id: "p1", accommodation_vat_rate: 12 } as Property} />,
      );
    });
    const select = container.querySelector("select")!;
    expect(select.selectedOptions[0].textContent).toBe(month.label);
    const button = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Ladda ner CSV"),
    )!;
    await act(async () => {
      button.click();
    });
    const from = propertyMidnight(month.monthStart);
    const to = propertyMidnight(month.nextMonth);
    expect(mocks.filters).toEqual([
      expect.objectContaining({
        table: "bookings",
        "eq:property_id": "p1",
        "gte:payment_paid_at": from,
        "lt:payment_paid_at": to,
      }),
      expect.objectContaining({
        table: "bookings",
        "eq:property_id": "p1",
        "gte:payment_refunded_at": from,
        "lt:payment_refunded_at": to,
      }),
    ]);
    expect(mocks.downloads).toEqual([`bokforing-${month.monthStart.slice(0, 7)}.csv`]);
    const csv = await mocks.blobs[0].text();
    const lines = csv
      .replace(/^\uFEFF/, "")
      .trim()
      .split(/\r?\n/);
    // Header, one payment, one refund and the total.
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain("Betalning");
    expect(lines[1]).toContain("2000,00");
    expect(lines[1]).toContain("214,29");
    expect(lines[2]).toContain("Återbetalning");
    expect(lines[2]).toContain("-2000,00");
    expect(lines[3]).toMatch(/^Summa;/);
    expect(container.textContent).toContain(`2 rader för ${month.label}.`);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("says so when the month has no payments", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<BookkeepingExport property={{ id: "p1" } as Property} />);
    });
    const button = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Ladda ner CSV"),
    )!;
    await act(async () => {
      button.click();
    });
    expect(container.textContent).toContain(
      `Inga betalningar eller återbetalningar i ${propertyMonth(-1).label}.`,
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
