// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { NitroConfig } from "nitro/types";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// Build the public homepage with the same renderer and asset manifest as hydration.
const nitro: NitroConfig = {
  hooks: {
    async compiled({ options }) {
      const entry = join(options.buildDir, "vite/services/ssr/index.js");
      const { default: renderer } = await import(pathToFileURL(entry).href);
      // Exercise the compiled server in isolation. Missing dates must be
      // rejected locally without contacting the booking engine.
      const probe: Response = await renderer.fetch(new Request("https://stayboost.se/api/stays"));
      if (probe.status !== 400 || (await probe.json()).error !== "invalid_search") {
        throw new Error("Sökvägen /api/stays saknas i den byggda servern.");
      }
      const response: Response = await renderer.fetch(
        new Request("https://stayboost.se/", { headers: { accept: "text/html" } }),
      );
      const html = await response.text();
      if (!response.ok || !html.includes("<h1") || !html.includes("/app/login")) {
        throw new Error("Startsidan saknar rubrik eller registreringslänk i byggd HTML.");
      }
      await writeFile(join(options.output.publicDir, "index.html"), html);
    },
  },
};

export default defineConfig({
  nitro,
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
