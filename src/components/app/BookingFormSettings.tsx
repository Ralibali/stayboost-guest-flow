import { useRef, useState } from "react";
import {
  bookingForm,
  fieldKeys,
  stepKeys,
  type BookingForm,
  type FieldMode,
} from "../../../supabase/functions/_shared/booking-form";
import { bookingAccent } from "@/lib/booking-theme";
import { supabase, type Property } from "@/lib/supabase";

const labels = {
  name: "Namn",
  email: "E-post",
  phone: "Telefon",
  street: "Gatuadress",
  postal: "Postnummer",
  city: "Ort",
  country: "Land",
};
const stepLabels = {
  dates: "Datum och gäster",
  stay: "Välj boende",
  extras: "Tillval",
  details: "Dina uppgifter",
};
const modes = { required: "Obligatoriskt", optional: "Valfritt", hidden: "Dolt" };

export function BookingFormSettings({
  property,
  onSaved,
}: {
  property: Property;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(() => bookingForm(property.booking_form));
  const savedForm = useRef(property.booking_form ?? {});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const change = (patch: Partial<BookingForm>) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setMessage("");
  };
  const move = (index: number, offset: number) => {
    const questions = [...form.questions];
    [questions[index], questions[index + offset]] = [questions[index + offset], questions[index]];
    change({ questions });
  };
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || busy) return;
    const value = bookingForm(form);
    if (form.logo && !value.logo) {
      setMessage("Ange en giltig bildadress som börjar med https://.");
      return;
    }
    if (value.questions.length !== form.questions.length) {
      setMessage("Skriv en rubrik för varje fråga.");
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase
        .from("properties")
        .update({ booking_form: value })
        .eq("id", property.id)
        .eq("booking_form", JSON.stringify(savedForm.current))
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        setMessage("Inställningarna har ändrats. Ladda om sidan innan du sparar.");
        return;
      }
      savedForm.current = value;
      setForm(value);
      setMessage("Bokningsformuläret är sparat.");
      onSaved();
    } catch {
      setMessage("Kunde inte spara formuläret. Försök igen.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id="bokningsformular" className="card-surface mt-6 p-6">
      <h2 className="text-lg font-bold">Bokningsformulär</h2>
      <form onSubmit={save} className="mt-4 space-y-5">
        <fieldset disabled={busy} className="space-y-5">
          <fieldset>
            <legend className="mb-2 font-semibold">Gästuppgifter</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {fieldKeys.map((k) => (
                <label className="text-sm" key={k}>
                  {labels[k]}
                  <select
                    className="inp mt-1"
                    value={form.fields[k]}
                    onChange={(e) =>
                      change({ fields: { ...form.fields, [k]: e.target.value as FieldMode } })
                    }
                  >
                    {Object.entries(modes).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Vid manuell Swish-betalning behövs telefonnummer. En gäst som utelämnar e-post får
              ingen bekräftelse via mejl.
            </p>
          </fieldset>
          <details>
            <summary className="cursor-pointer font-semibold">
              Egna frågor ({form.questions.length})
            </summary>
            <div className="mt-3 space-y-4">
              {form.questions.map((q, i) => (
                <div className="rounded-xl border p-3" key={q.id}>
                  <label className="text-sm">
                    Fråga {i + 1}
                    <input
                      required
                      maxLength={120}
                      className="inp mt-1"
                      value={q.label}
                      onChange={(e) =>
                        change({
                          questions: form.questions.map((v, j) =>
                            j === i ? { ...v, label: e.target.value } : v,
                          ),
                        })
                      }
                    />
                  </label>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
                    <label>
                      <input
                        type="checkbox"
                        checked={q.required}
                        onChange={(e) =>
                          change({
                            questions: form.questions.map((v, j) =>
                              j === i ? { ...v, required: e.target.checked } : v,
                            ),
                          })
                        }
                      />{" "}
                      Obligatorisk
                    </label>
                    <button type="button" disabled={i === 0} onClick={() => move(i, -1)}>
                      Flytta upp
                    </button>
                    <button
                      type="button"
                      disabled={i === form.questions.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      Flytta ned
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        change({ questions: form.questions.filter((v) => v.id !== q.id) })
                      }
                    >
                      Ta bort
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="btn-ghost"
                disabled={form.questions.length >= 10}
                onClick={() =>
                  change({
                    questions: [
                      ...form.questions,
                      { id: crypto.randomUUID(), label: "", required: false },
                    ],
                  })
                }
              >
                Lägg till fråga
              </button>
            </div>
          </details>
          <details>
            <summary className="cursor-pointer font-semibold">Utseende och texter</summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label>
                Logotypens bildadress
                <input
                  className="inp"
                  type="url"
                  maxLength={1024}
                  value={form.logo}
                  onChange={(e) => change({ logo: e.target.value })}
                />
              </label>
              <label>
                Knappfärg
                <input
                  className="mt-1 block h-10 w-20"
                  type="color"
                  value={form.color}
                  onChange={(e) => change({ color: e.target.value })}
                />
              </label>
              <label>
                Rubrik
                <input
                  className="inp"
                  maxLength={100}
                  placeholder={property.name}
                  value={form.heading}
                  onChange={(e) => change({ heading: e.target.value })}
                />
              </label>
              <label>
                Sökknappens text
                <input
                  className="inp"
                  maxLength={60}
                  placeholder="Visa lediga boenden"
                  value={form.searchButton}
                  onChange={(e) => change({ searchButton: e.target.value })}
                />
              </label>
              {stepKeys.map((k) => (
                <label key={k}>
                  Stegrubrik · {stepLabels[k]}
                  <input
                    className="inp"
                    maxLength={70}
                    value={form.titles[k]}
                    placeholder={stepLabels[k]}
                    onChange={(e) => change({ titles: { ...form.titles, [k]: e.target.value } })}
                  />
                </label>
              ))}
              <p className="text-sm text-muted-foreground sm:col-span-2">
                Egna texter visas på alla språk. Lämna tomt för StayBoosts översättningar.
              </p>
            </div>
          </details>
          <fieldset>
            <legend className="font-semibold">Placering av tillval</legend>
            <select
              className="inp mt-2"
              aria-label="Placering av tillval"
              value={form.extrasAtCheckout ? "details" : "step"}
              onChange={(e) => change({ extrasAtCheckout: e.target.value === "details" })}
            >
              <option value="step">Eget steg före gästuppgifterna</option>
              <option value="details">Tillsammans med gästuppgifterna</option>
            </select>
            {!form.extrasAtCheckout && (
              <label className="mt-3 block text-sm">
                <input
                  type="checkbox"
                  checked={form.recommendExtra}
                  onChange={(e) => change({ recommendExtra: e.target.checked })}
                />{" "}
                Visa ett rekommenderat tillval även i sista steget
              </label>
            )}
          </fieldset>
          <details>
            <summary className="cursor-pointer font-semibold">Förhandsvisa gästuppgifterna</summary>
            <div className="mt-3 max-w-md rounded-2xl border bg-white p-5 text-gray-900">
              {bookingForm(form).logo && (
                <img
                  src={bookingForm(form).logo}
                  alt=""
                  className="mb-3 max-h-14 max-w-36 object-contain"
                />
              )}
              <p className="text-sm font-bold" style={{ color: bookingAccent(form.color) }}>
                {form.heading || property.name}
              </p>
              <h3 className="mb-3 text-lg font-bold">
                {form.titles.details || stepLabels.details}
              </h3>
              {[
                ...fieldKeys
                  .filter((k) => form.fields[k] !== "hidden")
                  .map((k) => ({
                    id: k,
                    label: labels[k],
                    required: form.fields[k] === "required",
                  })),
                ...form.questions,
              ].map((q) => (
                <div key={q.id} className="mb-3 text-sm">
                  {q.label || "Ny fråga"}
                  {q.required ? "" : " (valfritt)"}
                  <div aria-hidden="true" className="mt-1 h-9 rounded-lg border" />
                </div>
              ))}
            </div>
          </details>
          <div className="flex flex-wrap items-center gap-4">
            <button className="btn-primary" disabled={busy}>
              {busy ? "Sparar…" : "Spara bokningsformulär"}
            </button>
            <a
              className="underline"
              target="_blank"
              rel="noreferrer"
              href={"/boka/" + encodeURIComponent(property.slug)}
            >
              Öppna publicerat formulär
            </a>
          </div>
        </fieldset>
        <p role="status" className="text-sm">
          {message}
        </p>
      </form>
    </section>
  );
}
