import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Circle, FileUp, Loader2, RefreshCw } from "lucide-react";
import { supabase, useProperty, useSession } from "@/lib/supabase";
import { prepareSirvoyImport } from "@/lib/sirvoy-cutover";
import { receiptSeller } from "../../../supabase/functions/_shared/receipt";
import { useCalendarReadiness } from "@/components/app/CalendarReadiness";
import { StripeReadinessDetails } from "@/components/app/StripeReadinessDetails";
import { StripeConnectionCheck } from "@/components/app/StripeConnectionCheck";
import { StripeCheckoutCheck } from "@/components/app/StripeCheckoutCheck";
import { sanitizedHttpsUrl } from "../../../supabase/functions/_shared/public-links";
import {
  isLaunchReadiness,
  paymentCheckText,
  smsLaunchReadiness,
  type LaunchReadiness,
} from "@/lib/launch-readiness";

export const Route = createFileRoute("/app/startklart")({ component: LaunchPage });
function LaunchPage() {
  const session = useSession();
  const { property, units, unitsPending, error: propertyError, reload } = useProperty(session);
  const [content, setContent] = useState("");
  const [basic, setBasic] = useState("");
  const [guestCounts, setGuestCounts] = useState<Record<string, number>>({});
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [connections, setConnections] = useState<LaunchReadiness | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [calendarRefresh, setCalendarRefresh] = useState(0);
  const [checking, setChecking] = useState(false);
  const readinessRequest = useRef(0);
  const propertyId = property?.id;
  const ownerId = session?.user.id;
  const calendar = useCalendarReadiness({ propertyId, units, refresh: calendarRefresh });
  const refresh = useCallback(async () => {
    if (!supabase || !propertyId || !ownerId) return;
    const request = ++readinessRequest.current;
    setChecking(true);
    setConnectionError(null);
    try {
      const { data, error: loadError } = await supabase.functions.invoke("booking-import", {
        body: { propertyId, action: "readiness", includePaymentCheck: true },
      });
      if (loadError || !isLaunchReadiness(data))
        throw new Error(
          "Startkontrollen kunde inte hämtas. Kontrollera att senaste versionen är publicerad.",
        );
      if (request === readinessRequest.current) setConnections(data);
    } catch (e) {
      if (request === readinessRequest.current) {
        setConnections(null);
        setConnectionError((e as Error).message);
      }
    } finally {
      if (request === readinessRequest.current) setChecking(false);
    }
  }, [propertyId, ownerId]);
  useEffect(() => {
    setConnections(null);
    void refresh();
    return () => {
      readinessRequest.current += 1;
    };
  }, [refresh]);
  // A place's own Stripe account (Stripe Connect) also takes card payments.
  const [cardReadiness, setCardReadiness] = useState<{
    propertyId: string;
    ownerId: string;
    connected: boolean;
    revision: number;
    failed: boolean;
  } | null>(null);
  const cardsConnected =
    cardReadiness?.propertyId === propertyId &&
    cardReadiness?.ownerId === ownerId &&
    cardReadiness?.connected === true;
  useEffect(() => {
    if (!supabase || !propertyId || !ownerId) return;
    let alive = true;
    void (async () => {
      try {
        const { data, error } = await supabase!
          .from("stripe_accounts")
          .select("charges_enabled")
          .eq("property_id", propertyId)
          .maybeSingle();
        if (alive)
          setCardReadiness({
            propertyId,
            ownerId,
            connected: data?.charges_enabled === true,
            revision: calendarRefresh,
            failed: !!error,
          });
      } catch {
        if (alive)
          setCardReadiness({
            propertyId,
            ownerId,
            connected: false,
            revision: calendarRefresh,
            failed: true,
          });
      }
    })();
    return () => {
      alive = false;
    };
  }, [propertyId, ownerId, calendarRefresh]);
  const preview = useMemo(() => {
    if (!content) return null;
    try {
      return prepareSirvoyImport(content, basic, mapping);
    } catch (e) {
      return { stays: [], rooms: [], errors: [(e as Error).message], warnings: [] };
    }
  }, [content, basic, mapping]);
  const loadFile = async (file: File | undefined, target: "content" | "basic") => {
    if (!file) return;
    setError(null);
    setResult(null);
    setChecked(false);
    if (file.size > 10 * 1024 * 1024) {
      setError("Filen får vara högst 10 MB.");
      return;
    }
    try {
      const text = await file.text();
      if (target === "content") {
        setContent(text);
        setMapping({});
        setGuestCounts({});
      } else setBasic(text);
    } catch {
      setError("Filen kunde inte läsas. Välj en sparad CSV-export från Sirvoy.");
    }
  };
  const runImport = async () => {
    if (!supabase || !property || !preview || preview.errors.length || !checked || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const { data, error: saveError } = await supabase.functions.invoke("booking-import", {
        body: {
          propertyId: property.id,
          rows: preview.stays.map((s) => ({
            ...s,
            guests: guestCounts[s.external_id] ?? s.guests,
          })),
        },
      });
      if (saveError || !data?.ok) {
        let reason = data?.error;
        if (saveError && "context" in saveError) {
          try {
            reason = (await (saveError.context as Response).json()).error;
          } catch {
            /* no JSON response */
          }
        }
        throw new Error(
          reason === "booking_overlap"
            ? "Importen innehåller en överlappande bokning. Ingen vistelse har importerats. Kontrollera datumen och befintliga bokningar."
            : "Importen kunde inte slutföras. Ingen del av denna import har sparats. Kontrollera filer och publicerad version.",
        );
      }
      setResult(
        `${data.imported} vistelser importerades. ${data.skipped} fanns redan och lämnades kvar. Inga gästmeddelanden skickades.`,
      );
      setChecked(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!property && propertyError)
    return (
      <div role="alert" className="space-y-3">
        <p>{propertyError}</p>
        <button type="button" className="workspace-secondary" onClick={reload}>
          Försök igen
        </button>
      </div>
    );
  if (!property) return null;
  const smsReadiness = smsLaunchReadiness(connections);
  const pending =
    unitsPending ||
    calendar.loading ||
    checking ||
    (!connections && !connectionError) ||
    cardReadiness?.propertyId !== propertyId ||
    cardReadiness?.ownerId !== ownerId ||
    cardReadiness?.revision !== calendarRefresh;
  const unavailable = !!(
    propertyError ||
    connectionError ||
    calendar.error ||
    cardReadiness?.failed
  );
  const seller = receiptSeller(property);
  const checks = [
    {
      label: "Kalenderkopplingar",
      detail: calendar.detail,
      action: "Granska kopplingar",
      hash: undefined,
      ok: calendar.ok,
      href: "/app/kallor" as const,
    },
    {
      label: "Överlappande vistelser",
      detail: calendar.clashes
        ? calendar.clashes + " poster behöver granskas. Datumen hålls upptagna."
        : "Inga krockar bland pågående eller kommande vistelser.",
      action: "Granska bokningar",
      hash: undefined,
      ok: calendar.clashes === 0,
      href: "/app/bokningar" as const,
    },
    {
      label: "Kvitton och företagsuppgifter",
      detail: seller?.address
        ? "Företagsuppgifter finns sparade."
        : "Kontrollera företagsnamn, organisationsnummer, momsnummer och adress.",
      action: "Fyll i kvittouppgifter",
      hash: "kvitton",
      ok: !!seller?.address,
      href: "/app/installningar" as const,
    },
    {
      label: "Aktiva boenden har kapacitet och pris",
      action: "Fyll i boenden och priser",
      hash: "boenden",
      ok:
        units.some((u) => u.active) &&
        units.filter((u) => u.active).every((u) => u.max_guests > 0 && u.base_price > 0),
      href: "/app/installningar" as const,
    },
    {
      label: "Kontaktuppgifter för gäster",
      action: "Fyll i kontaktuppgifter",
      hash: !property.contact_email ? "bokningsinstallningar" : "anlaggning",
      ok: Boolean(property.contact_email && property.contact_phone),
      href: "/app/installningar" as const,
    },
    {
      label: "Boendets egna bokningsvillkor",
      action: "Lägg till bokningsvillkor",
      hash: "anlaggning",
      ok: Boolean(sanitizedHttpsUrl(property.booking_terms_url)),
      href: "/app/installningar" as const,
    },
    {
      label: "Bokningsbetalning ansluten",
      action: "Anslut betalning",
      hash: "betalning",
      ok: Boolean(
        property.swish_number ||
        cardsConnected ||
        (connections?.stripeConfigured && connections?.stripeWebhookConfigured),
      ),
      href: "/app/installningar" as const,
    },
    {
      label: "Bekräftelsemejl konfigurerat",
      action: "Kontrollera gästmeddelanden",
      hash: undefined,
      ok: connections?.emailConfigured === true,
      href: "/app/mallar" as const,
    },
    {
      label: smsReadiness.label,
      action: "Kontrollera SMS-mallar",
      hash: undefined,
      ok: smsReadiness.ok,
      href: "/app/mallar" as const,
    },
    {
      label: "Bokningssidan är öppen",
      action: "Öppna bokningsinställningar",
      hash: "bokningsinstallningar",
      ok: property.booking_enabled,
      href: "/app/installningar" as const,
    },
  ];
  const completed = checks.filter((check) => check.ok).length;
  const nextCheck = checks.find((check) => !check.ok);
  const ready = !pending && !unavailable;
  const receiptMissing = !seller?.address;
  const blockers = [
    !calendar.ok && calendar.detail,
    !property.booking_enabled && "Bokningssidan är pausad.",
  ].filter(Boolean);
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="mt-2 font-[Fraunces] text-3xl font-semibold">Startkontroll</h1>
        <p className="mt-2 text-sm text-ink/70">
          Se vad som påverkar bokningar, kvitton och gästmeddelanden.
        </p>
      </header>
      <section
        aria-label="Nästa steg"
        aria-busy={pending}
        className="rounded-[18px] border border-[#e8e5d9] bg-[#fffdf4] p-5 text-[#111] sm:p-7"
      >
        <p role="status" className="text-sm font-semibold text-[#17432a]">
          {pending
            ? "Hämtar aktuella uppgifter…"
            : unavailable
              ? "Kontrollen är ofullständig"
              : completed + " av " + checks.length + " kontroller klara"}
        </p>
        {ready && (
          <>
            <div className="mt-4 grid gap-2 text-sm">
              {connections?.paymentCheck && (
                <p
                  role="status"
                  className={
                    connections.paymentCheck.status === "verified" ||
                    connections.paymentCheck.status === "waiting"
                      ? "max-w-2xl leading-relaxed text-ink/80"
                      : "rounded-lg bg-[#fdf3d7] p-3 text-[#6e4e06]"
                  }
                >
                  <strong className="block text-ink">Senaste betalningen via Stripe</strong>
                  {paymentCheckText(connections.paymentCheck)}
                </p>
              )}
              {blockers.length > 0 && (
                <p className="rounded-lg bg-[#faeae6] p-3 text-[#8a2c17]">
                  <strong>Hindrar bokning</strong> · {blockers.join(" ")}
                </p>
              )}
              {receiptMissing && (
                <p className="rounded-lg bg-[#fdf3d7] p-3 text-[#6e4e06]">
                  <strong>Återstår för kvitton</strong> · Kontrollera företagets uppgifter.
                </p>
              )}
              {calendar.clashes > 0 && (
                <p className="rounded-lg bg-[#fdf3d7] p-3 text-[#6e4e06]">
                  <strong>Behöver granskas</strong> · {calendar.clashes} bokningsposter överlappar.
                </p>
              )}
            </div>
            <h2 className="mt-4 font-[Fraunces] text-2xl font-semibold">
              {nextCheck
                ? nextCheck.label
                : connections?.paymentCheck?.status === "verified"
                  ? "Bokning och betalning"
                  : "Dags att prova bokningen"}
            </h2>
            {nextCheck ? (
              <Link
                to={nextCheck.href}
                hash={nextCheck.hash}
                className="mt-5 inline-flex min-h-11 items-center rounded-[13px] bg-[#ffe36e] px-5 py-3 text-sm font-semibold text-[#111] hover:bg-[#ffea8a]"
              >
                {nextCheck.action}{" "}
                <span aria-hidden="true" className="ml-2">
                  →
                </span>
              </Link>
            ) : (
              <Link
                to="/boka/$slug"
                params={{ slug: property.slug }}
                target="_blank"
                rel="noreferrer"
                className="mt-5 inline-flex min-h-11 items-center rounded-[13px] bg-[#ffe36e] px-5 py-3 text-sm font-semibold text-[#111] hover:bg-[#ffea8a]"
              >
                Öppna bokningssidan{" "}
                <span aria-hidden="true" className="ml-2">
                  ↗
                </span>
              </Link>
            )}
          </>
        )}
        {!pending && unavailable && (
          <p role="alert" className="mt-2">
            {propertyError ??
              "Alla svar gick inte att hämta. Uppdatera startkontrollen innan du öppnar bokningen."}
          </p>
        )}
      </section>
      {ready && !nextCheck && property.booking_enabled && (
        <Link
          to="/app/installningar"
          hash="hemsida"
          className="inline-flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4"
        >
          Hämta länken till din bokningssida →
        </Link>
      )}
      <section className="card-surface p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Alla kontroller</h2>
            <p className="text-sm text-ink/70">
              Se varje kontroll och ändra dina inställningar här.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              reload();
              setCalendarRefresh((value) => value + 1);
              void refresh();
            }}
            disabled={checking || unitsPending}
            aria-busy={checking || unitsPending}
            className="inline-flex min-h-11 items-center gap-2 text-sm text-forest disabled:opacity-50"
          >
            <RefreshCw size={16} className={checking ? "animate-spin" : undefined} /> Uppdatera
          </button>
        </div>
        <p className="mt-2 text-sm text-ink/60">
          Poängen gäller inställningarna. Den senaste betalda direktbokningen via Stripe
          kontrolleras separat när du öppnar eller uppdaterar sidan. Kontrollera även att gästmejlet
          kommer fram.
        </p>
        {connectionError ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {connectionError}
          </p>
        ) : null}
        <ul className="mt-4 divide-y divide-line">
          {ready &&
            checks.map((c) => (
              <li key={c.label} className="flex items-center gap-3 py-3">
                {c.ok ? (
                  <CheckCircle2 size={20} className="shrink-0 text-forest" />
                ) : (
                  <Circle size={20} className="shrink-0 text-amber-600" />
                )}
                <span className="flex-1 text-sm">
                  {c.label}
                  {c.detail && <span className="mt-1 block text-xs text-ink/75">{c.detail}</span>}
                  <span className="ml-2 text-xs text-ink/50">
                    {c.ok ? "Kontrollerat" : "Återstår"}
                  </span>
                </span>
                <Link
                  to={c.href}
                  hash={c.hash}
                  aria-label={`${c.ok ? "Ändra" : "Öppna"}: ${c.label}`}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-forest"
                >
                  {c.ok ? "Ändra" : "Öppna"}
                </Link>
              </li>
            ))}
        </ul>
        {/* These checks cover the one place set up with StayBoost's own Stripe
            account. Other places connect their own under Inställningar. */}
        {connections && !connections.stripeConfigured && !connections.stripeWebhookConfigured ? (
          <p className="mt-4 rounded-xl border border-line p-4 text-sm text-ink/65">
            Vill du ta betalt med kort? Koppla ditt eget Stripe-konto under{" "}
            <Link to="/app/installningar" className="font-semibold text-forest">
              Inställningar
            </Link>
            . Pengarna går direkt till dig.
          </p>
        ) : (
          <>
            <StripeReadinessDetails readiness={connections} />
            <StripeConnectionCheck
              key={`stripe-read:${session?.user.id}:${property.id}`}
              propertyId={property.id}
            />
            <StripeCheckoutCheck
              key={`stripe-checkout:${session?.user.id}:${property.id}`}
              propertyId={property.id}
            />
          </>
        )}
        {smsReadiness.required && !smsReadiness.ok && (
          <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
            Aktiva gästmeddelanden använder SMS, men SMS-tjänsten är inte konfigurerad. Anslut
            46elks, eller ändra dessa mallar till endast mejl under Gästresa. SMS ersätts inte
            automatiskt med mejl.
          </p>
        )}
        <p className="mt-4 text-sm text-ink/65">
          Kalenderflöden blockerar upptagna datum. Pris-, kanal- och bokningssynk för Booking.com,
          Airbnb, BookVisit och Google Hotel Ads måste stämmas av separat innan deras
          Sirvoy-kopplingar stängs.
        </p>
      </section>
      <Link to="/app/installningar" hash="import" className="underline">
        Öppna importhistorik
      </Link>
      <section className="card-surface space-y-5 p-5 sm:p-6">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <FileUp size={20} /> Importera vistelser från Sirvoy
          </h2>
          <p className="mt-2 text-sm text-ink/65">
            Ladda upp Booking content och Basic info från samma aktuella export. Varje tältvistelse
            blir en bokning som kan hanteras i StayBoost. Befintliga bokningar skrivs aldrig över.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ["content", "Booking content (vistelser)"],
              ["basic", "Basic info (gästuppgifter)"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="rounded-xl border border-line p-4 text-sm font-medium">
              {label}
              <input
                type="file"
                accept=".csv,text/csv"
                disabled={busy}
                className="mt-3 block w-full text-xs"
                onChange={(e) => void loadFile(e.target.files?.[0], key)}
              />
            </label>
          ))}
        </div>
        {preview?.rooms.length ? (
          <fieldset className="space-y-3">
            <legend className="mb-2 font-medium">Koppla Sirvoys rum till rätt boende</legend>
            {preview.rooms.map((room) => (
              <label key={room} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="w-24">Room ID {room}</span>
                <select
                  disabled={busy}
                  value={mapping[room] ?? ""}
                  className="min-w-48 flex-1 rounded-lg border border-line bg-white p-2"
                  onChange={(e) => {
                    setMapping((m) => ({ ...m, [room]: e.target.value }));
                    setChecked(false);
                  }}
                >
                  <option value="">Välj boende</option>
                  {units
                    .filter((u) => u.active)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} · max {u.max_guests} gäster
                      </option>
                    ))}
                </select>
              </label>
            ))}
          </fieldset>
        ) : null}
        {preview ? (
          <>
            <div aria-live="polite">
              <p className="text-sm font-semibold">
                {preview.stays.length} vistelser i förhandsgranskningen
              </p>
              {preview.errors.length ? (
                <ul className="mt-2 space-y-1 text-sm text-red-700">
                  {preview.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              ) : null}
              {preview.warnings.length ? (
                <ul className="mt-3 space-y-1 text-sm text-amber-800">
                  {preview.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                  <li>
                    Originalets tillval sparas som intern anteckning. Betalningar och
                    leveransuppgifter behöver stämmas av.
                  </li>
                </ul>
              ) : null}
            </div>
            <div className="max-h-80 overflow-auto rounded-xl border border-line">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-bg">
                  <tr>
                    {["Sirvoy", "Gäst", "Boende", "Ankomst", "Avresa", "Gäster"].map((h) => (
                      <th key={h} className="p-3 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.stays.map((s) => (
                    <tr key={s.external_id} className="border-t border-line">
                      <td className="p-3">{s.external_id.split(":")[1]}</td>
                      <td className="p-3">{s.guest_name}</td>
                      <td className="p-3">
                        {units.find((u) => u.id === s.unit_id)?.name ?? "Välj boende"}
                      </td>
                      <td className="p-3">{s.checkin_date}</td>
                      <td className="p-3">{s.checkout_date}</td>
                      <td className="p-3">
                        <input
                          type="number"
                          min={1}
                          max={units.find((u) => u.id === s.unit_id)?.max_guests ?? 20}
                          aria-label={`Alla gäster i bokning ${s.external_id.split(":")[1]}, rum ${s.room_ref}`}
                          disabled={busy}
                          value={guestCounts[s.external_id] ?? s.guests}
                          onChange={(e) => {
                            setGuestCounts((c) => ({
                              ...c,
                              [s.external_id]: Number(e.target.value),
                            }));
                            setChecked(false);
                          }}
                          className="w-16 rounded border border-line p-1"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={checked}
                disabled={busy}
                className="mt-1"
                onChange={(e) => setChecked(e.target.checked)}
              />
              <span>
                Jag har granskat datum, bokningsstatus, rum och gästantal mot Sirvoy. Gästantalet
                inkluderar alla barn och småbarn. Jag stämmer av betalning, barn och tillval innan
                ankomst.
              </span>
            </label>
            <button
              type="button"
              disabled={
                busy ||
                !checked ||
                preview.errors.length > 0 ||
                !preview.stays.length ||
                preview.stays.some((s) => {
                  const n = guestCounts[s.external_id] ?? s.guests;
                  return (
                    !Number.isInteger(n) ||
                    n < 1 ||
                    n > (units.find((u) => u.id === s.unit_id)?.max_guests ?? 20)
                  );
                })
              }
              onClick={() => void runImport()}
              className="btn-primary inline-flex items-center gap-2 disabled:opacity-40"
            >
              {busy ? <Loader2 size={18} className="animate-spin" /> : <FileUp size={18} />}{" "}
              Importera granskade vistelser
            </button>
          </>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
        {result ? (
          <p role="status" className="rounded-xl bg-forest/10 p-4 text-sm text-forest">
            {result}{" "}
            <Link to="/app/bokningar" className="underline">
              Öppna bokningarna
            </Link>
          </p>
        ) : null}
      </section>
    </div>
  );
}
