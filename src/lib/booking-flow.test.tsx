// @vitest-environment happy-dom
import { act, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingBar } from "../components/booking/BookingBar";
import { BookingProgress } from "../components/booking/BookingProgress";
import { GuestPicker } from "../components/booking/GuestPicker";
import { StayCalendar } from "../components/booking/StayCalendar";
import { StayOptions } from "../components/booking/StayOptions";
import { StepCard } from "../components/booking/StepCard";
import { CheckoutForm, Route } from "../routes/boka/$slug";
import { getStrings, LOCALES } from "./boka-i18n";
import * as bookingOffer from "./booking-offer";
import type { EngineUnit } from "./booking-offer";
import { addIsoDays } from "./booking-search";
import { stockholmDay } from "../../supabase/functions/_shared/guest-stay";
import { policyTermLines } from "./cancellation-text";
import { formatKr, formatRange } from "./booking-theme";
import { createStayPlanner, planCalendar, stayOffers } from "./stay-planner";
import { hasOwnConsentLink } from "./statisticsConsent";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children, ...props }: ComponentProps<"a"> & { to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

// Test payment/error behavior without happy-dom's incomplete Web Animations lifecycle.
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

const tent = (id: string, patch: Partial<EngineUnit> = {}): EngineUnit => ({
  id,
  name: `Tält ${id}`,
  description: "Ett tält vid slussarna.",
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
  ...patch,
});
const window_ = { today: "2027-06-01", through: "2027-08-31", maxNights: 14 };
const two = { adults: 2, childrenAges: [] };
const button = (name: string) =>
  Array.from(container.querySelectorAll("button")).find(
    (candidate) => candidate.getAttribute("aria-label") === name || candidate.textContent === name,
  );
const day = (iso: string) => container.querySelector<HTMLButtonElement>(`[data-iso="${iso}"]`)!;

describe("the booking page's steps", () => {
  it("uses progress navigation to revisit completed choices without skipping validation", async () => {
    const change = vi.fn();
    const steps = [
      { id: "dates", title: "Datum och gäster" },
      { id: "stay", title: "Välj boende" },
      { id: "details", title: "Dina uppgifter" },
    ] as const;
    const render = (busy: boolean) =>
      root.render(
        <BookingProgress
          steps={[...steps]}
          current="stay"
          label="Din bokning"
          busy={busy}
          onChange={change}
        />,
      );
    await act(async () => render(false));
    const controls = Array.from(container.querySelectorAll("button"));
    expect(controls).toHaveLength(3);
    expect(controls[1].getAttribute("aria-current")).toBe("step");
    expect(controls[1].getAttribute("aria-controls")).toBe("step-stay");
    expect(controls[2].disabled).toBe(true);
    await act(async () => controls[2].click());
    expect(change).not.toHaveBeenCalled();
    await act(async () => controls[0].click());
    expect(change).toHaveBeenLastCalledWith("dates");
    await act(async () => render(true));
    expect(
      Array.from(container.querySelectorAll("button")).every((control) => control.disabled),
    ).toBe(true);
  });

  it.each([false, true])(
    "carries the requested accommodation into the date search (booked=%s)",
    async (booked) => {
      const today = stockholmDay();
      const checkout = addIsoDays(today, 1);
      const previousUrl = window.location.href;
      window.history.replaceState({}, "", "?lang=sv&unit=b");
      const params = vi.spyOn(Route, "useParams").mockReturnValue({ slug: "anlaggning" });
      const fetchOffer = vi.spyOn(bookingOffer, "fetchBookingOffer").mockResolvedValue({
        property: {
          name: "Anläggning",
          slug: "anlaggning",
          contactEmail: null,
          bookingEnabled: true,
          maxStay: 14,
          checkinTime: "15:00",
          checkoutTime: "11:00",
          swishNumber: null,
          stripeAvailable: true,
          availableThrough: addIsoDays(today, 60),
        },
        units: [
          tent("a"),
          tent("b", { basePrice: 2000, booked: booked ? [{ from: today, to: checkout }] : [] }),
        ],
        addons: [],
      });
      try {
        const Page = Route.options.component!;
        await act(async () => root.render(<Page />));
        expect(container.querySelector("#step-dates")?.textContent).toContain("Tält b");
        await act(async () => day(today).click());
        await act(async () => day(checkout).click());
        const step = container.querySelector("#step-dates")!;
        const primary = Array.from(step.querySelectorAll("button")).find(
          (el) => el.textContent === (booked ? "Visa andra boenden" : "Fortsätt med Tält b"),
        )!;
        expect(primary.disabled).toBe(false);
        if (booked) expect(step.textContent).toContain("Tält b är inte tillgängligt");
        else expect(step.textContent!.replace(/\s/g, " ")).toContain("2 000 kr");
        await act(async () => primary.click());
        if (booked) {
          expect(button("Välj: Tält b")).toBeUndefined();
          await act(async () => button("Välj: Tält a")!.click());
        }
        expect(container.querySelector("#step-stay")?.textContent).toContain(
          booked ? "Tält a" : "Tält b",
        );
        expect(container.querySelector("#step-details form")).not.toBeNull();
      } finally {
        fetchOffer.mockRestore();
        params.mockRestore();
        window.history.replaceState({}, "", previousUrl);
      }
    },
  );

  it.each([false, true])(
    "revalidates shared dates and price against the live offer (booked: %s)",
    async (booked) => {
      const today = stockholmDay();
      const checkin = addIsoDays(today, 4);
      const checkout = addIsoDays(today, 6);
      const previousUrl = window.location.href;
      window.history.replaceState(
        {},
        "",
        `?stay=1&lang=sv&unit=b&checkin=${checkin}&checkout=${checkout}&adults=1&price=1`,
      );
      const params = vi.spyOn(Route, "useParams").mockReturnValue({ slug: "viken" });
      const fetchOffer = vi.spyOn(bookingOffer, "fetchBookingOffer").mockResolvedValue({
        property: {
          name: "Viken",
          slug: "viken",
          contactEmail: null,
          bookingEnabled: true,
          maxStay: 14,
          checkinTime: "15:00",
          checkoutTime: "11:00",
          swishNumber: null,
          stripeAvailable: true,
          availableThrough: addIsoDays(today, 60),
        },
        units: [
          tent("a"),
          tent("b", { basePrice: 2300, booked: booked ? [{ from: checkin, to: checkout }] : [] }),
        ],
        addons: [],
      });
      try {
        const Page = Route.options.component!;
        await act(async () => root.render(<Page />));
        const step = container.querySelector("#step-dates")!;
        if (booked) {
          expect(step.textContent).toContain("Tält b är inte tillgängligt");
          expect(button("Visa andra boenden")?.disabled).toBe(false);
        } else {
          expect(step.textContent!.replace(/\s/g, " ")).toContain("4 600 kr");
          expect(button("Fortsätt med Tält b")?.disabled).toBe(false);
        }
        await act(async () => button("Rensa datum")!.click());
        expect(step.textContent).not.toContain("4 600");
        await act(async () => root.render(<Page />));
        expect(step.textContent).not.toContain("4 600");
      } finally {
        fetchOffer.mockRestore();
        params.mockRestore();
        window.history.replaceState({}, "", previousUrl);
      }
    },
  );

  it("shows host content on the shared page and uses the selected unit’s live quote", async () => {
    const today = stockholmDay();
    const previousUrl = window.location.href;
    window.history.replaceState({}, "", "?view=stay&lang=sv");
    const params = vi.spyOn(Route, "useParams").mockReturnValue({ slug: "viken" });
    const fetchOffer = vi.spyOn(bookingOffer, "fetchBookingOffer").mockResolvedValue({
      property: {
        name: "Viken",
        slug: "viken",
        contactEmail: null,
        bookingEnabled: true,
        maxStay: 14,
        checkinTime: "15:00",
        checkoutTime: "11:00",
        swishNumber: null,
        stripeAvailable: true,
        availableThrough: addIsoDays(today, 60),
      },
      units: [tent("a"), tent("b", { basePrice: 2100, imageUrl: "https://example.test/b.jpg" })],
      addons: [],
    });
    try {
      const Page = Route.options.component!;
      await act(async () => root.render(<Page />));
      const intro = container.querySelector(".sb-showcase")!;
      expect(intro.querySelector("h3")?.textContent).toBe("Tält b");
      expect(intro.querySelector("img")?.getAttribute("src")).toContain("b.jpg");
      await act(async () => button("Se datum och pris · Tält b")!.click());
      await act(async () => day(today).click());
      await act(async () => day(addIsoDays(today, 1)).click());
      const step = container.querySelector("#step-dates")!;
      expect(step.textContent!.replace(/\s/g, " ")).toContain("2 100 kr");
      await act(async () => {
        const select = intro.querySelector("select")!;
        select.value = "a";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(intro.querySelector("h3")?.textContent).toBe("Tält a");
      expect(intro.querySelector("img")).toBeNull();
      expect(step.textContent!.replace(/\s/g, " ")).toContain("1 000 kr");
      await act(async () => button("Alla boenden")!.click());
      expect(button("Visa lediga boenden")?.disabled).toBe(false);
      await act(async () => button("Visa lediga boenden")!.click());
      expect(container.querySelector(".sb-showcase")).toBeNull();
      expect(button("Välj: Tält b")).toBeTruthy();
    } finally {
      fetchOffer.mockRestore();
      params.mockRestore();
      window.history.replaceState({}, "", previousUrl);
    }
  });

  it("picks dates in the calendar and leaves taken nights alone", async () => {
    const planner = createStayPlanner(
      [tent("a", { booked: [{ from: "2027-06-10", to: "2027-06-12" }] })],
      window_,
    );
    const pick = vi.fn();
    await act(async () =>
      root.render(
        <StayCalendar
          today="2027-06-01"
          monthOffset={0}
          maxOffset={2}
          onMonthOffset={vi.fn()}
          day={planCalendar(planner, two, null).day}
          checkin={null}
          checkout={null}
          shortest={null}
          onPick={pick}
          lang="sv"
          locale={LOCALES.sv}
        />,
      ),
    );
    expect(day("2027-06-10").getAttribute("aria-disabled")).toBe("true");
    expect(day("2027-06-10").getAttribute("aria-label")).toContain("Fullbokat");
    expect(day("2027-06-10").querySelector("span")!.style.textDecoration).toBe("line-through");
    await act(async () => day("2027-06-10").click());
    expect(pick).not.toHaveBeenCalled();
    expect(
      day("2027-06-09")
        .getAttribute("aria-label")!
        .replace(/\u00a0/g, " "),
    ).toContain("från 1 000 kr");
    await act(async () => day("2027-06-09").click());
    expect(pick).toHaveBeenCalledWith("2027-06-09");
    // Arrow keys move between dates.
    day("2027-06-09").focus();
    await act(async () =>
      day("2027-06-09").dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      ),
    );
    expect(document.activeElement).toBe(day("2027-06-16"));
  });

  it("shows contact help instead of confirming an unverified glamping payment return", async () => {
    const previousUrl = window.location.href;
    const slug = "anlaggning-c96440";
    const postMessage = vi.fn();
    window.history.replaceState({}, "", "?lang=sv&embed=goglamping&payment=paid");
    Object.defineProperty(window, "parent", { value: { postMessage }, configurable: true });
    const referrer = vi
      .spyOn(document, "referrer", "get")
      .mockReturnValue("https://goglampingsweden.se/");
    const params = vi.spyOn(Route, "useParams").mockReturnValue({ slug });
    const fetchOffer = vi.spyOn(bookingOffer, "fetchBookingOffer").mockResolvedValue({
      property: {
        name: "Glamping",
        slug,
        contactEmail: "camp@example.test",
        bookingEnabled: true,
        maxStay: 14,
        checkinTime: "15:00",
        checkoutTime: "11:00",
        swishNumber: null,
        stripeAvailable: true,
        availableThrough: addIsoDays(stockholmDay(), 60),
      },
      units: [tent("a")],
      addons: [],
    });
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    try {
      const Page = Route.options.component!;
      await act(async () => root.render(<Page />));
      expect(container.querySelector("h1")?.textContent).toBe(
        "Vi kan inte visa betalningsstatusen",
      );
      expect(container.textContent).not.toContain(getStrings("sv").thankYou);
      expect(container.querySelector('a[href="mailto:camp@example.test"]')).not.toBeNull();
      expect(request).not.toHaveBeenCalled();
      expect(
        postMessage.mock.calls.flat().some((message) => message?.name === "booking_paid"),
      ).toBe(false);
    } finally {
      referrer.mockRestore();
      fetchOffer.mockRestore();
      params.mockRestore();
      Object.defineProperty(window, "parent", { value: window, configurable: true });
      window.history.replaceState({}, "", previousUrl);
    }
  });

  it("sends one booking request when the guest submits twice before React updates", async () => {
    const today = stockholmDay();
    const checkout = addIsoDays(today, 1);
    const previousUrl = window.location.href;
    window.history.replaceState({}, "", "?lang=sv");
    const params = vi.spyOn(Route, "useParams").mockReturnValue({ slug: "anlaggning" });
    const fetchOffer = vi.spyOn(bookingOffer, "fetchBookingOffer").mockResolvedValue({
      property: {
        name: "Exempelanläggning",
        slug: "anlaggning",
        contactEmail: null,
        bookingEnabled: true,
        maxStay: 14,
        checkinTime: "15:00",
        checkoutTime: "11:00",
        swishNumber: null,
        stripeAvailable: true,
        availableThrough: addIsoDays(today, 60),
        bookingForm: {
          fields: {
            name: "hidden",
            email: "hidden",
            phone: "hidden",
            street: "hidden",
            postal: "hidden",
            city: "hidden",
            country: "hidden",
          },
        },
      },
      units: [tent("a")],
      addons: [],
    });
    let finish!: (response: Response) => void;
    const request = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const fetch = vi.fn(() => request);
    vi.stubGlobal("fetch", fetch);
    try {
      const Page = Route.options.component!;
      await act(async () => root.render(<Page />));
      await act(async () => day(today).click());
      await act(async () => day(checkout).click());
      await act(async () => button("Visa lediga boenden")!.click());
      await act(async () => button("Välj: Tält a")!.click());
      await act(async () =>
        container.querySelector<HTMLInputElement>('[data-booking-field="terms"]')!.click(),
      );
      const form = container.querySelector("form")!;
      await act(async () => {
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(form.getAttribute("aria-busy")).toBe("true");
      await act(async () =>
        finish(new Response(JSON.stringify({ error: "temporarily_unavailable" }), { status: 503 })),
      );
      expect(form.hasAttribute("aria-busy")).toBe(false);
      expect(button("Till betalning")!.disabled).toBe(false);
    } finally {
      fetchOffer.mockRestore();
      params.mockRestore();
      window.history.replaceState({}, "", previousUrl);
    }
  });

  it("marks the chosen stay without striking through the check-out date", async () => {
    const planner = createStayPlanner(
      [tent("a", { booked: [{ from: "2027-06-12", to: "2027-06-14" }] })],
      window_,
    );
    await act(async () =>
      root.render(
        <StayCalendar
          today="2027-06-01"
          monthOffset={0}
          maxOffset={2}
          onMonthOffset={vi.fn()}
          day={planCalendar(planner, two, null).day}
          checkin="2027-06-09"
          checkout="2027-06-12"
          shortest={null}
          onPick={vi.fn()}
          lang="sv"
          locale={LOCALES.sv}
        />,
      ),
    );
    expect(day("2027-06-09").getAttribute("aria-pressed")).toBe("true");
    expect(day("2027-06-12").getAttribute("aria-pressed")).toBe("true");
    expect(day("2027-06-12").querySelector("span")!.style.textDecoration).toBe("");
  });

  it("counts guests, or adults and children with their ages for party prices", async () => {
    const change = vi.fn();
    await act(async () =>
      root.render(
        <GuestPicker
          party={{ adults: 2, childrenAges: [] }}
          withChildren={false}
          maxGuests={2}
          maxChildAge={12}
          lang="sv"
          onChange={change}
        />,
      ),
    );
    expect(button("Öka: Gäster")!.disabled).toBe(true);
    await act(async () => button("Minska: Gäster")!.click());
    expect(change).toHaveBeenCalledWith({ adults: 1, childrenAges: [] });

    await act(async () =>
      root.render(
        <GuestPicker
          party={{ adults: 2, childrenAges: [] }}
          withChildren
          maxGuests={4}
          maxChildAge={12}
          lang="sv"
          onChange={change}
        />,
      ),
    );
    await act(async () => button("Öka: Barn")!.click());
    expect(change).toHaveBeenLastCalledWith({ adults: 2, childrenAges: [-1] });
    await act(async () =>
      root.render(
        <GuestPicker
          party={{ adults: 2, childrenAges: [-1] }}
          withChildren
          maxGuests={4}
          maxChildAge={12}
          lang="sv"
          onChange={change}
        />,
      ),
    );
    const age = container.querySelector("select")!;
    expect(container.textContent).toContain("Barn 1, ålder");
    await act(async () => {
      age.value = "7";
      age.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(change).toHaveBeenLastCalledWith({ adults: 2, childrenAges: [7] });
  });

  it("offers free accommodation with its total and the nearest dates for the rest", async () => {
    const planner = createStayPlanner(
      [
        tent("a", { cleaningFee: 300 }),
        tent("b", { booked: [{ from: "2027-06-10", to: "2027-06-12" }] }),
      ],
      window_,
    );
    const choose = vi.fn();
    const alternative = vi.fn();
    await act(async () =>
      root.render(
        <StayOptions
          offers={stayOffers(planner, two, "2027-06-10", "2027-06-12")}
          nights={2}
          guestsText="2 gäster"
          chosenId={null}
          lang="sv"
          locale={LOCALES.sv}
          onChoose={choose}
          onAlternative={alternative}
        />,
      ),
    );
    const text = container.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("2 nätter · 2 gäster");
    expect(text).toContain("2 300 kr");
    expect(text).toContain("inkl. städning");
    expect(text).toContain("Fullbokat de här datumen");
    expect(text).toContain("Ledigt 12–14 juni · 2 000 kr");
    await act(async () => button("Välj: Tält a")!.click());
    expect(choose).toHaveBeenCalledWith("a");
    await act(async () => button("Välj de datumen: Tält b")!.click());
    expect(alternative).toHaveBeenCalledWith(
      expect.objectContaining({ unitId: "b", checkin: "2027-06-12", checkout: "2027-06-14" }),
    );
  });

  it("folds a finished step to what was chosen with a way back", async () => {
    const edit = vi.fn();
    await act(async () =>
      root.render(
        <StepCard
          id="step-dates"
          number={1}
          title="Datum och gäster"
          progress="Steg 1 av 4"
          state="done"
          summary="12–15 juni · 3 nätter"
          editLabel="Ändra"
          editAria="Ändra: Datum och gäster"
          onEdit={edit}
        />,
      ),
    );
    expect(container.textContent).toContain("12–15\u00a0juni · 3\u00a0nätter");
    expect(container.querySelector(".sr-only")!.textContent).toContain("Steg 1 av 4");
    await act(async () => button("Ändra: Datum och gäster")!.click());
    expect(edit).toHaveBeenCalledOnce();
  });

  it("keeps the total and next step at hand and out of reach when hidden", async () => {
    const act_ = vi.fn();
    const bar = {
      label: "12–15 juni · 3 nätter",
      total: "från 4 485 kr",
      action: "Visa lediga boenden",
    };
    await act(async () => root.render(<BookingBar bar={bar} visible onAction={act_} />));
    expect(container.firstElementChild!.hasAttribute("inert")).toBe(false);
    await act(async () => button("Visa lediga boenden")!.click());
    expect(act_).toHaveBeenCalledOnce();
    await act(async () => root.render(<BookingBar bar={bar} visible={false} onAction={act_} />));
    expect(container.firstElementChild!.hasAttribute("inert")).toBe(true);
    expect(container.firstElementChild!.getAttribute("aria-hidden")).toBe("true");
  });

  it("goes to payment with one button and shows the cancellation terms first", async () => {
    const unit = tent("a");
    const [offer] = stayOffers(createStayPlanner([unit], window_), two, "2027-06-10", "2027-06-12");
    if (!offer.available) throw new Error("expected a free tent");
    const submit = vi.fn();
    const props = {
      unit,
      quote: offer.quote,
      grandTotal: offer.quote.total,
      addons: [],
      name: "Anna",
      email: "anna@example.se",
      phone: "",
      guests: 2,
      termsAccepted: true,
      termsUrl: "https://example.test/terms",
      cancellationTerms: policyTermLines(
        { version: 1, tiers: [{ minDays: 14, refundPercent: 100 }], protection: null },
        "sv",
        false,
      ),
      formError: null,
      sending: false,
      canSubmit: true,
      checkin: "2027-06-10",
      checkout: "2027-06-12",
      t: getStrings("sv"),
      locale: LOCALES.sv,
      lang: "sv" as const,
      onName: vi.fn(),
      onEmail: vi.fn(),
      onPhone: vi.fn(),
      onTerms: vi.fn(),
      onSubmit: submit,
    };
    await act(async () => root.render(<CheckoutForm {...props} payMethod="stripe" />));
    const text = container.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("Avbokningsvillkor");
    expect(text).toContain("Minst 14 dagar före ankomst: 100 % tillbaka");
    expect(text).toContain("Senare: ingen återbetalning");
    expect(text).toContain("Mobilnummer");
    expect(container.querySelector<HTMLInputElement>('input[autocomplete="tel"]')?.required).toBe(
      true,
    );
    expect(text).not.toContain("Kortbetalning");
    expect(text).not.toContain("Swish");
    const pay = button("Till betalning")!;
    expect(pay.type).toBe("submit");
    await act(async () => pay.click());
    expect(submit).toHaveBeenCalledOnce();

    // Without Stripe the guest books and pays by Swish afterwards.
    await act(async () => root.render(<CheckoutForm {...props} payMethod="swish" />));
    expect(container.textContent).toContain(`Boka · ${formatKr(2000, LOCALES.sv)}`);
    expect(container.textContent).toContain("Mobilnummer");
    expect(container.textContent).not.toContain("valfritt");
  });

  it("writes stays and prices the way guests read them", () => {
    expect(formatRange("2027-06-12", "2027-06-15", LOCALES.sv)).toBe("12–15 juni");
    expect(formatRange("2027-06-30", "2027-07-02", LOCALES.sv)).toBe("30 juni – 2 juli");
    expect(formatKr(4485, LOCALES.sv)).toBe("4 485 kr");
    expect(hasOwnConsentLink("/boka/anlaggning-c96440")).toBe(true);
    expect(hasOwnConsentLink("/")).toBe(true);
    expect(hasOwnConsentLink("/cookies")).toBe(false);
  });
});
