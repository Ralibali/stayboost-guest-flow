import { useState } from "react";
import type { EngineAddon } from "@/lib/booking-offer";
import { BOOKING_COLORS as C, formatKr } from "@/lib/booking-theme";
import { answerGuest, extraDisplayTotal, type AssistantStay } from "@/lib/guest-assistant";

const suggestions = ["Incheckning", "Utcheckning", "Vad kostar tillvalen?"];

export function GuestAssistant({
  stay,
  addons,
  quantities,
  nights,
  locale,
  showExtra,
}: {
  stay: AssistantStay;
  addons: EngineAddon[];
  quantities: Record<string, number>;
  nights: number;
  locale: string;
  showExtra: (id: string) => void;
}) {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  // Only keep the question. A refreshed offer or a quantity change must be reflected immediately.
  const answer = asked ? answerGuest(asked, stay, addons) : null;

  return (
    <details className="min-w-0 rounded-2xl px-4 text-sm" style={{ background: C.forestSoft }}>
      <summary className="min-h-11 cursor-pointer py-3 font-bold" style={{ color: C.forest }}>
        Fråga om tider och tillval
      </summary>
      <p>Du får svar här på sidan. Frågan skickas inte till boendet.</p>
      <div className="my-3 flex flex-wrap gap-2">
        {suggestions.map((text) => (
          <button
            key={text}
            type="button"
            className="min-h-11 rounded-full bg-white px-3 text-[13px] font-semibold"
            style={{ color: C.forest }}
            onClick={() => {
              setQuestion(text);
              setAsked(text);
            }}
          >
            {text}
          </button>
        ))}
      </div>
      <div className="flex items-start gap-2 pb-3">
        <textarea
          aria-label="Din fråga om tider och tillval"
          placeholder="Vad kostar det att ta med hund?"
          rows={2}
          maxLength={200}
          autoComplete="off"
          className="min-w-0 flex-1 rounded-xl border bg-white p-3 text-base focus-visible:outline-2"
          style={{ borderColor: C.line, outlineColor: C.forest }}
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
            setAsked("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              setAsked(question.trim());
            }
          }}
        />
        <button
          type="button"
          className="min-h-11 rounded-full px-4 font-bold text-white disabled:opacity-50"
          style={{ background: C.forest }}
          disabled={!question.trim()}
          onClick={() => setAsked(question.trim())}
        >
          Fråga
        </button>
      </div>
      <div role="status" aria-live="polite">
        {answer && (
          <div className="pb-3">
            <p>{answer.text}</p>
            {answer.matches.map((addon) => {
              const quantity = quantities[addon.id] ?? 0;
              const total = extraDisplayTotal(addon, quantity, nights);
              return (
                <div
                  key={addon.id}
                  className="mt-2 flex flex-wrap items-center justify-between gap-x-3"
                >
                  <span className="min-w-0 wrap-anywhere">
                    {addon.name} · {quantity ? "Valt antal " + quantity : "1 st"} ·{" "}
                    <b>{formatKr(total, locale)}</b>
                  </span>
                  <button
                    type="button"
                    aria-label={"Visa tillvalet " + addon.name}
                    onClick={() => showExtra(addon.id)}
                    className="min-h-11 font-bold underline underline-offset-4"
                    style={{ color: C.forest }}
                  >
                    Visa i listan
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </details>
  );
}
