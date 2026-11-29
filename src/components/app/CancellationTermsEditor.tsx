import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { cancellationTermLines } from "@/components/guest/GuestCancellation";
import { supabase } from "@/lib/supabase";
import {
  DEFAULT_CANCELLATION_TIERS,
  type CancellationPolicy,
  type CancellationQuote,
} from "../../../supabase/functions/_shared/cancellation";

type CatalogAddon = { id: string; name: string; price: number; active: boolean };

const numberValue = (value: number) => (Number.isFinite(value) ? value : "");

/** Edits properties.cancellation_policy; the settings form saves it. */
export function CancellationTermsEditor({
  propertyId,
  policy,
  onChange,
}: {
  propertyId: string;
  policy: CancellationPolicy | null;
  onChange: (policy: CancellationPolicy | null) => void;
}) {
  const [addons, setAddons] = useState<CatalogAddon[]>([]);
  const enabled = policy !== null;

  useEffect(() => {
    if (!supabase || !enabled) return;
    let current = true;
    supabase
      .from("addons")
      .select("id,name,price,active")
      .eq("property_id", propertyId)
      .order("sort_order")
      .then(({ data }) => {
        if (current) setAddons((data as CatalogAddon[] | null) ?? []);
      });
    return () => {
      current = false;
    };
  }, [propertyId, enabled]);

  const update = (patch: Partial<CancellationPolicy>) =>
    policy && onChange({ ...policy, ...patch });
  const setTier = (index: number, key: "minDays" | "refundPercent", value: number) =>
    policy &&
    update({
      tiers: policy.tiers.map((tier, position) =>
        position === index ? { ...tier, [key]: value } : tier,
      ),
    });
  const selectedAddon = policy?.protection
    ? addons.find((addon) => addon.id === policy.protection!.addonId)
    : undefined;
  const preview = policy
    ? cancellationTermLines(
        {
          available: true,
          daysBefore: 0,
          refundPercent: 0,
          refundAmount: 0,
          paidAmount: 0,
          protection: policy.protection !== null,
          protectionApplies: false,
          retainedProtectionFee: 0,
          method: "none",
          tiers: policy.tiers.filter(
            (tier) => Number.isFinite(tier.minDays) && Number.isFinite(tier.refundPercent),
          ),
          protectionMinDays: policy.protection?.minDays ?? null,
        } satisfies CancellationQuote,
        "sv",
      )
    : [];

  return (
    <div className="space-y-4 border-t border-[color:var(--line)] pt-4">
      <div>
        <h3 className="text-[15px] font-bold">Avbokning</h3>
        <p className="mt-1 text-xs text-ink/60">
          Gäster som bokat direkt kan avboka själva på gästsidan och ser då exakt vad de får
          tillbaka. Kortbetalningar återbetalas automatiskt. Swish återbetalar du själv; bokningen
          hamnar under ”Behöver åtgärd” med beloppet tills du bekräftat. Villkoren som gäller när
          gästen bokar följer med bokningen.
        </p>
      </div>
      <label className="flex items-start gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          className="mt-1"
          checked={policy !== null}
          onChange={(event) =>
            onChange(
              event.target.checked
                ? {
                    version: 1,
                    tiers: DEFAULT_CANCELLATION_TIERS.map((tier) => ({ ...tier })),
                    protection: null,
                  }
                : null,
            )
          }
        />
        Låt gästen avboka själv på gästsidan
      </label>
      {policy && (
        <>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-ink/70">Återbetalning</p>
            {policy.tiers.map((tier, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2 text-sm">
                <span>Minst</span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  aria-label={`Dagar före ankomst, nivå ${index + 1}`}
                  value={numberValue(tier.minDays)}
                  onChange={(event) => setTier(index, "minDays", event.target.valueAsNumber)}
                  className="inp !w-20"
                />
                <span>dagar före ankomst:</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  aria-label={`Procent tillbaka, nivå ${index + 1}`}
                  value={numberValue(tier.refundPercent)}
                  onChange={(event) => setTier(index, "refundPercent", event.target.valueAsNumber)}
                  className="inp !w-20"
                />
                <span>% tillbaka</span>
                {policy.tiers.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Ta bort nivå ${index + 1}`}
                    className="rounded-lg p-2 text-ink/50 hover:bg-black/5"
                    onClick={() =>
                      update({ tiers: policy.tiers.filter((_, position) => position !== index) })
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))}
            <p className="text-xs text-ink/60">
              Senare än den sista nivån återbetalas inget. Dagar räknas i kalenderdagar: avbokar
              gästen den 1:a med ankomst den 7:e är det 6 dagar före ankomst. ”Mer än 5 dagar före”
              är alltså minst 6 dagar.
            </p>
            {policy.tiers.length < 6 && (
              <button
                type="button"
                className="inline-flex items-center gap-1 text-xs font-semibold underline"
                onClick={() =>
                  update({
                    tiers: [
                      ...policy.tiers,
                      {
                        minDays: Math.max(
                          0,
                          Math.min(...policy.tiers.map((tier) => tier.minDays || 0)) - 1,
                        ),
                        refundPercent: 0,
                      },
                    ],
                  })
                }
              >
                <Plus size={12} /> Lägg till nivå
              </button>
            )}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-ink/70">Avbokningsskydd (valfritt)</p>
            <select
              value={policy.protection?.addonId ?? ""}
              onChange={(event) =>
                update({
                  protection: event.target.value
                    ? {
                        addonId: event.target.value,
                        minDays: policy.protection?.minDays ?? 1,
                        refundFee: policy.protection?.refundFee ?? true,
                      }
                    : null,
                })
              }
              className="inp"
              aria-label="Tillval som är avbokningsskydd"
            >
              <option value="">Inget avbokningsskydd</option>
              {addons.map((addon) => (
                <option key={addon.id} value={addon.id}>
                  {addon.name} · {addon.price.toLocaleString("sv-SE")} kr
                  {addon.active ? "" : " (inaktivt)"}
                </option>
              ))}
            </select>
            {policy.protection && (
              <>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>Full återbetalning till och med</span>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    aria-label="Dagar före ankomst med avbokningsskydd"
                    value={numberValue(policy.protection.minDays)}
                    onChange={(event) =>
                      update({
                        protection: { ...policy.protection!, minDays: event.target.valueAsNumber },
                      })
                    }
                    className="inp !w-20"
                  />
                  <span>dagar före ankomst (0 = även på ankomstdagen)</span>
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={policy.protection.refundFee}
                    onChange={(event) =>
                      update({
                        protection: { ...policy.protection!, refundFee: event.target.checked },
                      })
                    }
                  />
                  Återbetala även priset för avbokningsskyddet
                  {selectedAddon ? ` (${selectedAddon.price.toLocaleString("sv-SE")} kr)` : ""}
                </label>
                <p className="text-xs text-ink/60">
                  Står det i dina villkor att avbokningsskyddet inte återbetalas, avmarkera rutan.
                </p>
              </>
            )}
          </div>
          {preview.length > 0 && (
            <div className="rounded-xl bg-black/[0.03] p-3 text-xs">
              <p className="font-semibold">Så här ser gästen villkoren</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink/70">
                {preview.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
