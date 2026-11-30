// @vitest-environment happy-dom
import { act, type ComponentType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "../routes/g/$token";
import { isGuestResponse } from "./public-response";
import { buildReceipt } from "../../supabase/functions/_shared/receipt";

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
const receipt = buildReceipt({
  booking: {
    guest_name: "Anna Gäst",
    checkin_date: "2027-06-10",
    checkout_date: "2027-06-12",
    payment_method: "swish",
    payment_status: "paid",
    payment_amount: 4826,
    payment_ref: "SB-1A2B3C",
    payment_paid_at: "2026-11-29T08:05:00.000Z",
    quote_snapshot: {
      nights: 2,
      subtotal: 3990,
      cleaningFee: 0,
      addons: [{ name: "Frukost", quantity: 2, lineTotal: 836, vatRate: 12 }],
      grandTotal: 4826,
    },
  },
  unitName: "Lugnets yta",
  property: {
    legal_name: "Aurora Media AB",
    org_number: "559272-0220",
    vat_number: "SE559272022001",
    legal_address: "Ljungsbro",
    accommodation_vat_rate: 12,
  },
});
const base = {
  bookingStatus: "confirmed",
  accessAvailable: false,
  phase: "before",
  guestName: "Anna Gäst",
  checkinDate: "2027-06-10",
  checkoutDate: "2027-06-12",
  unit: { name: "Lugnets yta", door_code: null, checkin_instructions: null },
  payment: {
    method: "swish",
    status: "paid",
    amount: 4826,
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
    contact_phone: null,
    swish_number: "1234567890",
  },
};

let container: HTMLDivElement, root: Root;
const fetchMock = vi.fn();
async function mount(payload: Record<string, unknown>) {
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify(payload), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  await act(async () => root.render(<GuestPage />));
}
const button = (label: string) =>
  Array.from(container.querySelectorAll("button")).find((item) => item.textContent === label);

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", fetchMock);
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

describe("guest receipt", () => {
  it("accepts only a complete receipt in the guest response", () => {
    expect(receipt).not.toBeNull();
    expect(isGuestResponse({ ...base, receipt })).toBe(true);
    expect(isGuestResponse({ ...base, receipt: null })).toBe(true);
    expect(isGuestResponse({ ...base, receipt: { ...receipt, lines: [] } })).toBe(false);
    expect(isGuestResponse({ ...base, receipt: { ...receipt, seller: { legalName: "X" } } })).toBe(
      false,
    );
    expect(
      isGuestResponse({
        ...base,
        receipt: { ...receipt, lines: [{ kind: "addon", amount: 1, vatRate: 7 }] },
      }),
    ).toBe(false);
  });

  it("shows the receipt with seller details, VAT and a print button", async () => {
    await mount({ ...base, receipt });
    expect(container.querySelector(".receipt-print")).toBeNull();
    await act(async () => button("Visa kvitto")!.click());
    const card = container.querySelector(".receipt-print")!;
    const text = card.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("Aurora Media AB");
    expect(text).toContain("Org.nr 559272-0220");
    expect(text).toContain("Momsreg.nr SE559272022001");
    expect(text).toContain("SB-1A2B3C");
    expect(text).toContain("Logi, 2 nätter");
    expect(text).toContain("Frukost × 2");
    expect(text).toMatch(/Moms 12 %: 517,07 kr/);
    expect(text).toMatch(/Totalt betalt4 826 kr|Totalt betalt 4 826 kr/);
    expect(text).toContain("Betalt med Swish");
    const print = vi.fn();
    vi.stubGlobal("print", print);
    await act(async () => button("Skriv ut eller spara som PDF")!.click());
    expect(print).toHaveBeenCalledOnce();
  });

  it("points a paying guest without a receipt to the property", async () => {
    await mount({ ...base, receipt: null });
    expect(button("Visa kvitto")).toBeUndefined();
    expect(container.textContent).toContain("Kontakta boendet om du behöver ett kvitto.");
  });
});
