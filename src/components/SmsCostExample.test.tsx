// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { SmsCostExample } from "@/components/SmsCostExample";

it("visar abonnemang och sms även före hydrering", () => {
  const html = renderToStaticMarkup(<SmsCostExample smsPrice={2} />);
  expect(html).toContain("Levererade sms per månad");
  expect(html).toContain("Bokningssystem");
  expect(html).toContain("Allt i ett");
  expect(html).toContain("499 kr");
});

it("räknar månad och år separat och döljer summorna vid ogiltiga värden", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  const root = createRoot(el);
  try {
    act(() => root.render(<SmsCostExample smsPrice={2} />));
    const input = el.querySelector("input")!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    function amounts(value: string) {
      act(() => {
        setValue.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      return Array.from(el.querySelectorAll("dd"), (dd) => dd.textContent?.replace(/\s/g, ""));
    }
    expect(amounts("0")).toEqual(["199kr", "499kr", "1990kr", "4990kr"]);
    expect(amounts("125")).toEqual(["449kr", "499kr", "4990kr", "4990kr"]);
    expect(amounts("150")).toEqual(["499kr", "499kr", "5590kr", "4990kr"]);
    expect(amounts("151")).toEqual(["501kr", "499kr", "5614kr", "4990kr"]);
    for (const invalid of ["", "-1", "2.5", "2,5", "1e2", "9999999999999999999"]) {
      expect(amounts(invalid)).toEqual([]);
      expect(input.getAttribute("aria-invalid")).toBe("true");
    }
    expect(amounts("0")).toHaveLength(4);
    expect(input.getAttribute("aria-invalid")).not.toBe("true");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
