export const fieldKeys = ["name", "email", "phone", "street", "postal", "city", "country"] as const;
export type FieldKey = (typeof fieldKeys)[number];
export type FieldMode = "required" | "optional" | "hidden";
export const stepKeys = ["dates", "stay", "extras", "details"] as const;
export type FormStep = (typeof stepKeys)[number];
export type BookingQuestion = { id: string; label: string; required: boolean };
export type BookingForm = {
  fields: Record<FieldKey, FieldMode>;
  titles: Record<FormStep, string>;
  heading: string;
  logo: string;
  color: string;
  searchButton: string;
  extrasAtCheckout: boolean;
  recommendExtra: boolean;
  questions: BookingQuestion[];
};
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const text = (v: unknown, limit: number) => (typeof v === "string" ? v.trim().slice(0, limit) : "");

export function bookingForm(value: unknown): BookingForm {
  const v = record(value),
    fields = record(v.fields),
    titles = record(v.titles);
  const modes = {} as BookingForm["fields"];
  for (const key of fieldKeys) {
    const mode = fields[key];
    modes[key] = mode === "optional" || mode === "hidden" ? mode : "required";
  }
  const questions: BookingQuestion[] = [];
  if (Array.isArray(v.questions))
    for (const item of v.questions.slice(0, 10)) {
      const q = record(item),
        label = text(q.label, 120);
      if (
        typeof q.id === "string" &&
        /^[a-z0-9-]{1,48}$/i.test(q.id) &&
        label &&
        !questions.some((x) => x.id === q.id)
      )
        questions.push({ id: q.id, label, required: q.required === true });
    }
  let logo = "";
  try {
    const url = new URL(text(v.logo, 1024));
    if (url.protocol === "https:" && !url.username && !url.password) logo = url.href;
  } catch {
    /* No logo configured. */
  }
  return {
    fields: modes,
    titles: Object.fromEntries(
      stepKeys.map((k) => [k, text(titles[k], 70)]),
    ) as BookingForm["titles"],
    heading: text(v.heading, 100),
    logo,
    color: typeof v.color === "string" && /^#[a-f0-9]{6}$/i.test(v.color) ? v.color : "#173D2E",
    searchButton: text(v.searchButton, 60),
    extrasAtCheckout: v.extrasAtCheckout === true,
    recommendExtra: v.recommendExtra !== false,
    questions,
  };
}

export function readGuestFields(
  form: BookingForm,
  values: unknown,
  responses: unknown,
  swish: boolean,
) {
  const input = record(values),
    answers = record(responses);
  // Keep the first field for the booking API and report every issue to the form.
  const issues: { id: string; question: boolean }[] = [];
  const clean = {} as Record<FieldKey, string>;
  for (const key of fieldKeys) {
    const mode = key === "phone" && swish ? "required" : form.fields[key];
    const raw = input[key];
    const val = mode === "hidden" || raw == null ? "" : typeof raw === "string" ? raw.trim() : null;
    if (val === null || (mode === "required" && !val) || val.length > (key === "email" ? 254 : 120))
      issues.push({ id: key, question: false });
    clean[key] = val ?? "";
  }
  const snapshot: { id: string; label: string; value: string }[] = [];
  for (const q of form.questions) {
    const raw = Object.hasOwn(answers, q.id) ? answers[q.id] : "";
    if (typeof raw !== "string" || raw.length > 500 || (q.required && !raw.trim()))
      issues.push({ id: q.id, question: true });
    else if (raw.trim()) snapshot.push({ id: q.id, label: q.label, value: raw.trim() });
  }
  if (issues.length > 0) return { error: issues[0].id, issues } as const;
  const address = [
    clean.street,
    [clean.postal, clean.city].filter(Boolean).join(" "),
    clean.country,
  ]
    .filter(Boolean)
    .join("\n");
  return { clean, address, snapshot } as const;
}
