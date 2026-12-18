// @vitest-environment happy-dom
import { act, type ComponentProps, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuestReception } from "../components/booking/GuestReception";
import { BookingBar } from "../components/booking/BookingBar";
import { BookingProgress } from "../components/booking/BookingProgress";
import { GuestPicker } from "../components/booking/GuestPicker";
import { StayCalendar } from "../components/booking/StayCalendar";
import { StayOptions } from "../components/booking/StayOptions";
import { StepCard } from "../components/booking/StepCard";
import { CheckoutForm, Route } from "../routes/boka/$slug";
import { flowStrings } from "./booking-flow-i18n";
import { getStrings, LOCALES } from "./boka-i18n";
import * as bookingOffer from "./booking-offer";
import type { EngineUnit } from "./booking-offer";
import { GOGLAMPING_PROPERTY_SLUG } from "./glamping-embed";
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

  it("brings the first possible check-out into view for end-of-month arrivals", async () => {
    const planner = createStayPlanner([tent("a", { minStay: 2 })], {
      ...window_,
      today: "2027-05-01",
    });
    const pick = vi.fn();
    const move = vi.fn();
    await act(async () =>
      root.render(
        <StayCalendar
          today="2027-05-01"
          monthOffset={0}
          maxOffset={3}
          onMonthOffset={move}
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
    await act(async () => day("2027-05-29").click());
    expect(move).not.toHaveBeenCalled();
    await act(async () => day("2027-05-30").click());
    expect(move).toHaveBeenCalledWith(1);
    expect(pick.mock.calls).toEqual([["2027-05-29"], ["2027-05-30"]]);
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

  it.each([
    ["sv", "Frågor om vistelsen"],
    ["en", "Questions about your stay"],
    ["de", "Fragen zum Aufenthalt"],
    ["da", "Spørgsmål om opholdet"],
    ["no", "Spørsmål om oppholdet"],
  ] as const)(
    "keeps %s reception private fields and unavailable prices out of view",
    async (lang, title) => {
      const render = (pricesKnown: boolean) =>
        root.render(
          <GuestReception
            lang={lang}
            slug="viken"
            contact={{ contactEmail: null, acceptsInquiries: false }}
            checkinTime="16:00"
            checkoutTime="11:00"
            guests="2"
            checkin="2027-06-02"
            checkout="2027-06-03"
            pricesKnown={pricesKnown}
            offers={[
              { unit: tent("A"), available: false, issue: { kind: "booked" }, alternative: null },
            ]}
            selected={{ id: "A", total: 745, extras: ["Stale extra"] }}
          />,
        );
      await act(async () => render(true));
      expect(container.textContent).toContain(title);
      expect(container.textContent).toContain(getStrings(lang).checkinFrom("16:00"));
      expect(container.textContent).toContain(flowStrings(lang).noStayForParty("2"));
      expect(container.textContent).not.toContain("745");
      expect(container.textContent).not.toContain("Stale extra");
      expect(container.querySelector("a, form")).toBeNull();
      await act(async () => render(false));
      expect(container.textContent).toContain(flowStrings(lang).agesForPrices);
    },
  );

  it("answers in the opt-in reception from bookable offers and the current checkout only", async () => {
    const today = stockholmDay();
    const previousUrl = window.location.href;
    const slug = GOGLAMPING_PROPERTY_SLUG;
    const params = vi.spyOn(Route, "useParams").mockReturnValue({ slug });
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    const fetchOffer = vi.spyOn(bookingOffer, "fetchBookingOffer").mockResolvedValue({
      property: {
        name: "Bergs Slussar",
        slug,
        contactEmail: "host@example.test",
        acceptsInquiries: true,
        bookingEnabled: true,
        maxStay: 14,
        checkinTime: "15:00",
        checkoutTime: "11:00",
        swishNumber: null,
        stripeAvailable: true,
        availableThrough: addIsoDays(today, 60),
      },
      units: [
        tent("C", { basePrice: 500, booked: [{ from: today, to: addIsoDays(today, 4) }] }),
        tent("B", { basePrice: 1600 }),
        tent("A", { basePrice: 900, cleaningFee: 200 }),
      ],
      addons: [
        {
          id: "95f5e7c4-7f6d-5ec7-b5e7-8f39e1ddc9bc",
          name: "Tidig incheckning",
          allowedUnitIds: ["B"],
        },
        { id: "pet", name: "Husdjur", allowedUnitIds: ["A"] },
      ].map((addon) => ({
        ...addon,
        price: 400,
        description: null,
        imageUrl: null,
        availableFrom: null,
        availableTo: null,
        priceType: "per_booking",
        maxQuantity: 1,
      })),
    });
    try {
      const Page = Route.options.component!;
      window.history.replaceState({}, "", "?lang=sv");
      await act(async () => root.render(<Page />));
      expect(container.textContent).not.toContain("Frågor om vistelsen");
      window.history.replaceState({}, "", "?lang=sv&reception=1&price=1");
      await act(async () => root.render(<Page key="preview" />));
      const reception = container.querySelector("main > details")!;
      const text = () => reception.textContent!.replace(/\s/g, " ");
      expect(reception.hasAttribute("open")).toBe(false);
      expect(text()).toContain("Frågor om vistelsen");
      expect(text()).toContain("Utcheckning 11:00");
      expect(text()).toContain("Välj incheckningsdatum");
      expect(reception.querySelector("a[href='mailto:host@example.test']")).not.toBeNull();
      expect(reception.querySelector("form textarea[name=message]")).not.toBeNull();
      await act(async () => day(today).click());
      expect(text()).toContain("Välj utcheckningsdatum");
      await act(async () => day(addIsoDays(today, 1)).click());
      expect(text()).toContain("Tält A · 1 100 kr");
      expect(text()).not.toContain("Tält C");
      await act(async () => button("Visa lediga boenden")!.click());
      await act(async () => button("Välj: Tält B")!.click());
      expect(text()).toContain("Tält B · Att betala 1 600 kr");
      expect(text()).toContain("Tidig incheckning");
      expect(text()).not.toContain("Husdjur");
      await act(async () => button("Lägg till: Tidig incheckning")!.click());
      expect(text()).toContain("Incheckning från 12:00");
      expect(text()).toContain("Tält B · Att betala 2 000 kr");
      await act(async () => button("Ändra: Datum och gäster")!.click());
      await act(async () => button("Rensa datum")!.click());
      expect(text()).not.toContain("2 000 kr");
      expect(text()).toContain("Incheckning från 15:00");
      expect(request).not.toHaveBeenCalled();
    } finally {
      fetchOffer.mockRestore();
      params.mockRestore();
      window.history.replaceState({}, "", previousUrl);
    }
  });

  it("keeps the Berg checkout summary and protection deadline on the selected arrival time", async () => {
    const today = stockholmDay();
    const previousUrl = window.location.href;
    window.history.replaceState({}, "", "?lang=sv");
    const params = vi.spyOn(Route, "useParams").mockReturnValue({ slug: GOGLAMPING_PROPERTY_SLUG });
    const protection = "7ab82d8a-3546-5fe9-81a3-f483bf514b4b";
    const early = "95f5e7c4-7f6d-5ec7-b5e7-8f39e1ddc9bc";
    const fetchOffer = vi.spyOn(bookingOffer, "fetchBookingOffer").mockResolvedValue({
      property: {
        name: "Bergs Slussar",
        slug: GOGLAMPING_PROPERTY_SLUG,
        contactEmail: null,
        bookingEnabled: true,
        maxStay: 14,
        checkinTime: "15:00",
        checkoutTime: "11:00",
        swishNumber: null,
        stripeAvailable: true,
        availableThrough: addIsoDays(today, 60),
        cancellationPolicy: {
          version: 1,
          tiers: [
            { minDays: 6, refundPercent: 100 },
            { minDays: 3, refundPercent: 50 },
          ],
          protection: { addonId: protection, minDays: 0, refundFee: false },
        },
      },
      units: [tent("a")],
      addons: [
        { id: protection, name: "Avbokningsskydd", price: 399 },
        { id: early, name: "Tidig incheckning", price: 400 },
      ].map((addon) => ({
        ...addon,
        description: null,
        imageUrl: null,
        availableFrom: null,
        availableTo: null,
        priceType: "per_booking",
        maxQuantity: 1,
      })),
    });
    try {
      const Page = Route.options.component!;
      await act(async () => root.render(<Page />));
      await act(async () => day(today).click());
      await act(async () => day(addIsoDays(today, 1)).click());
      await act(async () => button("Visa lediga boenden")!.click());
      await act(async () => button("Välj: Tält a")!.click());
      await act(async () => button("Lägg till: Avbokningsskydd")!.click());
      await act(async () => button("Fortsätt")!.click());
      const summary = () => container.querySelector(".sb-stay-summary")?.textContent;
      const terms = () => container.querySelector("#step-details form")?.textContent;
      const assertTime = (time: string) => {
        expect(summary()).toContain(`Incheckning från ${time}`);
        expect(terms()).toContain(`Avboka före kl. ${time} svensk tid på ankomstdagen.`);
        expect(terms()).toContain("Avbokningsskyddet återbetalas aldrig.");
      };
      assertTime("15:00");
      await act(async () => button("Lägg till: Tidig incheckning")!.click());
      assertTime("12:00");
      expect(summary()).not.toContain("Incheckning från 15:00");
      await act(async () => button("Ta bort: Tidig incheckning")!.click());
      assertTime("15:00");
      await act(async () => button("Ta bort: Avbokningsskydd")!.click());
      expect(terms()).not.toContain("svensk tid på ankomstdagen");
      await act(async () => button("Lägg till: Tidig incheckning")!.click());
      expect(summary()).toContain("Incheckning från 12:00");
      expect(terms()).not.toContain("svensk tid på ankomstdagen");
    } finally {
      fetchOffer.mockRestore();
      params.mockRestore();
      window.history.replaceState({}, "", previousUrl);
    }
  });

  it("shows all errors, extras and the configured price bands on the Berg booking page", async () => {
    const today = stockholmDay();
    const previousUrl = window.location.href;
    window.history.replaceState({}, "", "?lang=sv");
    const params = vi.spyOn(Route, "useParams").mockReturnValue({ slug: GOGLAMPING_PROPERTY_SLUG });
    const extraNames = ["Husdjur", "Tidig incheckning", "Sen utcheckning", "Avbokningsskydd"];
    const fetchOffer = vi.spyOn(bookingOffer, "fetchBookingOffer").mockResolvedValue({
      property: {
        name: "Bergs Slussar",
        slug: GOGLAMPING_PROPERTY_SLUG,
        contactEmail: null,
        bookingEnabled: true,
        maxStay: 14,
        checkinTime: "15:00",
        checkoutTime: "11:00",
        swishNumber: null,
        stripeAvailable: true,
        availableThrough: addIsoDays(today, 60),
        discountCodes: true,
        bookingForm: {
          questions: [{ id: "name", label: "Gästens namn", required: true }],
        },
      },
      units: [
        tent("a", {
          amenities: [
            "Wifi",
            "Tvättmaskin",
            "Fläkt",
            "Kylskåp",
            "Kaffemaskin",
            "Rökfritt",
            "Dusch",
          ],
          maxGuests: 4,
          partyPricingEnabled: true,
          adultPrices: [995, 1995, 2895, 3495],
          childPriceBasis: "per_booking",
          childPricePerBooking: 329,
          childFreeThroughAge: 3,
          childMaxAge: 12,
        }),
      ],
      addons: extraNames.map((name, i) => ({
        id: String(i),
        name,
        description: null,
        imageUrl: null,
        availableFrom: null,
        availableTo: null,
        price: [499, 400, 400, 399][i],
        priceType: "per_booking",
        maxQuantity: 1,
      })),
    });
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ error: "temporarily_unavailable" }), { status: 503 }),
      );
    vi.stubGlobal("fetch", fetch);
    try {
      const Page = Route.options.component!;
      await act(async () => root.render(<Page />));
      expect(container.textContent!.replace(/\s/g, " ")).toContain(
        "0–3 år gratis · 4–12 år 329 kr per barn och vistelse",
      );
      await act(async () => day(today).click());
      await act(async () => day(addIsoDays(today, 1)).click());
      await act(async () => button("Visa lediga boenden")!.click());
      const card = container.querySelector(".sb-tent-card")!;
      expect(card.textContent).not.toMatch(/Wifi|Tvättmaskin/);
      expect(card.textContent).toContain("Rökfritt");
      expect(card.textContent).toContain("Gemensam dusch ca 150 m bort");
      expect(card.textContent).toContain("Husdjur som tillval");
      expect(card.textContent).toContain("Kaffe och te");
      await act(async () => button("Välj: Tält a")!.click());
      for (const name of extraNames) await act(async () => button(`Lägg till: ${name}`)!.click());
      await act(async () => button("Fortsätt")!.click());
      const form = container.querySelector("form")!;
      expect(form.querySelectorAll(".sb-extra-card.is-selected")).toHaveLength(4);
      expect(form.textContent).toContain("Mejla värden innan du avbokar");
      expect(form.textContent).toContain("Avbokningsskyddet återbetalas aldrig.");
      expect(form.querySelector('[aria-label^="Öka:"]')).toBeNull();
      expect(form.querySelector('[placeholder="Rabattkod"]')).not.toBeNull();
      const country = form.querySelector<HTMLSelectElement>('select[autocomplete="country"]')!;
      expect(country.value).toBe("SE");
      expect(country.selectedOptions[0].textContent).toBe("Sverige");
      const invalid = () => [...form.querySelectorAll('[aria-invalid="true"]')];
      const submit = () =>
        act(async () => {
          form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        });
      expect(invalid()).toHaveLength(0);
      await submit();
      expect(fetch).not.toHaveBeenCalled();
      expect(invalid().map((node) => node.getAttribute("data-booking-field"))).toEqual([
        "name",
        "email",
        "tel",
        "address-line1",
        "postal-code",
        "address-level2",
        "question-name",
        "terms",
      ]);
      for (const node of invalid())
        expect(
          document.getElementById(node.getAttribute("aria-describedby")!)?.textContent,
        ).toBeTruthy();
      const input = (field: string) =>
        form.querySelector<HTMLInputElement>(`[data-booking-field="${field}"]`)!;
      const enter = (field: string, value: string) =>
        act(async () => {
          const node = input(field);
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
            node,
            value,
          );
          node.dispatchEvent(new Event("input", { bubbles: true }));
        });
      await enter("name", "Test Testsson");
      expect(invalid()).toHaveLength(7);
      await enter("email", "invalid");
      expect(input("email").getAttribute("aria-invalid")).toBe("true");
      await enter("email", "test@example.test");
      await enter("tel", "0701234567");
      await enter("address-line1", "Testgatan 1");
      await enter("postal-code", "12345");
      await enter("address-level2", "Teststad");
      await enter("question-name", "Test Testsson");
      await act(async () => input("terms").click());
      expect(invalid()).toHaveLength(0);
      await act(async () => {
        country.value = "DE";
        country.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await submit();
      expect(fetch).toHaveBeenCalledTimes(1);
      const body = JSON.parse(String(fetch.mock.calls[0][1]?.body));
      expect(body.address.country).toBe("Tyskland");
      expect(body.addons).toHaveLength(4);
      expect(body.expectedTotal).toBe(3693);
    } finally {
      fetchOffer.mockRestore();
      params.mockRestore();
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
