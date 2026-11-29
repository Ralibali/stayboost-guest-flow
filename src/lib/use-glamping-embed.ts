import { useCallback, useEffect } from "react";
import { embedFrameHeight, parseEmbedViewport } from "./glamping-embed";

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
