// @vitest-environment happy-dom
import { act, type ComponentType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "../routes/app/login";

const mocks = vi.hoisted(() => ({
  signUp: vi.fn(),
  signIn: vi.fn(),
  search: { mode: "up" } as { mode?: "up" },
  navigate: vi.fn(),
  trackSignup: vi.fn(),
}));
vi.mock("./owner-funnel", () => ({ trackOwnerSignupSucceeded: mocks.trackSignup }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({ options }),
  useNavigate: () => mocks.navigate,
  useSearch: () => mocks.search,
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("./supabase", () => ({
  supabase: { auth: { signUp: mocks.signUp, signInWithPassword: mocks.signIn } },
  useSession: () => null,
}));

const Login = Route.options.component as ComponentType;
let root: Root;
let container: HTMLDivElement;
const password = () => container.querySelector<HTMLInputElement>('input[name="password"]')!;
const email = () => container.querySelector<HTMLInputElement>('input[name="email"]')!;
const submitButton = () => container.querySelector<HTMLButtonElement>('button[type="submit"]')!;

async function change(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submit() {
  await act(async () => {
    container
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}
async function completeSignup() {
  await change(email(), "owner@example.invalid");
  await change(password(), "correct-horse-staple");
  await act(async () =>
    container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click(),
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.search = { mode: "up" };
  mocks.signUp.mockResolvedValue({
    data: { session: null, user: { id: "private-owner", identities: [{ provider: "email" }] } },
    error: null,
  });
  mocks.signIn.mockResolvedValue({ error: null });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Login />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("owner signup and login", () => {
  it("keeps terms acceptance mandatory before creating an account", async () => {
    await change(email(), "owner@example.invalid");
    await change(password(), "correct-horse-staple");
    await submit();
    expect(mocks.signUp).not.toHaveBeenCalled();
    expect(mocks.trackSignup).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Godkänn villkoren");
  });

  it("recovers from a lost connection without losing the owner's input", async () => {
    mocks.signUp.mockRejectedValueOnce(new Error("fetch failed"));
    await completeSignup();
    await submit();
    expect(submitButton().disabled).toBe(false);
    expect(email().value).toBe("owner@example.invalid");
    expect(password().value).toBe("correct-horse-staple");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Anslutningen avbröts",
    );
    expect(mocks.trackSignup).not.toHaveBeenCalled();
    await submit();
    expect(mocks.signUp).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "owner@example.invalid",
    );
    expect(mocks.trackSignup).toHaveBeenCalledExactlyOnceWith();
  });

  it("sends one signup request, records acceptance and keeps the confirmation step separate", async () => {
    let resolve!: (value: unknown) => void;
    mocks.signUp.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    await completeSignup();
    await submit();
    await submit();
    expect(mocks.signUp).toHaveBeenCalledTimes(1);
    expect(mocks.trackSignup).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(true);
    expect(mocks.signUp).toHaveBeenCalledWith({
      email: "owner@example.invalid",
      password: "correct-horse-staple",
      options: {
        emailRedirectTo: `${window.location.origin}/app/onboarding`,
        data: {
          terms_accepted_at: expect.any(String),
          terms_version: "2026-12-28",
          dpa_version: "2026-12-28",
          property_name: "",
        },
      },
    });
    await act(async () =>
      resolve({
        data: { session: null, user: { id: "private-owner", identities: [{ provider: "email" }] } },
        error: null,
      }),
    );
    expect(mocks.trackSignup).toHaveBeenCalledExactlyOnceWith();
    expect(container.querySelector("form")).toBeNull();
    expect(mocks.navigate).not.toHaveBeenCalled();
    const edit = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Ändra e-postadress",
    )!;
    await act(async () => edit.click());
    expect(email().value).toBe("owner@example.invalid");
    expect(password().value).toBe("");
  });

  it("shows a usable Swedish error and allows switching to login", async () => {
    mocks.signUp.mockResolvedValueOnce({
      data: {},
      error: { code: "user_already_exists", message: "Internal provider details" },
    });
    await completeSignup();
    await submit();
    expect(container.textContent).toContain("Det finns redan ett konto");
    expect(container.textContent).not.toContain("Internal provider details");
    expect(mocks.trackSignup).not.toHaveBeenCalled();
    const toggle = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Har redan konto? Logga in",
    )!;
    await act(async () => toggle.click());
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(password().getAttribute("autocomplete")).toBe("current-password");
    expect(password().hasAttribute("minlength")).toBe(false);
    await submit();
    expect(mocks.signIn).toHaveBeenCalledOnce();
    expect(mocks.trackSignup).not.toHaveBeenCalled();
  });

  it("does not count an obfuscated existing account as a new signup", async () => {
    mocks.signUp.mockResolvedValueOnce({
      data: { session: null, user: { id: "obfuscated-owner", identities: [] } },
      error: null,
    });
    await completeSignup();
    await submit();
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    expect(mocks.trackSignup).not.toHaveBeenCalled();
  });

  it("records a created account even when Auth immediately returns a session", async () => {
    mocks.signUp.mockResolvedValueOnce({
      data: {
        session: { access_token: "private-auth-token" },
        user: { id: "private-owner", identities: [{ provider: "email" }] },
      },
      error: null,
    });
    await completeSignup();
    await submit();
    expect(mocks.trackSignup).toHaveBeenCalledExactlyOnceWith();
  });

  it("lets the owner check their password without changing it", async () => {
    await change(password(), "correct-horse-staple");
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Visa lösenord"]')!.click(),
    );
    expect(password().type).toBe("text");
    expect(password().value).toBe("correct-horse-staple");
    await act(async () =>
      container.querySelector<HTMLButtonElement>('button[aria-label="Dölj lösenord"]')!.click(),
    );
    expect(password().type).toBe("password");
  });
});
