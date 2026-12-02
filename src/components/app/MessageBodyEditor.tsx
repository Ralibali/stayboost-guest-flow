import { parseFragment, type DefaultTreeAdapterMap } from "parse5";
import { useState } from "react";

type TextPart = { start: number; end: number; value: string; replacement?: string };
const showFields = (value: string) => value.replaceAll("%bookinginfo%", "{{bokningsuppgifter}}");
const storeFields = (value: string) => value.replaceAll("{{bokningsuppgifter}}", "%bookinginfo%");

function readTextParts(html: string): TextPart[] {
  const parts: TextPart[] = [];
  const nodes: DefaultTreeAdapterMap["childNode"][] = [
    ...parseFragment(html, { sourceCodeLocationInfo: true }).childNodes,
  ];
  while (nodes.length) {
    const node = nodes.pop()!;
    if (
      "tagName" in node &&
      ["style", "script", "template", "title", "textarea", "noscript"].includes(node.tagName)
    )
      continue;
    if (
      "value" in node &&
      node.nodeName === "#text" &&
      node.value.trim() &&
      node.sourceCodeLocation
    ) {
      const { startOffset: start, endOffset: end } = node.sourceCodeLocation;
      parts.push({ start, end, value: node.value });
    }
    if ("childNodes" in node) for (const child of node.childNodes) nodes.push(child);
  }
  return parts.sort((left, right) => left.start - right.start);
}

// Only replace edited text nodes. Preserve imported table layouts, links and entities verbatim.
function editMessageHtml(source: string, parts: TextPart[]) {
  let html = "";
  let offset = 0;
  for (const part of parts) {
    html += source.slice(offset, part.start);
    html +=
      part.replacement === undefined
        ? source.slice(part.start, part.end)
        : part.replacement.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    offset = part.end;
  }
  return html + source.slice(offset);
}

export function MessageBodyEditor({
  body,
  format,
  language,
  onChange,
}: {
  body: string;
  format: string;
  language: string;
  onChange: (body: string) => void;
}) {
  const modelFor = (value: string) => ({
    source: value,
    output: value,
    parts: format === "html" ? readTextParts(value) : [],
  });
  const [model, setModel] = useState(() => modelFor(body));
  const [error, setError] = useState("");
  if (model.output !== body) setModel(modelFor(body));
  if (format !== "html")
    return (
      <label className="block text-sm font-medium">
        Meddelande · {language}
        <textarea
          className="inp mt-1 min-h-48 resize-y"
          rows={8}
          maxLength={100000}
          value={showFields(body)}
          onChange={(event) => onChange(storeFields(event.target.value))}
        />
      </label>
    );

  function changePart(index: number, text: string) {
    const parts = model.parts.map((part, i) =>
      i === index ? { ...part, replacement: storeFields(text) } : part,
    );
    const output = editMessageHtml(model.source, parts);
    if (output.length > 100000) {
      setError("Meddelandet är för långt. Korta texten innan du fortsätter.");
      return;
    }
    setError("");
    setModel({ ...model, parts, output });
    onChange(output);
  }
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold">Meddelande · {language}</legend>
      {model.parts.map((part, i) => (
        <label key={part.start} className="block text-xs text-ink/75">
          Text {i + 1}
          <textarea
            className="inp mt-1 resize-y text-sm"
            rows={Math.min(5, Math.max(1, Math.ceil((part.replacement ?? part.value).length / 70)))}
            value={showFields(part.replacement ?? part.value)}
            onChange={(event) => changePart(i, event.target.value)}
          />
        </label>
      ))}
      {!model.parts.length && (
        <button
          type="button"
          className="min-h-11 underline"
          onClick={() => onChange(body + "<p>Skriv ditt meddelande här.</p>")}
        >
          Lägg till ett textstycke
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <details>
        <summary className="cursor-pointer py-2 text-sm">Redigera HTML-koden</summary>
        <textarea
          aria-label="HTML-kod"
          className="inp min-h-48 font-mono text-sm"
          rows={8}
          maxLength={100000}
          value={body}
          onChange={(event) => onChange(event.target.value)}
        />
      </details>
    </fieldset>
  );
}
