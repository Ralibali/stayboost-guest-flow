import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

interface SmsStatus {
  mode: "optional" | "included" | "unavailable";
  enabled: boolean;
  unit_amount_ore: number;
  confirmed_unbilled_count: number;
  contract_id: string | null;
}

function verifiedStatus(value: SmsStatus | null): SmsStatus {
  if (
    !value ||
    !["optional", "included", "unavailable"].includes(value.mode) ||
    typeof value.enabled !== "boolean" ||
    !Number.isSafeInteger(value.confirmed_unbilled_count) ||
    value.confirmed_unbilled_count < 0 ||
    (value.mode === "optional" &&
      (value.unit_amount_ore !== 200 ||
        typeof value.contract_id !== "string" ||
        !value.contract_id))
  )
    throw new Error("unknown_sms_terms");
  return value;
}

/** Mounted with a key tied to the authenticated owner and their current plan. */
export function SubscriptionSmsSettings({ ownerId }: { ownerId: string }) {
  const [status, setStatus] = useState<SmsStatus | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [writeError, setWriteError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const inFlight = useRef(false);

  useEffect(() => {
    let current = true;
    async function read() {
      try {
        if (!supabase) throw new Error("unavailable");
        const { data, error } = await supabase.rpc("get_owner_sms_billing");
        if (error) throw error;
        const result = verifiedStatus(data);
        if (current) setStatus(result);
      } catch {
        if (current) setLoadError(true);
      }
    }
    void read();
    return () => {
      current = false;
    };
  }, [ownerId, revision]);

  function reload() {
    setLoadError(false);
    setStatus(null);
    setRevision((n) => n + 1);
  }

  async function toggle() {
    if (!supabase || status?.mode !== "optional" || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setWriteError(false);
    try {
      const { data, error } = await supabase.rpc("set_owner_sms_billing", {
        p_enabled: !status.enabled,
        p_unit_amount_ore: status.unit_amount_ore,
        p_expected_owner_id: ownerId,
        p_expected_contract_id: status.contract_id,
      });
      if (error) throw error;
      setStatus(verifiedStatus(data));
    } catch {
      // The response can be lost even after consent was saved. Re-read before retrying.
      setWriteError(true);
      reload();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  if (status?.mode === "unavailable") return null;
  return (
    <section className="mt-5 border-t border-line pt-4" aria-label="Sms till gäster">
      <h3 className="text-sm font-semibold">Sms till gäster</h3>
      {writeError ? (
        <p role="alert" className="mt-2 text-sm text-red-700">
          Ändringen kunde inte bekräftas. Kontrollera aktuell inställning nedan.
        </p>
      ) : null}
      {loadError ? (
        <div className="mt-2 text-sm" role="alert">
          Sms-inställningen kunde inte hämtas.{" "}
          <button
            type="button"
            onClick={reload}
            className="min-h-11 font-semibold underline underline-offset-2"
          >
            Försök igen
          </button>
        </div>
      ) : !status ? (
        <p className="mt-2 text-sm" role="status">
          Hämtar sms-inställningen…
        </p>
      ) : status.mode === "included" ? (
        <p className="mt-2 text-sm">Sms ingår i ditt abonnemang.</p>
      ) : (
        <div className="mt-2 text-sm">
          <p role="status">
            {status.enabled ? "Sms är aktiverat." : "Sms är avstängt."} Du betalar 2 kr exkl. moms
            per sms med bekräftad leverans. Avgiften tas upp på nästa ordinarie abonnemangsfaktura.
            Har du årsabonnemang är det vid den årliga förnyelsen.
          </p>
          {status.confirmed_unbilled_count > 0 ? (
            <p className="mt-2">
              Levererade sms som ännu inte fakturerats:{" "}
              {status.confirmed_unbilled_count.toLocaleString("sv-SE")} st, totalt{" "}
              {((status.confirmed_unbilled_count * status.unit_amount_ore) / 100).toLocaleString(
                "sv-SE",
              )}{" "}
              kr exkl. moms.
            </p>
          ) : null}
          <button
            type="button"
            disabled={saving}
            onClick={toggle}
            className="btn-ghost mt-3 min-h-11 !py-2.5 disabled:opacity-50"
          >
            {saving ? "Sparar…" : status.enabled ? "Stäng av sms" : "Aktivera sms för 2 kr/st"}
          </button>
        </div>
      )}
    </section>
  );
}
