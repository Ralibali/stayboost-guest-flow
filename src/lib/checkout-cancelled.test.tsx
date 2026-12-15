// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Route } from "../routes/boka/$slug";
import { clearCheckoutReturn, saveCheckoutReturn } from "./checkout-return";
import { GLAMPING_ORIGIN, GOGLAMPING_PROPERTY_SLUG } from "./glamping-embed";
import * as bookingOffer from "./booking-offer";

const booking = {
  slug: GOGLAMPING_PROPERTY_SLUG,
  token: "0123456789abcdef01234567",
  total: 1995,
  unitName: "Naturkärnan",
  checkin: "2027-07-14",
  checkout: "2027-07-15",
  extras: 0,
};

afterEach(() => {
  clearCheckoutReturn(window.sessionStorage);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("returning from Stripe via the glamping site's cancellation link", () => {
  it.each([
    ["pending", true, "Ej betald"],
    ["pending", false, "Vi kan inte visa betalningsstatusen"],
    ["expired", false, "Reservationen har löpt ut"],
    ["paid", false, null],
  ] as const)(
    "checks status %s, resumable %s, before offering the same Checkout",
    async (status, canResume, heading) => {
      const postMessage = vi.fn();
      const previousUrl = window.location.href;
      window.history.replaceState({}, "", "?lang=sv&embed=goglamping&payment=cancelled");
      Object.defineProperty(window, "parent", { value: { postMessage }, configurable: true });
      vi.spyOn(document, "referrer", "get").mockReturnValue(GLAMPING_ORIGIN + "/boka");
      vi.spyOn(Route, "useParams").mockReturnValue({ slug: booking.slug });
      vi.spyOn(bookingOffer, "fetchBookingOffer").mockRejectedValue(new Error("No offer"));
      vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
      saveCheckoutReturn(window.sessionStorage, booking);
      const checkoutUrl = "https://checkout.stripe.com/c/pay/resume";
      const request = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({ bookingStatus: "confirmed", payment: { status, canResume } }),
        )
        .mockResolvedValueOnce(Response.json({ checkoutUrl }));
      vi.stubGlobal("fetch", request);
      const container = document.createElement("div");
      document.body.append(container);
      const root = createRoot(container);
      try {
        const Page = Route.options.component!;
        await act(async () => root.render(<Page />));
        if (heading) expect(container.querySelector("h1")?.textContent).toBe(heading);
        const resume = Array.from(container.querySelectorAll("button")).find(
          (button) => button.textContent === "Fortsätt betala med kort",
        );
        expect(Boolean(resume)).toBe(canResume);
        expect(postMessage.mock.calls.some(([msg]) => msg.name === "booking_paid")).toBe(
          status === "paid",
        );
        expect(request).toHaveBeenCalledTimes(1);
        if (resume) {
          await act(async () => resume.click());
          expect(request).toHaveBeenCalledTimes(2);
          expect(request.mock.calls[1][0]).toMatch(/\/guest-page$/);
          expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({
            token: booking.token,
            action: "resume_payment",
          });
          expect(postMessage).toHaveBeenCalledWith(
            { type: "stayboost:checkout", url: checkoutUrl },
            GLAMPING_ORIGIN,
          );
        }
        expect(JSON.stringify(postMessage.mock.calls)).not.toContain(booking.token);
      } finally {
        await act(async () => root.unmount());
        container.remove();
        Object.defineProperty(window, "parent", { value: window, configurable: true });
        window.history.replaceState({}, "", previousUrl);
      }
    },
  );
});
