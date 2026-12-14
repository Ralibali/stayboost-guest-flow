import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { embedFrameHeight, parseEmbedViewport, type EmbedViewport } from "./glamping-embed";

// The part of the frame the guest can see, as last reported by the parent page.
let latestViewport: EmbedViewport | null = null;
const viewportListeners = new Set<() => void>();
function setEmbedViewport(viewport: EmbedViewport | null) {
  latestViewport = viewport;
  for (const listener of viewportListeners) listener();
}

/** The visible part of an embedded booking page in frame pixels; null outside an embed. */
export function useEmbedViewport(): EmbedViewport | null {
  return useSyncExternalStore(
    (listener) => {
      viewportListeners.add(listener);
      return () => viewportListeners.delete(listener);
    },
    () => latestViewport,
    () => null,
  );
}

/**
 * Frame side of the website embed. Reports the content height so the parent can
 * size the frame without a nested scroll area, and applies the visible area the
 * parent reports as CSS variables (`--sb-vp-top`, `--sb-vp-height`) so dialogs
 * open where the guest is looking. Returns a function that asks the parent to
 * scroll a frame offset into view; it returns false outside an approved embed.
 */
export function useGlampingEmbedFrame(target: string | null) {
  useEffect(() => {
    if (!target || window.parent === window) return;
    const root = document.documentElement;
    root.dataset.sbEmbed = "goglamping";
    let frame = 0;
    let lastHeight = 0;
    const report = () => {
      frame = 0;
      const body = document.body;
      const height = embedFrameHeight(
        Math.max(body.scrollHeight, body.getBoundingClientRect().height),
      );
      if (!height || height === lastHeight) return;
      lastHeight = height;
      window.parent.postMessage({ type: "stayboost:resize", height }, target);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(report);
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(document.body);
    window.addEventListener("load", schedule);
    schedule();

    const receive = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== target) return;
      const viewport = parseEmbedViewport(event.data);
      if (!viewport) return;
      root.style.setProperty("--sb-vp-top", `${viewport.top}px`);
      root.style.setProperty("--sb-vp-height", `${viewport.height}px`);
      // A framed page can report a larger layout viewport than the visible slot.
      if (viewport.width) root.style.setProperty("--sb-frame-width", viewport.width + "px");
      else root.style.removeProperty("--sb-frame-width");
      setEmbedViewport(viewport);
    };
    window.addEventListener("message", receive);

    return () => {
      observer?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("load", schedule);
      window.removeEventListener("message", receive);
      delete root.dataset.sbEmbed;
      root.style.removeProperty("--sb-vp-top");
      root.style.removeProperty("--sb-vp-height");
      root.style.removeProperty("--sb-frame-width");
      setEmbedViewport(null);
    };
  }, [target]);

  return useCallback(
    (top: number) => {
      if (!target || window.parent === window) return false;
      window.parent.postMessage(
        { type: "stayboost:scroll", top: Math.max(0, Math.round(top)) },
        target,
      );
      return true;
    },
    [target],
  );
}

export type EmbedBar = { label: string; total: string; action: string };

/**
 * Lets the parent page show the booking's total and next step in a bar at the
 * bottom of the guest's screen, which a frame sized to its content cannot do
 * itself. The parent reports a tap on the bar with `stayboost:bar-action`.
 * Parent pages that do not know the message ignore it.
 */
export function useEmbedBar(target: string | null, bar: EmbedBar | null, onAction: () => void) {
  const action = useRef(onAction);
  useEffect(() => {
    action.current = onAction;
  });
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (!target || window.parent === window) return;
    const message = JSON.stringify(bar);
    if (message === sent.current) return;
    sent.current = message;
    window.parent.postMessage({ type: "stayboost:bar", bar }, target);
  }, [target, bar]);
  useEffect(() => {
    if (!target || window.parent === window) return;
    const receive = (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== target) return;
      const data = event.data as { type?: unknown } | null;
      if (data && typeof data === "object" && data.type === "stayboost:bar-action")
        action.current();
    };
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
      if (sent.current !== null && sent.current !== "null")
        window.parent.postMessage({ type: "stayboost:bar", bar: null }, target);
      sent.current = null;
    };
  }, [target]);
}

/** True when a public booking page is rendered inside another page's frame. */
export function isFramedBookingPage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top && /^\/boka\//.test(window.location.pathname);
  } catch {
    // Cross-origin access to window.top can throw; that only happens inside a frame.
    return /^\/boka\//.test(window.location.pathname);
  }
}
