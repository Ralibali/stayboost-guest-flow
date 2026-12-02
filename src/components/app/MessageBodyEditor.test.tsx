// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MessageBodyEditor } from "./MessageBodyEditor";

it("edits imported email as text without rewriting links, markup or the stored booking placeholder", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  const source =
    '<table><tr><td>Hej &amp; välkommen</td><td><a href="https://example.test/">%bookinginfo%</a></td></tr></table>';
  function Page() {
    const [body, setBody] = useState(source);
    return <MessageBodyEditor body={body} format="html" language="Svenska" onChange={setBody} />;
  }
  try {
    await act(async () => root.render(<Page />));
    const [first, second, raw] = el.querySelectorAll("textarea");
    expect(first.value).toBe("Hej & välkommen");
    expect(second.value).toBe("{{bokningsuppgifter}}");
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    for (const text of ["", "Hej <Anna> & välkommen"]) {
      await act(async () => {
        setValue.call(first, text);
        first.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(first.value).toBe(text);
    }
    expect(raw.value).toBe(
      source.replace("Hej &amp; välkommen", "Hej &lt;Anna&gt; &amp; välkommen"),
    );
  } finally {
    await act(async () => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  }
});
