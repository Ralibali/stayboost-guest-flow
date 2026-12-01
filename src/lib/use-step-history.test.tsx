// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useStepHistory } from "./use-step-history";

const STEPS = ["dates", "stay", "extras", "details"] as const;
type Step = (typeof STEPS)[number];

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let record: (step: Step) => void = () => {};
const opened: Step[] = [];
const pushState = vi.spyOn(History.prototype, "pushState");

function Probe() {
  record = useStepHistory(STEPS, (step) => opened.push(step));
  return null;
}

const pop = (state: unknown) =>
  act(async () => {
    window.dispatchEvent(new PopStateEvent("popstate", { state }));
  });

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // The router gives the page's entry a key when it starts.
  window.history.replaceState({ key: "page", __TSR_key: "page", __TSR_index: 0 }, "");
  opened.length = 0;
  pushState.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("adds an entry for each step the guest opens, at the same address", async () => {
  await act(async () => root.render(<Probe />));
  const address = window.location.href;
  record("stay");
  record("extras");
  record("details");
  expect(
    pushState.mock.calls.map(([state]) => (state as { stayboostStep: Step }).stayboostStep),
  ).toEqual(["stay", "extras", "details"]);
  expect(window.history.state).toMatchObject({ __TSR_key: "page", stayboostStep: "details" });
  expect(window.location.href).toBe(address);
});

it("does not add an entry for the step already open", async () => {
  await act(async () => root.render(<Probe />));
  record("dates");
  record("stay");
  record("stay");
  expect(pushState).toHaveBeenCalledTimes(1);
});

it("reopens the step of the entry the guest goes back to, and the first step for the page's own entry", async () => {
  await act(async () => root.render(<Probe />));
  await pop({ key: "page", __TSR_key: "page", __TSR_index: 0, stayboostStep: "extras" });
  await pop({ key: "page", __TSR_key: "page", __TSR_index: 0 });
  expect(opened).toEqual(["extras", "dates"]);
});

it("keeps the router from seeing moves between the page's own steps", async () => {
  const router = vi.fn();
  window.addEventListener("popstate", router);
  await act(async () => root.render(<Probe />));
  await pop({ key: "page", __TSR_key: "page", __TSR_index: 0, stayboostStep: "stay" });
  expect(router).not.toHaveBeenCalled();

  // An entry of another page belongs to the router.
  await pop({ key: "other", __TSR_key: "other", __TSR_index: 1 });
  expect(router).toHaveBeenCalledTimes(1);
  expect(opened).toEqual(["stay"]);
  window.removeEventListener("popstate", router);
});

it("leaves the back button alone when the page has no router key", async () => {
  window.history.replaceState(null, "");
  await act(async () => root.render(<Probe />));
  record("stay");
  await pop({ stayboostStep: "stay" });
  expect(pushState).not.toHaveBeenCalled();
  expect(opened).toEqual([]);
});

it("stops listening when the booking page closes", async () => {
  await act(async () => root.render(<Probe />));
  await act(async () => root.unmount());
  root = createRoot(container);
  await pop({ key: "page", __TSR_key: "page", __TSR_index: 0, stayboostStep: "stay" });
  expect(opened).toEqual([]);
});
