// @vitest-environment happy-dom
import { act, type ComponentType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "../routes/g/$token";
import { isGuestResponse } from "./public-response";
import { cancellationQuote } from "../../supabase/functions/_shared/cancellation";

const TOKEN = "a".repeat(24);
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: { component: ComponentType }) => ({
    options,
    useParams: () => ({ token: "a".repeat(24) }),
  }),
}));
vi.mock("framer-motion", () => ({
  motion: {
    main: ({ children, className }: { children: ReactNode; className: string }) => (
      <main className={className}>{children}</main>
    ),
  },
}));
vi.mock("./supabase-config", () => ({ SUPABASE_URL: "https://example.invalid" }));
vi.mock("./boka-i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./boka-i18n")>()),
  detectLang: () => "sv",
  persistLang: vi.fn(),
}));

const GuestPage = Route.options.component as ComponentType;
const PROTECTION = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const TERMS = {
  version: 1,
  tiers: [
    { minDays: 6, refundPercent: 100 },
    { minDays: 3, refundPercent: 50 },
  ],
  protection: { addonId: PROTECTION, minDays: 1, refundFee: false },
};
const paidBooking = {
  source: "direct",
  status: "confirmed",
  checkin_date: "2027-06-10",
  payment_method: "stripe",
  payment_status: "paid",
  payment_amount: 2000,
  quote_snapshot: { addons: [] },
};
const view = (patch: Record<string, unknown> = {}) => ({
  bookingStatus: "confirmed",
  accessAvailable: false,
  phase: "before",
  guestName: "Anna Gäst",
  checkinDate: "2027-06-10",
  checkoutDate: "2027-06-12",
  unit: { name: "Lugnets yta", door_code: null, checkin_instructions: null },
  payment: {
    method: "stripe",
    status: "paid",
    amount: 2000,
    ref: "SB-1A2B3C",
    expiresAt: null,
    canResume: false,
  },
  property: {
    name: "Bergs Slussar Glamping",
    slug: "anlaggning-c96440",
    checkin_time: "15:00",
    checkout_time: "11:00",
    directions: null,
    house_rules: null,
    wifi_name: null,
    wifi_password: null,
    contact_phone: "070-123 45 67",
    contact_email: "info@example.se",
    swish_number: null,
  },
  cancellation: cancellationQuote(paidBooking, TERMS, "2027-06-05"),
  ...patch,
});

let container: HTMLDivElement, root: Root;
const fetchMock = vi.fn();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const button = (label: string) =>
  Array.from(container.querySelectorAll("button")).find((item) => item.textContent === label);
