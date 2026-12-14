// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PropertyLinks } from "./PropertyLinks";
import { copyToClipboard } from "@/lib/clipboard";

vi.mock("@/lib/clipboard", () => ({ copyToClipboard: vi.fn() }));

it("changes language, keeps embed links direct and reports copy failure without hiding the code", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () => root.render(<PropertyLinks name="Viken" slug="viken" enabled={false} />));
    expect(el.textContent).toContain("pausad");
    const pick = async (index: number, value: string) => {
      await act(async () => {
        const select = el.querySelectorAll("select")[index];
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
    };
    const field = el.querySelector("textarea")!;
    expect(field.value).toBe("https://stayboost.se/boka/viken?view=stay");
    await pick(1, "de");
    vi.mocked(copyToClipboard).mockResolvedValueOnce(true);
    await act(async () => el.querySelector("button")!.click());
    expect(copyToClipboard).toHaveBeenCalledWith(
      "https://stayboost.se/boka/viken?lang=de&view=stay",
    );
    expect(el.textContent).toContain("Länken är kopierad");
    await pick(0, "embed");
    expect(el.textContent).not.toContain("Länken är kopierad");
    vi.mocked(copyToClipboard).mockResolvedValueOnce(false);
    await act(async () => el.querySelector("button")!.click());
    expect(el.textContent).toContain("manuellt");
    expect(field.value).toContain('src="https://stayboost.se/boka/viken?lang=de"');
    expect(field.value).not.toContain("view=stay");
    await pick(0, "calendar");
    expect(field.value).toBe("https://stayboost.se/boka/viken?lang=de");
  } finally {
    await act(async () => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});

it("shares only a published guest link in the chosen language and handles cancellation", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const share = vi
    .fn()
    .mockRejectedValueOnce(new DOMException("Cancel", "AbortError"))
    .mockRejectedValueOnce(new Error("Sharing blocked"));
  const previous = Object.getOwnPropertyDescriptor(navigator, "share");
  Object.defineProperty(navigator, "share", { configurable: true, value: share });
  const el = document.createElement("div");
  const root = createRoot(el);
  const pick = async (index: number, value: string) => {
    const field = el.querySelectorAll("select")[index];
    field.value = value;
    await act(async () => {
      field.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  const button = () =>
    [...el.querySelectorAll("button")].find((b) => b.textContent?.includes("Dela länk"));
  try {
    await act(async () => root.render(<PropertyLinks name="Viken" slug="viken" enabled={false} />));
    expect(button()).toBeUndefined();
    await act(async () => root.render(<PropertyLinks name="Viken" slug="viken" enabled />));
    await pick(1, "de");
    await act(async () => button()!.click());
    expect(share).toHaveBeenCalledWith({
      title: "Viken",
      url: "https://stayboost.se/boka/viken?lang=de&view=stay",
    });
    expect(el.textContent).not.toContain("Det gick inte att dela");
    await pick(0, "calendar");
    await act(async () => button()!.click());
    expect(share).toHaveBeenLastCalledWith({
      title: "Viken",
      url: "https://stayboost.se/boka/viken?lang=de",
    });
    expect(el.textContent).toContain("Kopiera länken i stället");
    await pick(0, "embed");
    expect(button()).toBeUndefined();
    expect(el.textContent).not.toContain("Kopiera länken i stället");
  } finally {
    await act(async () => root.unmount());
    if (previous) Object.defineProperty(navigator, "share", previous);
    else Reflect.deleteProperty(navigator, "share");
    vi.unstubAllGlobals();
  }
});
