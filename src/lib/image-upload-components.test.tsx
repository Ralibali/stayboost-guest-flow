// @vitest-environment happy-dom
// The unit gallery and the add-on image picker refuse files the buckets would
// refuse, and name accepted files by their type. Storage is a local stand-in.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IMAGE_UPLOAD_ACCEPT, IMAGE_UPLOAD_MAX_BYTES } from "./image-uploads";

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  bucket: vi.fn(),
  account: { property: { id: "property-a" }, units: [] },
  session: { user: { id: "owner-a" } },
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/components/app/AdminDateInput", () => ({ AdminDateInput: () => null }));
vi.mock("@/components/app/AddonUnitScopeSelector", () => ({ AddonUnitScopeSelector: () => null }));
vi.mock("@/components/app/AddonContentFields", () => ({ AddonContentFields: () => null }));
vi.mock("@/lib/supabase", () => {
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    then: (done: (value: unknown) => void) => done({ data: [], error: null }),
  };
  return {
    useSession: () => mocks.session,
    useProperty: () => mocks.account,
    supabase: {
      from: () => query,
      storage: {
        from: (bucket: string) => {
          mocks.bucket(bucket);
          return {
            upload: mocks.upload,
            getPublicUrl: (path: string) => ({
              data: { publicUrl: `https://storage.invalid/${bucket}/${path}` },
            }),
            remove: vi.fn(),
          };
        },
      },
    },
  };
});
import { UnitContentEditor } from "@/components/app/UnitContentEditor";
import { Route } from "../routes/app/tillval";

let el: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.upload.mockReset().mockResolvedValue({ data: {}, error: null });
  mocks.bucket.mockReset();
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

const file = (name: string, type: string, size = 1000) => {
  const value = new File(["x"], name, { type });
  Object.defineProperty(value, "size", { value: size });
  return value;
};
async function choose(input: HTMLInputElement, files: File[]) {
  Object.defineProperty(input, "files", { configurable: true, value: files });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const unit = {
  id: "unit-a",
  property_id: "property-a",
  name: "Stuga",
  description: null,
  content_translations: {},
  gallery: [],
  image_url: null,
} as unknown as Parameters<typeof UnitContentEditor>[0]["unit"];

describe("unit gallery upload", () => {
  const render = async () => {
    await act(async () => root.render(<UnitContentEditor unit={unit} onSaved={() => {}} />));
    return el.querySelector<HTMLInputElement>('input[type="file"]')!;
  };

  it("offers only the image types the bucket accepts", async () => {
    expect((await render()).accept).toBe(IMAGE_UPLOAD_ACCEPT);
  });

  it.each([
    ["an SVG", file("logo.svg", "image/svg+xml")],
    ["an HTML page", file("page.html", "text/html")],
    ["an image over 6 MB", file("big.webp", "image/webp", IMAGE_UPLOAD_MAX_BYTES + 1)],
  ])("refuses %s without uploading anything", async (_name, refused) => {
    const input = await render();
    await choose(input, [file("ok.png", "image/png"), refused]);
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(el.textContent).toContain(
      "Välj JPG, PNG, WebP eller AVIF. Varje bild får vara högst 6 MB.",
    );
  });

  it("uploads accepted images to the unit's folder, named by type and never overwriting", async () => {
    const input = await render();
    await choose(input, [
      file("bild.svg", "image/png"),
      file("foto.jpeg", "image/jpeg", IMAGE_UPLOAD_MAX_BYTES),
    ]);
    expect(mocks.bucket).toHaveBeenCalledWith("unit-images");
    const paths = mocks.upload.mock.calls.map(([path]) => path as string);
    expect(paths).toHaveLength(2);
    expect(paths[0]).toMatch(/^property-a\/unit-a\/[0-9a-f-]{36}\.png$/);
    expect(paths[1]).toMatch(/^property-a\/unit-a\/[0-9a-f-]{36}\.jpg$/);
    for (const [, , options] of mocks.upload.mock.calls)
      expect(options).toMatchObject({ upsert: false });
  });
});

describe("add-on image upload", () => {
  const render = async () => {
    const Page = (Route as unknown as { options: { component: () => React.ReactElement } }).options
      .component;
    await act(async () => root.render(<Page />));
    const open = [...el.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Nytt tillval"),
    )!;
    await act(async () => open.click());
    return el.querySelector<HTMLInputElement>('input[type="file"]')!;
  };

  it("offers only the image types the bucket accepts", async () => {
    expect((await render()).accept).toBe(IMAGE_UPLOAD_ACCEPT);
  });

  it.each([
    ["an SVG", file("logo.svg", "image/svg+xml")],
    ["a GIF", file("anim.gif", "image/gif")],
    ["an image over 6 MB", file("big.png", "image/png", IMAGE_UPLOAD_MAX_BYTES + 1)],
  ])("refuses %s without uploading", async (_name, refused) => {
    await choose(await render(), [refused]);
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(el.textContent).toContain("Välj JPG, PNG, WebP eller AVIF. Bilden får vara högst 6 MB.");
  });

  it("uploads an accepted image to the property's folder and shows it in the draft", async () => {
    await choose(await render(), [file("frukost.html", "image/webp")]);
    expect(mocks.bucket).toHaveBeenCalledWith("addon-images");
    const [path, , options] = mocks.upload.mock.calls[0];
    expect(path).toMatch(/^property-a\/[0-9a-f-]{36}\.webp$/);
    expect(options).toMatchObject({ upsert: false });
    expect(el.textContent).toContain("Byt bild");
  });
});
