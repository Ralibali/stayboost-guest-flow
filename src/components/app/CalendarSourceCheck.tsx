import { useState } from "react";
import { supabase, type IcalSource } from "@/lib/supabase";

export function CalendarSourceCheck({ source }: { source: IcalSource }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const check = async () => {
    if (!supabase || busy) return;
    setBusy(true);
    setResult("");
    try {
      const { data, error } = await supabase.functions.invoke("ical-sync", {
        body: { action: "check_source", propertyId: source.property_id, sourceId: source.id },
      });
      if (error || typeof data?.readable !== "boolean") {
        setResult("Kontrollen kunde inte genomföras. Försök igen.");
      } else if (data.readable && Number.isSafeInteger(data.events)) {
        setResult(
          `Kalendern gick att läsa och innehåller ${data.events} händelser. För att uppdatera tillgängligheten behöver källan synkas.`,
        );
      } else if (data.httpStatus === 401 || data.httpStatus === 403) {
        setResult(
          `Leverantören nekade åtkomst (HTTP ${data.httpStatus}). Kontrollera att exporten är aktiv för rätt boende och att leverantören tillåter StayBoost att läsa den befintliga länken.`,
        );
      } else {
        setResult(
          data.httpStatus
            ? `Kalenderleverantören svarade med HTTP ${data.httpStatus}. Kontrollera exporten hos leverantören.`
            : "Kalendern gick inte att läsa som en giltig iCal-fil. Kontrollera exportlänken och försök igen.",
        );
      }
    } catch {
      setResult("Kontrollen kunde inte genomföras. Försök igen.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={check}
        disabled={busy}
        className="text-sm font-semibold text-forest underline disabled:opacity-50"
      >
        {busy ? "Kontrollerar exporten…" : "Testa kalenderlänken"}
      </button>
      {result && (
        <p className="mt-2 text-sm" role="status">
          {result}
        </p>
      )}
    </div>
  );
}
