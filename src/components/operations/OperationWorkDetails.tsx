import { useRef, useState } from "react";
import {
  OPERATION_PHOTO_ACCEPT,
  operationIssuePhotoUrl,
  operationPhotoExtension,
} from "@/lib/operationWork";
import type { OperationIssue } from "@/lib/operationWorkSchema";
import type { StayOperation } from "@/lib/stayOperations";

const button =
  "rounded-xl border border-black/15 px-3 py-2 text-sm font-semibold disabled:opacity-40";
type PerformAction = (
  action: string,
  payload: Record<string, unknown>,
  file?: File,
) => Promise<boolean>;

export function OperationWorkDetails({
  task,
  disabled,
  busy,
  templateAvailable,
  perform,
}: {
  task: StayOperation;
  disabled: boolean;
  busy: boolean;
  templateAvailable: boolean;
  perform: PerformAction;
}) {
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<File | undefined>();
  const [fileError, setFileError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const attempt = useRef<{ id: string; description: string; photo?: File } | null>(null);
  const completed = task.checklist.filter((item) => item.checked).length;
  async function report() {
    const text = description.trim();
    if (!text || disabled || busy) return;
    if (
      !attempt.current ||
      attempt.current.description !== text ||
      attempt.current.photo !== photo
    ) {
      attempt.current = { id: crypto.randomUUID(), description: text, photo };
    }
    if (await perform("issue", { issue_id: attempt.current.id, description: text }, photo)) {
      setDescription("");
      setPhoto(undefined);
      attempt.current = null;
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  return (
    <div className="space-y-4">
      <section aria-label="Städchecklista" className="space-y-3 border-t border-black/10 pt-4">
        <h3 className="text-sm font-semibold">
          Checklista{task.checklist.length > 0 ? ` · ${completed}/${task.checklist.length}` : ""}
        </h3>
        {task.checklist.length > 0 ? (
          task.checklist.map((item) => (
            <label key={item.id} className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={item.checked}
                disabled={disabled || busy}
                className="mt-0.5 h-5 w-5 shrink-0"
                onChange={(event) =>
                  void perform("checklist", { item_id: item.id, checked: event.target.checked })
                }
              />
              <span className="break-words">{item.label}</span>
            </label>
          ))
        ) : (
          <p className="text-sm text-black/55">Ingen checklista är kopplad till uppgiften.</p>
        )}
        {!task.checklist.length && templateAvailable && !disabled && (
          <button
            className={button}
            disabled={busy}
            onClick={() => void perform("attach_checklist", {})}
          >
            Använd anläggningens checklista
          </button>
        )}
      </section>
      <section aria-label="Avvikelser" className="space-y-3">
        <h3 className="text-sm font-semibold">Avvikelser ({task.issues.length})</h3>
        {task.issues.map((issue) => (
          <IssueRecord key={issue.id} issue={issue} />
        ))}
        {!disabled && (
          <details>
            <summary className="cursor-pointer text-sm font-semibold">
              Dokumentera avvikelse
            </summary>
            <fieldset disabled={busy} className="mt-3 space-y-3">
              <label className="block text-sm">
                Beskriv avvikelsen
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={description}
                  className="mt-1 w-full rounded-xl border border-black/15 px-3 py-2"
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              <label className="block text-sm">
                Foto, valfritt
                <input
                  ref={fileInput}
                  type="file"
                  accept={OPERATION_PHOTO_ACCEPT}
                  capture="environment"
                  className="mt-1 block max-w-full text-sm"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    setFileError("");
                    if (file && !operationPhotoExtension(file)) {
                      setPhoto(undefined);
                      setFileError("Välj JPG, PNG, WebP eller AVIF, högst 6 MB.");
                      event.target.value = "";
                    } else setPhoto(file);
                  }}
                />
              </label>
              {fileError && (
                <p role="alert" className="text-sm text-red-700">
                  {fileError}
                </p>
              )}
              <button
                type="button"
                className={button}
                disabled={!description.trim() || !!fileError || task.issues.length >= 30}
                onClick={() => void report()}
              >
                {busy ? "Sparar…" : "Spara avvikelse"}
              </button>
            </fieldset>
          </details>
        )}
      </section>
    </div>
  );
}

function IssueRecord({ issue }: { issue: OperationIssue }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const loadPhoto = async () => {
    if (!issue.photo_path) return;
    setLoading(true);
    setError("");
    try {
      setUrl(await operationIssuePhotoUrl(issue.photo_path));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bilden kunde inte hämtas");
    } finally {
      setLoading(false);
    }
  };
  return (
    <article className="rounded-xl bg-amber-50 p-3 space-y-2 text-sm">
      <p className="whitespace-pre-wrap break-words">{issue.description}</p>
      <p className="text-xs text-black/55">
        {issue.unit_name || "Boende"} · Utcheckning {issue.checkout_date} ·{" "}
        {new Date(issue.created_at).toLocaleString("sv-SE")}
      </p>
      {issue.photo_path && (
        <button className={button} disabled={loading} onClick={() => void loadPhoto()}>
          {loading ? "Hämtar foto…" : url ? "Hämta fotot igen" : "Visa foto"}
        </button>
      )}
      {url && (
        <img
          src={url}
          alt="Foto av avvikelsen"
          referrerPolicy="no-referrer"
          className="max-h-72 max-w-full rounded-lg object-contain"
          onError={() => {
            setUrl("");
            setError("Bilden kunde inte visas. Hämta fotot igen.");
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </article>
  );
}
