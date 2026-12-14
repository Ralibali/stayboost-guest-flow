import { useState } from "react";
import { LANGS, isLang, type Lang } from "@/lib/boka-i18n";
import { copyToClipboard } from "@/lib/clipboard";
import { propertyLinks } from "@/lib/property-page";

export function PropertyLinks({
  name,
  slug,
  enabled,
}: {
  name: string;
  slug: string;
  enabled: boolean;
}) {
  const [language, setLanguage] = useState<Lang | "">("");
  const [mode, setMode] = useState<"page" | "calendar" | "embed">("page");
  const links = propertyLinks(slug, name, language || undefined);
  const code = mode === "embed";
  const value = links[mode];
  const [result, setResult] = useState<{ value: string; ok: boolean } | null>(null);
  return (
    <section id="hemsida" className="card-surface mt-5 min-w-0 p-5 sm:p-6">
      <h2 className="text-lg font-bold">Din bokningssida</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink/70">
        Sidan använder dina sparade bilder, beskrivningar och bokningsinställningar. Du kan dela den
        även om du saknar en egen hemsida.
      </p>
      {!enabled && (
        <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
          Bokningen är pausad. Gäster ser ett meddelande tills du öppnar den.
        </p>
      )}
      <div className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Vad vill du dela?
          <select
            value={mode}
            className="inp mt-1 w-full"
            onChange={(e) => {
              const next = e.target.value;
              if (next === "page" || next === "calendar" || next === "embed") setMode(next);
              setResult(null);
            }}
          >
            <option value="page">Bilder och bokning</option>
            <option value="calendar">Direkt till kalendern</option>
            <option value="embed">Bädda in kalendern</option>
          </select>
        </label>
        <label className="text-sm font-semibold">
          Språk när gästen öppnar
          <select
            value={language}
            className="inp mt-1 w-full"
            onChange={(e) => {
              setLanguage(isLang(e.target.value) ? e.target.value : "");
              setResult(null);
            }}
          >
            <option value="">Automatiskt</option>
            {LANGS.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="mt-4 block text-sm font-medium">
        {code ? "Kod till din hemsida" : "Länk till gästen"}
        <textarea
          readOnly
          value={value}
          rows={code ? 5 : 2}
          onFocus={(event) => event.target.select()}
          className="inp mt-1 w-full break-all !bg-[color:var(--bg)] font-mono !text-sm"
        />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-primary min-h-11 !rounded-xl !px-4 !py-2 text-sm"
          onClick={async () => setResult({ value, ok: await copyToClipboard(value) })}
        >
          {code ? "Kopiera kod" : "Kopiera länk"}
        </button>
        <a
          href={code ? links.calendar : value}
          target="_blank"
          rel="noreferrer"
          className="btn-ghost min-h-11 !rounded-xl !px-4 !py-2 text-sm"
        >
          Öppna {mode === "page" ? "sidan" : "kalendern"} ↗
        </a>
      </div>
      <p aria-live="polite" className="mt-2 text-sm">
        {result?.value === value &&
          (result.ok
            ? code
              ? "Koden är kopierad."
              : "Länken är kopierad."
            : "Markera texten i fältet ovan och kopiera den manuellt.")}
      </p>
    </section>
  );
}
