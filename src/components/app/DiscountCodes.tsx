import { AdminDateInput } from "@/components/app/AdminDateInput";
import { Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { propertyDateLabel } from "@/lib/property-dates";
import { supabase } from "@/lib/supabase";
import {
  normalizeDiscountCode,
  type DiscountRow,
} from "../../../supabase/functions/_shared/discount";
import {
  EMPTY_DISCOUNT_DRAFT as EMPTY,
  discountDraftIssue,
  optionalWhole,
  type DiscountDraft as Draft,
} from "@/lib/discount-draft";

type Code = DiscountRow & { property_id: string; note: string | null; created_at: string };

const day = (iso: string) =>
  propertyDateLabel(iso, { day: "numeric", month: "short", year: "numeric" });

export function DiscountCodes({ propertyId }: { propertyId: string }) {
  const [codes, setCodes] = useState<Code[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: loadError } = await supabase
      .from("discount_codes")
      .select("*")
      .eq("property_id", propertyId)
      .order("created_at", { ascending: false });
    if (loadError) {
      // Before the migration has run the table does not exist.
      setUnavailable(true);
      setCodes([]);
      return;
    }
    setUnavailable(false);
    setCodes((data as Code[]) ?? []);
  }, [propertyId]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!supabase || !draft || busy) return;
    const issue = discountDraftIssue(draft);
    if (issue) {
      setError(issue);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: saveError } = await supabase.from("discount_codes").insert({
      property_id: propertyId,
      code: normalizeDiscountCode(draft.code),
      kind: draft.kind,
      value: Number(draft.value),
      valid_from: draft.validFrom || null,
      valid_to: draft.validTo || null,
      min_nights: optionalWhole(draft.minNights, 365),
      max_uses: optionalWhole(draft.maxUses, 100_000),
      note: draft.note.trim() || null,
    });
    setBusy(false);
    if (saveError) {
      setError(
        saveError.code === "23505"
          ? "Det finns redan en kod med det namnet."
          : `Koden kunde inte sparas: ${saveError.message}`,
      );
      return;
    }
    setDraft(null);
    load();
  };

  const update = async (code: Code, patch: Partial<Code>) => {
    if (!supabase) return;
    setError(null);
    const { error: updateError } = await supabase
      .from("discount_codes")
      .update(patch)
      .eq("id", code.id)
      .eq("property_id", propertyId);
    if (updateError) setError(`Koden kunde inte ändras: ${updateError.message}`);
    load();
  };

  const remove = async (code: Code) => {
    if (!supabase) return;
    setError(null);
    const { error: deleteError } = await supabase
      .from("discount_codes")
      .delete()
      .eq("id", code.id)
      .eq("property_id", propertyId);
    if (deleteError) setError(`Koden kunde inte tas bort: ${deleteError.message}`);
    setConfirmDelete(null);
    load();
  };

  const field = (key: keyof Draft) => ({
    value: draft?.[key] ?? "",
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setDraft((current) => (current ? { ...current, [key]: event.target.value } : current)),
  });

  return (
    <section className="mt-10" aria-labelledby="discount-codes-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="discount-codes-heading" className="font-[Fraunces] text-2xl font-semibold">
            Rabattkoder
          </h2>
          <p className="mt-1 text-[14px] text-[color:var(--ink)]/60">
            Gästen anger koden på bokningssidan. Rabatten gäller boendet, inte städning eller
            tillval. Kvitto och bokföringsexport visar rabatten.
          </p>
        </div>
        {!draft && !unavailable && (
          <button
            onClick={() => setDraft({ ...EMPTY })}
            className="btn-primary !rounded-xl !py-2.5"
          >
            <Plus size={16} /> Ny kod
          </button>
        )}
      </div>
      {unavailable && (
        <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
          Rabattkoder blir tillgängliga när databasen har uppdaterats.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-[13px] text-red-700">
          {error}
        </p>
      )}
      {draft && (
        <div className="mt-4 grid gap-3 rounded-2xl border border-[color:var(--line)] bg-white p-5 sm:grid-cols-2">
          <label className="text-[12px] font-semibold">
            Kod
            <input {...field("code")} className="inp mt-1 uppercase" placeholder="SOMMAR10" />
          </label>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <label className="text-[12px] font-semibold">
              Rabatt
              <input {...field("value")} type="number" min={1} className="inp mt-1" />
            </label>
            <label className="text-[12px] font-semibold">
              Enhet
              <select {...field("kind")} className="inp mt-1">
                <option value="percent">%</option>
                <option value="amount">kr</option>
              </select>
            </label>
          </div>
          <label className="text-[12px] font-semibold">
            Kan användas från (valfritt)
            <AdminDateInput {...field("validFrom")} type="date" className="inp mt-1" />
          </label>
          <label className="text-[12px] font-semibold">
            Kan användas till och med (valfritt)
            <AdminDateInput {...field("validTo")} type="date" className="inp mt-1" />
          </label>
          <label className="text-[12px] font-semibold">
            Minst antal nätter (valfritt)
            <input {...field("minNights")} type="number" min={1} className="inp mt-1" />
          </label>
          <label className="text-[12px] font-semibold">
            Antal bokningar som får använda koden (valfritt)
            <input {...field("maxUses")} type="number" min={1} className="inp mt-1" />
          </label>
          <label className="text-[12px] font-semibold sm:col-span-2">
            Anteckning (syns bara för dig)
            <input {...field("note")} className="inp mt-1" maxLength={300} />
          </label>
          <p className="text-[12px] text-[color:var(--ink)]/55 sm:col-span-2">
            Datumen gäller när bokningen görs, inte vistelsen. En avbokad bokning lämnar tillbaka
            sin användning.
          </p>
          <div className="flex gap-2 sm:col-span-2">
            <button onClick={save} disabled={busy} className="btn-primary !rounded-xl !py-2.5">
              {busy ? "Sparar…" : "Spara koden"}
            </button>
            <button
              onClick={() => {
                setDraft(null);
                setError(null);
              }}
              className="rounded-xl border border-[color:var(--line)] bg-white px-4 py-2.5 text-[13px] font-semibold"
            >
              Avbryt
            </button>
          </div>
        </div>
      )}
      <div className="mt-4 space-y-2">
        {codes?.length === 0 && !unavailable && !draft && (
          <p className="text-[13px] text-[color:var(--ink)]/50">Inga rabattkoder ännu.</p>
        )}
        {codes?.map((code) => (
          <article
            key={code.id}
            className={`flex flex-wrap items-center gap-3 rounded-2xl border border-[color:var(--line)] bg-white px-4 py-3 ${code.active ? "" : "opacity-60"}`}
          >
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[14px] font-bold">{code.code}</p>
              <p className="text-[12px] text-[color:var(--ink)]/60">
                {code.kind === "percent"
                  ? `${code.value} % på boendet`
                  : `${code.value.toLocaleString("sv-SE")} kr på boendet`}
                {code.min_nights ? ` · minst ${code.min_nights} nätter` : ""}
                {" · "}
                {code.valid_from || code.valid_to
                  ? `${code.valid_from ? day(code.valid_from) : "nu"} – ${code.valid_to ? day(code.valid_to) : "tills vidare"}`
                  : "tills vidare"}
                {" · "}
                {code.max_uses
                  ? `${code.uses} av ${code.max_uses} använda`
                  : `${code.uses} använda`}
              </p>
              {code.note && <p className="text-[12px] text-[color:var(--ink)]/45">{code.note}</p>}
            </div>
            <button
              role="switch"
              aria-checked={code.active}
              aria-label={`${code.active ? "Stäng av" : "Slå på"} ${code.code}`}
              onClick={() => update(code, { active: !code.active })}
              className={`relative h-6 w-11 rounded-full transition ${code.active ? "bg-[#2d684c]" : "bg-black/15"}`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${code.active ? "left-[22px]" : "left-0.5"}`}
              />
            </button>
            {confirmDelete === code.id ? (
              <button
                onClick={() => remove(code)}
                className="rounded-full bg-red-600 px-3 py-1.5 text-[12px] font-bold text-white"
              >
                Bekräfta
              </button>
            ) : (
              <button
                onClick={() => setConfirmDelete(code.id)}
                aria-label={`Ta bort ${code.code}`}
                className="grid h-9 w-9 place-items-center rounded-full text-[color:var(--ink)]/50 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 size={15} />
              </button>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
