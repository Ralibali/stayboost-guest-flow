import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Docker's .dockerignore rules: patterns are relative to the context root,
// "**" matches any number of directories, a path is excluded when it or a
// parent directory matches, and the last matching line wins ("!" re-includes).
const rules = readFileSync(new URL("../../.dockerignore", import.meta.url), "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => {
    const include = line.startsWith("!");
    const pattern = (include ? line.slice(1) : line).replace(/^\/+/, "");
    const source = pattern
      .split(/(\*\*\/|\*\*|\*|\?)/)
      .map((part) =>
        part === "**/"
          ? "(?:.*/)?"
          : part === "**"
            ? ".*"
            : part === "*"
              ? "[^/]*"
              : part === "?"
                ? "[^/]"
                : part.replace(/[.+^${}()|[\]\\]/g, "\\$&"),
      )
      .join("");
    return { include, regex: new RegExp(`^${source}$`) };
  });

function excluded(path: string) {
  const parts = path.split("/");
  let result = false;
  for (const rule of rules) {
    for (let depth = 1; depth <= parts.length; depth += 1) {
      if (rule.regex.test(parts.slice(0, depth).join("/"))) {
        result = !rule.include;
        break;
      }
    }
  }
  return result;
}

describe(".dockerignore", () => {
  it.each([
    ".env",
    ".env.local",
    ".env.production",
    "supabase/.env",
    "supabase/functions/send-sms/.env.local",
  ])("keeps %s out of the build context", (path) => expect(excluded(path)).toBe(true));

  it.each([
    ".env.example",
    "supabase/functions/.env.example",
    "package.json",
    "src/lib/supabase-config.ts",
    "Dockerfile",
  ])("sends %s to the build", (path) => expect(excluded(path)).toBe(false));

  it("still leaves out dependencies, build output and git history", () => {
    for (const path of [
      "node_modules/react/index.js",
      ".output/server/index.mjs",
      "dist/index.html",
      ".git/config",
    ]) {
      expect(excluded(path)).toBe(true);
    }
  });
});
