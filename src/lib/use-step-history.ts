import { useCallback, useEffect, useRef } from "react";

const STEP_KEY = "stayboostStep";

type HistoryState = Record<string, unknown> | null;

/** The router's key for a history entry. A page's own step entries share it. */
function pageKey(state: HistoryState): unknown {
  return state?.__TSR_key ?? state?.key ?? null;
}

/**
 * Lets the browser's back button and the phone's back gesture move between the
 * steps of a form instead of leaving the page.
 *
 * Each step the guest opens adds a history entry with the same address. Going
 * back reopens the step of that entry; the entry the page loaded with is the
 * first step. The entries skip the router's history wrapper and the router never
 * sees a move between them, so the page does not load again and nothing the
 * guest entered is lost. In a frame the entries join the parent page's history,
 * so the parent's back button works the same way.
 *
 * Without a router key on the page's entry the hook adds no entries, and the
 * back button behaves as before. Returns the function that records an opened step.
 */
export function useStepHistory<S extends string>(
  steps: readonly S[],
  onStep: (step: S) => void,
): (step: S) => void {
  const latest = useRef(onStep);
  useEffect(() => {
    latest.current = onStep;
  });

  useEffect(() => {
    const page = pageKey(window.history.state);
    if (page === null) return;
    const onPopState = (event: PopStateEvent) => {
      const state = event.state as HistoryState;
      // Another page of the app; the router handles it.
      if (pageKey(state) !== page) return;
      // A capturing listener runs before the router's own, which then never
      // learns of the move and keeps the page as it is.
      event.stopImmediatePropagation();
      const step = state?.[STEP_KEY];
      latest.current(steps.includes(step as S) ? (step as S) : steps[0]);
    };
    window.addEventListener("popstate", onPopState, { capture: true });
    return () => window.removeEventListener("popstate", onPopState, { capture: true });
  }, [steps]);

  return useCallback(
    (step: S) => {
      const state = window.history.state as HistoryState;
      if (pageKey(state) === null || (state?.[STEP_KEY] ?? steps[0]) === step) return;
      // The prototype method skips the router's wrapper, which would load the page again.
      History.prototype.pushState.call(window.history, { ...state, [STEP_KEY]: step }, "");
    },
    [steps],
  );
}
