// @vitest-environment happy-dom
import { act, useContext, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell, BookingLookup } from "../components/app/AppShell";

const mocks = vi.hoisted(() => ({ pathname: "/app/idag", navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useLocation: () => ({ pathname: mocks.pathname }),
  useNavigate: () => mocks.navigate,
  Link: ({
    children,
    to,
    activeOptions: _activeOptions,
    search: _search,
    ...props
  }: {
    children: ReactNode;
    to: string;
    activeOptions?: object;
    search?: object;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("../components/app/BillingPanel", () => ({ BillingPanel: () => null }));
vi.mock("../components/app/PlatformOwnerPanel", () => ({ PlatformOwnerPanel: () => null }));
function Probe() {
  const lookup = useContext(BookingLookup);
  return <p data-testid="lookup">{lookup.query}</p>;
}
function Shell({ slug = "min-anlaggning" }: { slug?: string }) {
  return (
    <AppShell propertyName="Min anläggning" propertySlug={slug} onLogout={() => {}}>
      <Probe />
    </AppShell>
  );
}
let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
  mocks.pathname = "/app/idag";
  mocks.navigate.mockClear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Shell />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("customer workspace navigation", () => {
  it("opens a named modal menu, closes with Escape and returns focus to its opener", async () => {
    const opener = container.querySelector<HTMLButtonElement>('button[aria-label="Öppna meny"]')!;
    await act(async () => {
      opener.focus();
      opener.click();
    });
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("Inställningar");
    expect(dialog.getAttribute("aria-labelledby")).toBeTruthy();
    await act(async () => {
      dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(opener), { timeout: 1000 });
  });

  it("marks today's route as current and closes the menu on navigation", async () => {
    const links = [...container.querySelectorAll('a[href="/app/idag"]')];
    expect(links.length).toBeGreaterThan(0);
    expect(links.every((link) => link.getAttribute("aria-current") === "page")).toBe(true);
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Öppna meny"]')!.click(),
    );
    mocks.pathname = "/app/kalender";
    await act(async () => root.render(<Shell />));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("keeps guest searches out of the URL and clears them when the property changes", async () => {
    const input = container.querySelector<HTMLInputElement>('input[name="bookingQuery"]')!;
    input.value = "Gästnamn";
    await act(async () =>
      container
        .querySelector("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/app/bokningar", search: {} });
    expect(container.querySelector('[data-testid="lookup"]')?.textContent).toBe("Gästnamn");
    await act(async () => root.render(<Shell slug="annan-anlaggning" />));
    expect(input.value).toBe("");
    expect(container.querySelector('[data-testid="lookup"]')?.textContent).toBe("");
  });
});
