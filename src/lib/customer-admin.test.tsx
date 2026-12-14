// @vitest-environment happy-dom
import { act, type ComponentType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as DashboardRoute } from "../routes/app/index";
import { Route as TodayRoute } from "../routes/app/idag";
import { propertyDay, shiftPropertyDay } from "./property-dates";

const mocks = vi.hoisted(() => ({
  ownerId: "owner-a",
  property: {
    id: "property-a",
    name: "Min anläggning",
    slug: "min-anlaggning",
    booking_enabled: true,
    booking_form: {} as Record<string, unknown>,
  },
  units: [{ id: "unit-a", active: true }],
  read: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({ options }),
  Link: ({
    children,
    to,
    search,
    ...props
  }: {
    children: ReactNode;
    to: string;
    search?: Record<string, string>;
    className?: string;
  }) => (
    <a href={to + (search ? `?${new URLSearchParams(search)}` : "")} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("./supabase", () => ({
  useSession: () => ({ user: { id: mocks.ownerId } }),
  useProperty: () => ({ property: mocks.property, units: mocks.units }),
  guestPageUrl: (token: string) => `https://example.invalid/g/${token}`,
  supabase: {
    from: (table: string) => {
      let propertyId: string | undefined;
      const chain = {
        select: () => chain,
        eq: (field: string, value: string) => {
          if (field === "property_id" || field === "booking.property_id") propertyId = value;
          return chain;
        },
        is: (field: string, value: null) => {
          expect(table).toBe("ical_sources");
          expect([field, value]).toEqual(["retired_at", null]);
          return chain;
        },
        gte: () => chain,
        lte: () => chain,
        in: () => chain,
        order: () => chain,
        range: () => mocks.read(table, propertyId),
        then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
          Promise.resolve(mocks.read(table, propertyId)).then(resolve, reject),
      };
      return chain;
    },
  },
}));
vi.mock("../components/app/ContactActions", () => ({ ContactActions: () => null }));
vi.mock("../components/app/StayStatusControl", () => ({
  StayStatusControl: ({ onError }: { onError: (message: string) => void }) => (
    <button onClick={() => onError("Status kunde inte sparas. Försök igen.")}>Checka in</button>
  ),
}));
const Dashboard = DashboardRoute.options.component as ComponentType;
const Today = TodayRoute.options.component as ComponentType;
const empty = { data: [], count: 0, error: null };
const booking = (id = "booking-a", guest = "Gäst A") => ({
  id,
  property_id: "property-a",
  unit_id: "unit-a",
  guest_name: guest,
  guest_email: "guest@example.invalid",
  guest_phone: "0700000000",
  guest_token: "token-a",
  checkin_date: propertyDay(),
  checkout_date: shiftPropertyDay(propertyDay(), 2),
  status: "confirmed",
  stay_status: "expected",
  guests: 2,
  payment_status: "paid",
  payment_amount: 2000,
  addons_total: 100,
  unit: { name: "Stugan", max_guests: 2 },
});
function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  mocks.ownerId = "owner-a";
  mocks.property = {
    id: "property-a",
    name: "Min anläggning",
    slug: "min-anlaggning",
    booking_enabled: true,
    booking_form: {} as Record<string, unknown>,
  };
  mocks.read.mockReset();
  mocks.read.mockResolvedValue(empty);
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

describe("customer admin data states", () => {
  it("never presents a failed overview as zero bookings and everything healthy", async () => {
    const request = deferred();
    mocks.read.mockImplementation((table) => (table === "bookings" ? request.promise : empty));
    await act(async () => root.render(<Dashboard />));
    expect(container.textContent).not.toContain("Allt ser bra ut");
    expect(container.textContent).not.toContain("Inga kommande bokningar");
    await act(async () => request.resolve({ data: null, error: { message: "unavailable" } }));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Allt ser bra ut");
    expect(container.textContent).not.toContain("Inga kommande bokningar");
  });

  it("opens the selected booking directly from the overview", async () => {
    mocks.read.mockImplementation((table) =>
      table === "bookings" ? { data: [booking()], count: 1, error: null } : empty,
    );
    await act(async () => root.render(<Dashboard />));
    expect(
      container.querySelector('a[href="/app/bokningar?booking=booking-a"]')?.textContent,
    ).toContain("Gäst A");
  });

  it.each([Dashboard, Today])(
    "does not reveal a previous property's pending result",
    async (Page) => {
      const first = deferred();
      const second = deferred();
      mocks.read.mockImplementation((table, propertyId) =>
        table === "bookings"
          ? propertyId === "property-a"
            ? first.promise
            : second.promise
          : empty,
      );
      await act(async () => root.render(<Page />));
      mocks.ownerId = "owner-b";
      mocks.property = { ...mocks.property, id: "property-b", name: "Ny anläggning" };
      await act(async () => root.render(<Page />));
      await act(async () => first.resolve({ data: [booking()], count: 1, error: null }));
      expect(container.textContent).not.toContain("Gäst A");
      await act(async () =>
        second.resolve({ data: [booking("booking-b", "Gäst B")], count: 1, error: null }),
      );
      expect(container.textContent).toContain("Gäst B");
      expect(container.textContent).not.toContain("Gäst A");
      expect(mocks.read.mock.calls.some(([, id]) => id === "property-b")).toBe(true);
    },
  );

  it("does not flag contact fields that the owner made optional or hidden", async () => {
    mocks.property.booking_form = { fields: { email: "hidden", phone: "optional" } };
    mocks.read.mockResolvedValue({
      data: [{ ...booking(), guest_email: null, guest_phone: null }],
      count: 1,
      error: null,
    });
    await act(async () => root.render(<Today />));
    expect(container.textContent).not.toContain("Saknar e-post");
    expect(container.textContent).not.toContain("Saknar mobil");
    expect(container.textContent).toContain("Gäst A");
  });

  it("keeps today's bookings usable after one check-in action fails", async () => {
    mocks.read.mockResolvedValue({ data: [booking()], count: 1, error: null });
    await act(async () => root.render(<Today />));
    await act(async () =>
      [...container.querySelectorAll("button")]
        .find((button) => button.textContent === "Checka in")!
        .click(),
    );
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Status kunde inte sparas",
    );
    expect(container.textContent).toContain("Gäst A");
    expect(
      [...container.querySelectorAll("button")].some(
        (button) => button.textContent === "Checka in",
      ),
    ).toBe(true);
  });
});