const text = () => container.textContent!.replace(/\s+/g, " ");
const posted = () =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit).body)));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("scrollTo", vi.fn());
  fetchMock.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("guest cancellation on the guest page", () => {
  it.each([
    ["pending", "Dina valda tillval", "Ej betald"],
    ["paid", "Dina bokade tillval", "Bokat – inväntar leverans"],
    ["expired", "", ""],
  ])("labels extras correctly for a %s payment", async (status, heading, label) => {
    fetchMock.mockResolvedValueOnce(
      json(
        view({
          payment: { ...view().payment, status, canResume: status === "pending" },
          addons: [
            {
              id: "dog",
              name: "Husdjur",
              quantity: 1,
              dueDate: "2027-06-10",
              status: "pending",
            },
          ],
        }),
      ),
    );
    await act(async () => root.render(<GuestPage />));
    if (status === "expired") {
      expect(text()).not.toContain("Husdjur");
    } else {
      expect(text()).toContain(heading);
      expect(text()).toContain(label);
    }
    if (status !== "paid") {
      expect(text()).not.toContain("Bokat – inväntar leverans");
      expect(text()).not.toContain("Dina bokade tillval");
      expect(text()).not.toContain("Planerat datum");
    }
    if (status === "pending") {
      fetchMock.mockResolvedValueOnce(json({ checkoutUrl: "https://example.test/invalid" }));
      await act(async () => button("Fortsätt betala med kort")!.click());
      expect(posted()[1]).toEqual({ token: TOKEN, action: "resume_payment" });
      expect(text()).toContain("Betalningen kunde inte öppnas");
    }
  });

  it.each([
    ["anlaggning-c96440", "2027-06-08", true],
    ["anlaggning-c96440", "2027-06-01", false],
    ["another-property", "2027-06-08", false],
  ] as const)(
    "flags manual protection for partial refunds at %s on %s",
    async (slug, today, expected) => {
      fetchMock.mockResolvedValueOnce(
        json(
          view({
            property: { ...view().property, slug },
            cancellation: cancellationQuote(paidBooking, { ...TERMS, protection: null }, today),
          }),
        ),
      );
      await act(async () => root.render(<GuestPage />));
      expect(text().includes("Mejla värden innan du avbokar")).toBe(expected);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("accepts the cancellation quote only when it is consistent", () => {
    expect(isGuestResponse(view())).toBe(true);
    expect(isGuestResponse(view({ cancellation: { available: false, reason: "disabled" } }))).toBe(
      true,
    );
    expect(isGuestResponse(view({ cancellation: { available: false, reason: "x" } }))).toBe(false);
    expect(
      isGuestResponse(view({ cancellation: { ...view().cancellation, refundAmount: 5000 } })),
    ).toBe(false);
  });

  it("shows the refund under the terms and cancels for exactly that amount", async () => {
    fetchMock.mockResolvedValueOnce(json(view()));
    await act(async () => root.render(<GuestPage />));
    expect(text()).toContain("Ändra eller avboka");
    expect(text()).not.toContain("Ja, avboka");
    await act(async () => button("Avboka bokningen")!.click());
    expect(text()).toContain("5 dagar kvar till ankomst.");
    expect(text()).toContain("Avbokar du nu får du tillbaka 1 000 kr (50 %).");
    expect(text()).toContain("Pengarna går tillbaka till kortet du betalade med");
    expect(text()).toContain("Har du blivit sjuk");
    expect(text()).toContain("Minst 6 dagar före ankomst: 100 % tillbaka");
    expect(text()).toContain("Minst 3 dagar före ankomst: 50 % tillbaka");
    expect(text()).toContain("Senare: ingen återbetalning");

    fetchMock
      .mockResolvedValueOnce(json({ ok: true, duplicate: false, refundAmount: 1000 }))
      .mockResolvedValueOnce(
        json(
          view({
            bookingStatus: "cancelled",
            guestCancelledAt: "2027-06-05T10:00:00.000Z",
            cancellation: { available: false, reason: "not_confirmed" },
            payment: { ...view().payment, status: "refunded", refundAmount: 1000 },
          }),
        ),
      );
    await act(async () => button("Ja, avboka")!.click());
    expect(posted()[1]).toEqual({ token: TOKEN, action: "cancel", expectedRefund: 1000 });
    expect(text()).toContain("Bokningen är avbokad");
    expect(text()).toContain("Du avbokade 5 juni 2027.");
    expect(text()).toContain("1 000 kr har återbetalats till dig.");
    expect(button("Avboka bokningen")).toBeUndefined();
  });

  it("shows the new amount when the terms changed before confirming", async () => {
    fetchMock.mockResolvedValueOnce(json(view()));
    await act(async () => root.render(<GuestPage />));
    await act(async () => button("Avboka bokningen")!.click());
    fetchMock
      .mockResolvedValueOnce(json({ error: "cancellation_changed" }, 409))
      .mockResolvedValueOnce(
        json(view({ cancellation: cancellationQuote(paidBooking, TERMS, "2027-06-08") })),
      );
    await act(async () => button("Ja, avboka")!.click());
    expect(text()).toContain("Beloppet har ändrats sedan sidan laddades.");
    expect(text()).toContain("Avbokar du nu återbetalas inget enligt avbokningsvillkoren.");
  });

  it("tells a protected guest what comes back and what does not", async () => {
    const protectedBooking = {
      ...paidBooking,
      payment_amount: 2399,
      quote_snapshot: { addons: [{ id: PROTECTION, lineTotal: 399 }] },
    };
    fetchMock.mockResolvedValueOnce(
      json(view({ cancellation: cancellationQuote(protectedBooking, TERMS, "2027-06-08") })),
    );
    await act(async () => root.render(<GuestPage />));
    await act(async () => button("Avboka bokningen")!.click());
    expect(text()).toContain("Avbokar du nu får du tillbaka 2 000 kr.");
    expect(text()).not.toContain("2 000 kr (100 %)");
    expect(text()).toContain("Ditt avbokningsskydd gäller.");
    expect(text()).toContain("Avbokningsskyddet (399 kr) återbetalas aldrig.");
    expect(text()).toContain("boendet och övriga tillval om du avbokar minst 1 dag före ankomst");
    expect(text()).not.toContain("allt tillbaka");
  });

  it("points to the property when guests cannot cancel themselves", async () => {
    fetchMock.mockResolvedValueOnce(
      json(view({ cancellation: { available: false, reason: "disabled" } })),
    );
    await act(async () => root.render(<GuestPage />));
    expect(text()).toContain("Vill du ändra eller avboka? Kontakta boendet.");
    expect(button("Avboka bokningen")).toBeUndefined();
    expect(container.querySelector('a[href="mailto:info@example.se"]')).not.toBeNull();
  });
});
