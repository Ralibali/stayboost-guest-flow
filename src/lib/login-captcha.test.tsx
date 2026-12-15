// @vitest-environment happy-dom
import React, { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authCaptchaSiteKey } from "./authCaptcha";

const mocks = vi.hoisted(() => ({
  siteKey: null as string | null,
  signIn: vi.fn(),
  signUp: vi.fn(),
  navigate: vi.fn(),
  search: {},
}));
vi.mock("./authCaptcha", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./authCaptcha")>();
  return {
    ...actual,
    authCaptchaSiteKey: (env?: Parameters<typeof actual.authCaptchaSiteKey>[0]) =>
      env ? actual.authCaptchaSiteKey(env) : mocks.siteKey,
  };
});
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({ options }),
  useNavigate: () => mocks.navigate,
  useSearch: () => mocks.search,
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}));
vi.mock("@/lib/owner-funnel", () => ({ trackOwnerSignupSucceeded: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  useSession: () => null,
  supabase: { auth: { signInWithPassword: mocks.signIn, signUp: mocks.signUp } },
}));
import { Route } from "../routes/app/login";

// A local stand-in for Cloudflare's widget: no network request is made.
let solve: (token: string) => void = () => undefined;
const turnstile = { render: vi.fn(), reset: vi.fn(), remove: vi.fn() };
let el: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  mocks.siteKey = "site-key";
  turnstile.render.mockImplementation(
    (_element: HTMLElement, options: { callback: (token: string) => void }) => {
      solve = options.callback;
      return "widget-1";
    },
  );
  window.turnstile = turnstile;
  mocks.signIn.mockResolvedValue({ error: null });
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  delete window.turnstile;
  vi.unstubAllGlobals();
});

async function render() {
  const Page = (Route as unknown as { options: { component: () => React.ReactElement } }).options
    .component;
  await act(async () => root.render(<Page />));
  const type = (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  await act(async () => {
    type('input[type="email"]', "owner@example.invalid");
    type('input[autocomplete="current-password"]', "lösenfras");
  });
  return el.querySelector<HTMLButtonElement>('button[type="submit"]')!;
}

describe("owner login with Turnstile on", () => {
  it("waits for the check, sends the token once and asks for a new one", async () => {
    const submit = await render();
    expect(submit.disabled).toBe(true);
    await act(async () => solve("token-1"));
    expect(submit.disabled).toBe(false);
    await act(async () => submit.click());
    expect(mocks.signIn).toHaveBeenCalledWith({
      email: "owner@example.invalid",
      password: "lösenfras",
      options: { captchaToken: "token-1" },
    });
    expect(turnstile.reset).toHaveBeenCalledWith("widget-1");
  });
});

describe("owner login with Turnstile off", () => {
  it("loads no widget and sends exactly the previous request", async () => {
    mocks.siteKey = null;
    const submit = await render();
    await act(async () => submit.click());
    expect(mocks.signIn).toHaveBeenCalledWith({
      email: "owner@example.invalid",
      password: "lösenfras",
    });
    expect(turnstile.render).not.toHaveBeenCalled();
  });

  it("is off unless the flag is true and a site key is set", () => {
    expect(authCaptchaSiteKey({ VITE_TURNSTILE_SITE_KEY: "k" })).toBeNull();
    expect(
      authCaptchaSiteKey({ VITE_AUTH_CAPTCHA_ENABLED: "true", VITE_TURNSTILE_SITE_KEY: "k" }),
    ).toBe("k");
  });
});
