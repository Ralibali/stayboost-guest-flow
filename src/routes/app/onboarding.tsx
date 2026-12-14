import "@/components/app/owner-welcome.css";
import { AdminDateInput } from "@/components/app/AdminDateInput";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, X } from "lucide-react";
import { useContext, useEffect, useRef, useState } from "react";
import { ReloadOwnerProperty, supabase } from "@/lib/supabase";
import { trackOwnerOnboardingSucceeded } from "@/lib/owner-funnel";

export const Route = createFileRoute("/app/onboarding")({
  component: OnboardingPage,
});

type UnitDraft = {
  name: string;
  door_code: string;
  max_guests: number | "";
  description: string;
};

const emptyUnit = (): UnitDraft => ({ name: "", door_code: "", max_guests: 2, description: "" });

function OnboardingPage() {
  const reload = useContext(ReloadOwnerProperty);
  const submitting = useRef(false);
  const [form, setForm] = useState({
    name: "",
    checkin_time: "15:00",
    checkout_time: "11:00",
    wifi_name: "",
    wifi_password: "",
    directions: "",
    house_rules: "",
    contact_phone: "",
    review_url: "",
  });
  useEffect(() => {
    let current = true;
    void supabase?.auth
      ?.getSession?.()
      .then(({ data }) => {
        const suggested: unknown = data.session?.user.user_metadata?.property_name;
        if (current && typeof suggested === "string" && suggested.trim())
          setForm((prev) => (prev.name ? prev : { ...prev, name: suggested.trim().slice(0, 120) }));
      })
      .catch(() => {
        /* The name can still be entered manually. */
      });
    return () => {
      current = false;
    };
  }, []);
  const [units, setUnits] = useState<UnitDraft[]>([emptyUnit()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  const validCapacity = (n: number | "") => n !== "" && Number.isInteger(n) && n >= 1 && n <= 20;
  const valid =
    form.name.trim().length > 1 &&
    units.every((u) => u.name.trim().length > 0 && validCapacity(u.max_guests));

  const submit = async () => {
    if (!supabase || !reload || !valid || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const { data, error: saveError } = await supabase.rpc("complete_owner_onboarding", {
        p_property: form,
        p_units: units.filter((unit) => unit.name.trim()),
      });
      if (saveError || !data) {
        setError(
          saveError?.code === "22023"
            ? "Kontrollera anläggningens namn, tiderna och antal gäster per boende."
            : "Anläggningen kunde inte bekräftas. Dina uppgifter finns kvar. Försök igen.",
        );
      } else {
        trackOwnerOnboardingSucceeded();
        reload();
      }
    } catch {
      setError("Kontrollera anslutningen och försök igen. Dina uppgifter finns kvar.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <form
      className="owner-welcome mx-auto max-w-5xl"
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <ol
        className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[color:var(--ink)]/55"
        aria-label="Dina första steg"
      >
        <li>Konto skapat</li>
        <li aria-current="step" className="text-[color:var(--forest)]">
          2. Din anläggning
        </li>
        <li>3. Gör klart för bokning</li>
      </ol>
      <h1>Skapa din bokningssida</h1>
      <p className="mt-2 max-w-xl text-[15px] text-[color:var(--ink)]/75">
        Börja med anläggningens namn och ett boende. Bilder, priser och lediga datum lägger du in i
        nästa steg.
      </p>

      <div className="owner-welcome-grid">
        <div className="min-w-0">
          <fieldset disabled={busy} className="min-w-0">
            <section className="card-surface space-y-5 p-5 sm:p-6">
              <Field label="Anläggningens namn *">
                <input
                  required
                  minLength={2}
                  maxLength={250}
                  autoComplete="organization"
                  value={form.name}
                  onChange={set("name")}
                  placeholder="Bergs Slussar Glamping"
                  className="inp"
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Incheckning från">
                  <AdminDateInput
                    type="time"
                    value={form.checkin_time}
                    onChange={set("checkin_time")}
                    className="inp"
                  />
                </Field>
                <Field label="Utcheckning senast">
                  <AdminDateInput
                    type="time"
                    value={form.checkout_time}
                    onChange={set("checkout_time")}
                    className="inp"
                  />
                </Field>
              </div>
            </section>

            <section className="card-surface mt-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[17px] font-bold">Boenden</h2>
                  <p className="text-[13px] text-[color:var(--ink)]/55">
                    Varje rum, tält eller stuga har sin egen kalender.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setUnits((current) => [...current, emptyUnit()])}
                  className="btn-ghost !rounded-xl !px-3 !py-2 text-[13px]"
                >
                  <Plus size={15} /> Lägg till boende
                </button>
              </div>
              <div className="mt-4 space-y-4">
                {units.map((unit, index) => (
                  <div key={index} className="rounded-2xl border border-[color:var(--line)] p-4">
                    <div className="flex items-start gap-2.5">
                      <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[1fr_130px]">
                        <Field label={`Boende ${index + 1} *`}>
                          <input
                            required
                            maxLength={250}
                            value={unit.name}
                            onChange={(e) =>
                              setUnits((current) =>
                                current.map((x, i) =>
                                  i === index ? { ...x, name: e.target.value } : x,
                                ),
                              )
                            }
                            placeholder="Sjöbrisretreatet"
                            className="inp"
                          />
                        </Field>
                        <Field label="Gäster (1–20) *">
                          <input
                            type="number"
                            inputMode="numeric"
                            required
                            min={1}
                            max={20}
                            value={unit.max_guests}
                            onChange={(e) =>
                              setUnits((current) =>
                                current.map((x, i) =>
                                  i === index
                                    ? {
                                        ...x,
                                        max_guests:
                                          e.target.value === "" ? "" : Number(e.target.value),
                                      }
                                    : x,
                                ),
                              )
                            }
                            className="inp"
                          />
                        </Field>
                      </div>
                      {units.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setUnits((current) => current.filter((_, i) => i !== index))
                          }
                          className="mt-5 grid h-9 w-9 shrink-0 place-items-center rounded-full text-[color:var(--ink)]/40 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Ta bort boende ${index + 1}`}
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                    <details className="mt-4 border-t border-[color:var(--line)] pt-3">
                      <summary className="cursor-pointer text-sm font-medium text-[color:var(--ink)]/65">
                        Beskrivning och portkod (valfritt)
                      </summary>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <Field label="Kort beskrivning">
                          <input
                            value={unit.description}
                            onChange={(e) =>
                              setUnits((current) =>
                                current.map((x, i) =>
                                  i === index ? { ...x, description: e.target.value } : x,
                                ),
                              )
                            }
                            placeholder="Glampingtält med utsikt över kanalen"
                            className="inp"
                          />
                        </Field>
                        <Field label="Portkod">
                          <input
                            type="password"
                            autoComplete="off"
                            value={unit.door_code}
                            onChange={(e) =>
                              setUnits((current) =>
                                current.map((x, i) =>
                                  i === index ? { ...x, door_code: e.target.value } : x,
                                ),
                              )
                            }
                            className="inp"
                          />
                        </Field>
                      </div>
                    </details>
                  </div>
                ))}
              </div>
            </section>

            <details className="card-surface mt-5 p-5 sm:p-6">
              <summary className="cursor-pointer text-sm font-semibold">
                Gästinformation (valfritt)
              </summary>
              <div className="mt-5 space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nätverksnamn (wifi)">
                    <input value={form.wifi_name} onChange={set("wifi_name")} className="inp" />
                  </Field>
                  <Field label="Lösenord (wifi)">
                    <input
                      type="password"
                      autoComplete="off"
                      value={form.wifi_password}
                      onChange={set("wifi_password")}
                      className="inp"
                    />
                  </Field>
                </div>
                <Field label="Vägbeskrivning">
                  <textarea
                    value={form.directions}
                    onChange={set("directions")}
                    rows={2}
                    className="inp resize-none"
                  />
                </Field>
                <Field label="Husregler">
                  <textarea
                    value={form.house_rules}
                    onChange={set("house_rules")}
                    rows={2}
                    className="inp resize-none"
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Kontakttelefon">
                    <input
                      type="tel"
                      autoComplete="tel"
                      value={form.contact_phone}
                      onChange={set("contact_phone")}
                      className="inp"
                    />
                  </Field>
                  <Field label="Recensionslänk">
                    <input
                      type="url"
                      inputMode="url"
                      value={form.review_url}
                      onChange={set("review_url")}
                      className="inp"
                    />
                  </Field>
                </div>
              </div>
            </details>
          </fieldset>

          <p className="mt-5 text-sm leading-relaxed text-[color:var(--ink)]/65">
            Du öppnar själv bokningssidan när priser, tillgänglighet och betalning är klara.
          </p>
          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-[14px] text-red-700"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={!valid || busy}
            className="btn-primary mt-6 w-full justify-center !rounded-xl !py-3.5 text-[15px] disabled:opacity-40"
          >
            {busy ? "Sparar…" : "Skapa anläggning →"}
          </button>
        </div>
        <aside className="owner-welcome-preview" aria-label="Förhandsvisning av bokningssidan">
          <p>Förhandsvisning</p>
          <h2>{form.name.trim() || "Din anläggning"}</h2>
          <ul>
            {units.map((unit, index) => (
              <li key={index}>
                <strong>{unit.name.trim() || "Boende " + (index + 1)}</strong>
                <span>
                  {validCapacity(unit.max_guests)
                    ? unit.max_guests + (unit.max_guests === 1 ? " gäst" : " gäster")
                    : "Ange 1–20 gäster"}
                </span>
                {unit.description.trim() && <p>{unit.description.trim()}</p>}
              </li>
            ))}
          </ul>
          <p>
            Incheckning {form.checkin_time} · Utcheckning {form.checkout_time}
          </p>
          <small>Din sida är pausad. Bara du ser förhandsvisningen.</small>
        </aside>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[12px] font-semibold uppercase tracking-wide text-[color:var(--ink)]/55">
        {label}
      </span>
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}
