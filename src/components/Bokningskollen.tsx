import { useState } from "react";
import { Download, Mail } from "lucide-react";
import {
  type Answer,
  checklist,
  choices,
  instruction,
  report,
  summary,
} from "@/lib/bokningskollen";

function downloadChecklist(answers: Answer[]) {
  const file = new Blob(["\uFEFF", report(answers)], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "bokningskollen.txt";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function Bokningskollen() {
  const [answers, setAnswers] = useState<Answer[]>([]);
  const { tried, message } = summary(answers);

  return (
    <section
      id="bokningskollen"
      aria-labelledby="koll-rubrik"
      className="mb-10 scroll-mt-5 rounded-2xl border border-line"
    >
      <div className="p-4 sm:p-7">
        <p className="mb-1 text-xs font-semibold tracking-widest text-brass uppercase">
          Gratis checklista
        </p>
        <h2 id="koll-rubrik" className="text-3xl">
          Bokningskollen
        </h2>
        <p className="mt-2 text-sm leading-6">
          {instruction} Välj Stopp om ett steg krånglar så får du tips.
        </p>
        <div
          role="status"
          aria-atomic="true"
          className="mt-5 flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm"
        >
          <strong>
            {tried} av {checklist.length} testade
          </strong>
          <span>{message}</span>
        </div>
        <div className="mt-2 mb-4 flex gap-1" aria-hidden="true">
          {checklist.map(({ question }, index) => (
            <span
              key={question}
              className={`h-1 flex-1 rounded-full ${answers[index] === "Stopp" ? "bg-red-700" : answers[index] === "Fungerar" ? "bg-success" : "bg-line"}`}
            />
          ))}
        </div>
        <ol>
          {checklist.map(({ question, hint }, index) => {
            const answer = answers[index] ?? "Ej testat";
            return (
              <li key={question} className="border-t border-line py-3 last:pb-0">
                <label className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium leading-5 sm:text-base">{question}</span>
                  <select
                    className={`min-h-11 w-30 shrink-0 rounded-lg border px-2 text-base ${answer === "Stopp" ? "border-red-300 bg-red-50 text-red-900" : answer === "Fungerar" ? "border-green-300 bg-green-50 text-green-900" : "border-ink/40 bg-white"}`}
                    value={answer}
                    onChange={(event) => {
                      const next = [...answers];
                      next[index] = event.target.value as Answer;
                      setAnswers(next);
                    }}
                  >
                    {choices.map((choice) => (
                      <option key={choice}>{choice}</option>
                    ))}
                  </select>
                </label>
                {answer === "Stopp" && (
                  <p className="mt-2 text-sm leading-6 text-red-900">{hint}</p>
                )}
              </li>
            );
          })}
        </ol>
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
          <button type="button" className="btn-primary" onClick={() => downloadChecklist(answers)}>
            <Download aria-hidden="true" size={17} /> Ladda ner (.txt)
          </button>
          <button
            type="button"
            className="min-h-11 cursor-pointer text-sm underline underline-offset-4 disabled:cursor-default disabled:no-underline disabled:text-ink/60"
            disabled={!tried}
            onClick={() => setAnswers([])}
          >
            Återställ
          </button>
        </div>
        <p className="mt-2 text-sm leading-5 text-ink/75">
          Spara checklistan med dina svar och testtips. Svaren försvinner när du laddar om sidan.
        </p>
      </div>
      <aside className="rounded-b-2xl border-t border-line bg-card p-4 text-sm leading-6 sm:p-7">
        <h3 className="text-xl">Vill du ha en personlig bokningsanalys?</h3>
        <p className="mt-2">
          Aurora Media granskar vägen till bokning på mobil och dator och ger dig en prioriterad
          lista med förbättringar.
        </p>
        <p className="mt-2 font-semibold">Pilotpris 1 490 kr exkl. moms · engångstjänst</p>
        <a
          className="mt-2 inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-4"
          href={`mailto:info@auroramedia.se?subject=${encodeURIComponent("Intresse för personlig bokningsanalys via Bokningskollen")}`}
        >
          <Mail aria-hidden="true" size={17} /> Öppna mejlutkast
        </a>
        <p>
          Till info@auroramedia.se. Dina svar följer inte med. Du väljer själv om du skickar
          förfrågan. Den är gratis och inte bindande.
        </p>
      </aside>
    </section>
  );
}
