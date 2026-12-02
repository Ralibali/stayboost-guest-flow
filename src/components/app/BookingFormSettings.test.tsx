// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { BookingFormSettings } from "./BookingFormSettings";
import type { Property } from "@/lib/supabase";
import { bookingForm, type BookingForm } from "../../../supabase/functions/_shared/booking-form";

const { update } = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { from: () => ({ update }) } }));

it("previews a hidden field and saves it only for the edited property, then reopens the saved settings", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  const property = { id: "p1", slug: "demo", name: "Teststugorna", booking_form: {} } as Property;
  const saved = vi.fn();
  const query = {
    eq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { id: "p1" }, error: null }),
  };
  update.mockReturnValue(query);
  const selectStreet = () =>
    [...el.querySelectorAll("label")]
      .find((label) => label.textContent?.startsWith("Gatuadress"))!
      .querySelector("select")!;
  const preview = () =>
    [...el.querySelectorAll("details")].find((details) =>
      details.querySelector("summary")?.textContent?.includes("Förhandsvisa"),
    )!;
  try {
    await act(async () => root.render(<BookingFormSettings property={property} onSaved={saved} />));
    expect(selectStreet().value).toBe("required");
    expect(preview().textContent).toContain("Gatuadress");
    await act(async () => {
      selectStreet().value = "hidden";
      selectStreet().dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(preview().textContent).not.toContain("Gatuadress");
    expect(update).not.toHaveBeenCalled();
    await act(async () => {
      el.querySelector("form")!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    const settings = update.mock.calls[0][0].booking_form as BookingForm;
    expect(settings.fields).toEqual({ ...bookingForm({}).fields, street: "hidden" });
    expect(query.eq.mock.calls).toEqual([
      ["id", "p1"],
      ["booking_form", "{}"],
    ]);
    expect(saved).toHaveBeenCalledOnce();
    await act(async () =>
      root.render(
        <BookingFormSettings
          key="reopen"
          property={{ ...property, booking_form: settings }}
          onSaved={saved}
        />,
      ),
    );
    expect(selectStreet().value).toBe("hidden");
  } finally {
    await act(async () => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});
