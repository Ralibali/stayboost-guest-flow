import { describe, expect, it } from "vitest";
import { safeReturnPath } from "./return-path";

describe("safeReturnPath", () => {
  it("keeps links into the operator app, query included", () => {
    expect(safeReturnPath("/app/bokningar?booking=0b6f2a4e-1d2c-4f3e-9a8b-7c6d5e4f3a2b")).toBe(
      "/app/bokningar?booking=0b6f2a4e-1d2c-4f3e-9a8b-7c6d5e4f3a2b",
    );
    expect(safeReturnPath("/app/bokningar?create=true")).toBe("/app/bokningar?create=true");
    expect(safeReturnPath("/app/idag")).toBe("/app/idag");
    expect(safeReturnPath("/app?tab=x")).toBe("/app?tab=x");
  });

  it("never leaves the app or loops back to the login page", () => {
    for (const value of [
      undefined,
      null,
      42,
      "",
      "https://evil.example/app",
      "//evil.example/app",
      "/\\evil.example",
      "/app//evil.example",
      "/app\\evil",
      "/application",
      "/apps/bokningar",
      "/boka/x",
      "/app/login",
      "/app/login?next=/app/idag",
      "/app/bokningar?q=a b",
      "/app/bokningar\n",
      "/app/idag\u0000",
      "/app/idag\u00a0",
      `/app/${"x".repeat(700)}`,
    ])
      expect(safeReturnPath(value)).toBeUndefined();
  });

  it("drops the plain dashboard, which is the default anyway", () => {
    expect(safeReturnPath("/app")).toBeUndefined();
    expect(safeReturnPath("/app/")).toBeUndefined();
  });
});
