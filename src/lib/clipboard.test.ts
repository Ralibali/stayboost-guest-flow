// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { copyToClipboard } from "./clipboard";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("reports a successful Clipboard API write", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  expect(await copyToClipboard("SB-123ABC")).toBe(true);
  expect(writeText).toHaveBeenCalledWith("SB-123ABC");
});

it("falls back to a selection copy when a framing policy blocks the Clipboard API", async () => {
  vi.stubGlobal("navigator", {
    clipboard: {
      writeText: vi.fn().mockRejectedValue(new DOMException("blocked", "NotAllowedError")),
    },
  });
  const execCommand = vi.fn().mockReturnValue(true);
  Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true });
  expect(await copyToClipboard("123 456 78 90")).toBe(true);
  expect(execCommand).toHaveBeenCalledWith("copy");
  expect(document.querySelector("textarea")).toBeNull();
});

it("never claims success when nothing could be copied", async () => {
  vi.stubGlobal("navigator", {});
  Object.defineProperty(document, "execCommand", {
    value: () => {
      throw new Error("unsupported");
    },
    configurable: true,
  });
  expect(await copyToClipboard("x")).toBe(false);
});
