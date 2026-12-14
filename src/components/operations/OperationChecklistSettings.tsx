import { useState } from "react";
import { saveOperationChecklist } from "@/lib/operationWork";
import type { ChecklistTemplate } from "@/lib/operationWorkSchema";

const button =
  "rounded-xl border border-black/15 px-3 py-2 text-sm font-semibold disabled:opacity-40";
const suggestions = [
  "Rengör ytor och golv",
  "Byt sängkläder och handdukar",
  "Kontrollera kök och utrustning",
  "Töm sopor",
  "Kontrollera uteplats och lås",
];

export function OperationChecklistSettings({
  template,
  onSaved,
}: {
  template: ChecklistTemplate;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(template);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const stale = template.revision > draft.revision;
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      setDraft(await saveOperationChecklist(draft));
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checklistan kunde inte sparas");
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="rounded-2xl border border-black/10 bg-white p-5">
      <summary className="cursor-pointer font-semibold">Anläggningens städchecklista</summary>
      <p className="mt-3 text-sm text-black/60">
        Nya städuppgifter får den sparade checklistan. Pågående och avslutade uppgifter behåller
        sina punkter.
      </p>
      <fieldset disabled={busy} className="mt-4 space-y-3">
        {stale && (
          <p role="alert" className="text-sm">
            En ny version finns.{" "}
            <button className={button} onClick={() => setDraft(template)}>
              Hämta senaste checklistan
            </button>
          </p>
        )}
        {draft.items.map((item, index) => (
          <div key={item.id} className="flex items-end gap-2">
            <label className="flex-1 text-sm">
              Punkt {index + 1}
              <input
                value={item.label}
                maxLength={200}
                className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    items: current.items.map((row) =>
                      row.id === item.id ? { ...row, label: event.target.value } : row,
                    ),
                  }))
                }
              />
            </label>
            <button
              type="button"
              className={button}
              aria-label={`Ta bort punkt ${index + 1}`}
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  items: current.items.filter((row) => row.id !== item.id),
                }))
              }
            >
              Ta bort
            </button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={button}
            disabled={draft.items.length >= 30 || stale}
            onClick={() =>
              setDraft((current) => ({
                ...current,
                items: [...current.items, { id: crypto.randomUUID(), label: "" }],
              }))
            }
          >
            Lägg till punkt
          </button>
          {!draft.items.length && (
            <button
              type="button"
              className={button}
              disabled={stale}
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  items: suggestions.map((label) => ({ id: crypto.randomUUID(), label })),
                }))
              }
            >
              Använd startförslag
            </button>
          )}
          <button
            type="button"
            className={`${button} bg-[#173c2b] text-white`}
            disabled={stale || draft.items.some((item) => !item.label.trim())}
            onClick={() => void save()}
          >
            {busy ? "Sparar…" : "Spara checklista"}
          </button>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </details>
  );
}
