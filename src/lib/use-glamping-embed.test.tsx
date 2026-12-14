// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  isFramedBookingPage,
  useEmbedBar,
  useEmbedViewport,
  useGlampingEmbedFrame,
  type EmbedBar,
} from "./use-glamping-embed";

const PARENT = "https://goglampingsweden.se";
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let parentWindow: { postMessage: ReturnType<typeof vi.fn> };
let scrollParent: ((top: number) => boolean) | null = null;
const frames: FrameRequestCallback[] = [];

function Probe({ target }: { target: string | null }) {
  scrollParent = useGlampingEmbedFrame(target);
  return <p>bokning</p>;
}

const flushFrames = () => {
  for (const callback of frames.splice(0)) callback(0);
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  parentWindow = { postMessage: vi.fn() };
  Object.defineProperty(window, "parent", { value: parentWindow, configurable: true });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  frames.splice(0);
  Object.defineProperty(window, "parent", { value: window, configurable: true });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("reports the content height only to the approved parent and only when it changes", async () => {
  let height = 1530.4;
  vi.spyOn(document.body, "scrollHeight", "get").mockImplementation(() => height);
  await act(async () => root.render(<Probe target={PARENT} />));
  flushFrames();
  expect(parentWindow.postMessage).toHaveBeenCalledWith(
    { type: "stayboost:resize", height: 1531 },
    PARENT,
  );
  expect(document.documentElement.dataset.sbEmbed).toBe("goglamping");

  parentWindow.postMessage.mockClear();
  window.dispatchEvent(new Event("load"));
  flushFrames();
  expect(parentWindow.postMessage).not.toHaveBeenCalled();

  height = 900;
  window.dispatchEvent(new Event("load"));
  flushFrames();
  expect(parentWindow.postMessage).toHaveBeenCalledWith(
    { type: "stayboost:resize", height: 900 },
    PARENT,
  );
});

it("applies the visible area from the parent but ignores other senders", async () => {
  await act(async () => root.render(<Probe target={PARENT} />));
  const style = document.documentElement.style;
  window.dispatchEvent(
    new MessageEvent("message", {
      origin: "https://evil.example",
      source: parentWindow as unknown as Window,
      data: { type: "stayboost:viewport", top: 50, height: 600 },
    }),
  );
  expect(style.getPropertyValue("--sb-vp-top")).toBe("");
  expect(style.getPropertyValue("--sb-frame-width")).toBe("");
  window.dispatchEvent(
    new MessageEvent("message", {
      origin: PARENT,
      source: parentWindow as unknown as Window,
      data: { type: "stayboost:viewport", top: 340.2, height: 712, width: 364.75 },
    }),
  );
  expect(style.getPropertyValue("--sb-vp-top")).toBe("340px");
  expect(style.getPropertyValue("--sb-vp-height")).toBe("712px");
  expect(style.getPropertyValue("--sb-frame-width")).toBe("364px");

  await act(async () => root.render(<Probe target={null} />));
  expect(style.getPropertyValue("--sb-vp-top")).toBe("");
  expect(style.getPropertyValue("--sb-frame-width")).toBe("");
  expect(document.documentElement.dataset.sbEmbed).toBeUndefined();
});

it("asks the parent to scroll inside an embed and falls back outside one", async () => {
  await act(async () => root.render(<Probe target={PARENT} />));
  expect(scrollParent?.(412.6)).toBe(true);
  expect(parentWindow.postMessage).toHaveBeenCalledWith(
    { type: "stayboost:scroll", top: 413 },
    PARENT,
  );
  await act(async () => root.render(<Probe target={null} />));
  parentWindow.postMessage.mockClear();
  expect(scrollParent?.(10)).toBe(false);
  expect(parentWindow.postMessage).not.toHaveBeenCalled();
});

it("treats only framed public booking pages as framed", () => {
  window.history.replaceState(null, "", "/boka/anlaggning-c96440");
  Object.defineProperty(window, "top", { value: {}, configurable: true });
  expect(isFramedBookingPage()).toBe(true);
  window.history.replaceState(null, "", "/app/bokningar");
  expect(isFramedBookingPage()).toBe(false);
  Object.defineProperty(window, "top", { value: window, configurable: true });
  window.history.replaceState(null, "", "/boka/anlaggning-c96440");
  expect(isFramedBookingPage()).toBe(false);
});

it("shares the visible area with the page while the parent reports it", async () => {
  const seen: unknown[] = [];
  function Viewport() {
    useGlampingEmbedFrame(PARENT);
    seen.push(useEmbedViewport());
    return null;
  }
  await act(async () => root.render(<Viewport />));
  expect(seen.at(-1)).toBeNull();
  await act(async () =>
    window.dispatchEvent(
      new MessageEvent("message", {
        origin: PARENT,
        source: parentWindow as unknown as Window,
        data: { type: "stayboost:viewport", top: 120, height: 640 },
      }),
    ),
  );
  expect(seen.at(-1)).toEqual({ top: 120, height: 640 });
  await act(async () => root.render(<p />));
  expect(seen.at(-1)).toEqual({ top: 120, height: 640 });
});

it("sends the bottom bar to the parent once per change and acts on its taps only", async () => {
  const action = vi.fn();
  const bar: EmbedBar = { label: "9–12 juni · 3 nätter", total: "från 4 710 kr", action: "Visa" };
  function Bar({ value }: { value: EmbedBar | null }) {
    useEmbedBar(PARENT, value, action);
    return null;
  }
  await act(async () => root.render(<Bar value={bar} />));
  await act(async () => root.render(<Bar value={{ ...bar }} />));
  expect(parentWindow.postMessage).toHaveBeenCalledExactlyOnceWith(
    { type: "stayboost:bar", bar },
    PARENT,
  );
  const tap = (origin: string, source: unknown) =>
    window.dispatchEvent(
      new MessageEvent("message", {
        origin,
        source: source as Window,
        data: { type: "stayboost:bar-action" },
      }),
    );
  tap("https://evil.example", parentWindow);
  tap(PARENT, window);
  expect(action).not.toHaveBeenCalled();
  tap(PARENT, parentWindow);
  expect(action).toHaveBeenCalledOnce();

  parentWindow.postMessage.mockClear();
  await act(async () => root.render(<p />));
  expect(parentWindow.postMessage).toHaveBeenCalledWith(
    { type: "stayboost:bar", bar: null },
    PARENT,
  );
});
