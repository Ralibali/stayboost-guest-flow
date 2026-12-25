export const checklist = [
  {
    question: "Följer rätt boende med till kalendern?",
    hint: "Öppna länken från boendets egen sida på mobilen. Jämför namnet där med det som visas i kalendern.",
  },
  {
    question: "Stämmer lediga och spärrade datum?",
    hint: "Jämför ett ledigt och ett blockerat datum med testkalendern. Kontrollera minsta antal nätter.",
  },
  {
    question: "Stämmer totalpriset efter en ändring?",
    hint: "Ändra antal nätter. Räkna ihop pris och avgifter för hand och jämför med sammanfattningen.",
  },
  {
    question: "Kan gästen avbryta betalningen utan att få en bekräftelse?",
    hint: "Avbryt i betaltjänstens testläge. Kontrollera att ingen bekräftelse skickas och att den tillfälliga spärren släpps enligt era regler.",
  },
  {
    question: "Stämmer bekräftelsen med värdens kalender?",
    hint: "Jämför gästens testmejl med bokningen. Kontrollera boende, datum och belopp samt att rätt period har spärrats.",
  },
];

export const choices = ["Ej testat", "Fungerar", "Stopp"] as const;
export type Answer = (typeof choices)[number];

export const instruction =
  "Använd en separat testmiljö med påhittade uppgifter och testbetalningar.";

export function summary(answers: readonly Answer[]) {
  const tried = checklist.filter(
    (_, i) => answers[i] === "Fungerar" || answers[i] === "Stopp",
  ).length;
  const stops = checklist.filter((_, i) => answers[i] === "Stopp").length;
  const remaining = checklist.length - tried;
  let message = "Du har markerat alla steg som fungerande.";
  if (stops) message = `${stops} stopp. Åtgärda och testa igen.`;
  else if (remaining) message = `${remaining} steg kvar att testa.`;
  return { tried, message };
}

export function report(answers: readonly Answer[]) {
  return [
    "Bokningskollen · StayBoost",
    instruction,
    "Datum och testmiljö ___________________________",
    summary(answers).message,
    ...checklist.map(({ question, hint }, i) =>
      [
        `${i + 1}. ${question} — ${answers[i] ?? "Ej testat"}`,
        hint,
        "Anteckning / nästa steg ______________________",
      ].join("\n"),
    ),
    "https://stayboost.se/blogg/testa-bokningsflode-fore-direktbokning",
  ].join("\n\n");
}
