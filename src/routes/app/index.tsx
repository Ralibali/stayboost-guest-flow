import * as Tabs from "@radix-ui/react-tabs";
import { StayStatusControl } from "@/components/app/StayStatusControl";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  ExternalLink,
  MailWarning,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase, useProperty, useSession, type Booking, type IcalSource } from "@/lib/supabase";
import { icalSourceFresh } from "../../../supabase/functions/_shared/ical-freshness";
import { fetchAllRows, occupiedUnitNights } from "@/lib/operator-bookings";
import { propertyDay, propertyDateLabel, shiftPropertyDay } from "@/lib/property-dates";

export const Route = createFileRoute("/app/")({
  component: DashboardPage,
});

type MessageHealth = {
  id: string;
  status: "pending" | "sent" | "failed" | "cancelled";
  error: string | null;
  send_at: string;
};

const EMPTY_BOOKINGS: Booking[] = [];
const fmtKr = (n: number) => `${Math.round(n).toLocaleString("sv-SE")} kr`;
const svDate = (value: string) => propertyDateLabel(value, { day: "numeric", month: "short" });

function DashboardPage() {
  const session = useSession();
  const { property, units } = useProperty(session);
  const propertyId = property?.id;
  const ownerId = session?.user.id;
  const scope = `${ownerId}:${propertyId}`;
  const request = useRef(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<{
    scope: string;
    status: "loading" | "ready" | "error";
    bookings: Booking[];
    messages: MessageHealth[];
    sources: IcalSource[];
    error: string | null;
  } | null>(null);
  const current = snapshot?.scope === scope ? snapshot : null;
  const bookings = current?.bookings ?? EMPTY_BOOKINGS;
  const messages = current?.messages ?? [];
  const sources = current?.sources ?? [];
  const loading = !current || current.status === "loading";
  const loadError = current?.error;

  const load = useCallback(async () => {
    if (!supabase || !propertyId || !ownerId) return;
    const generation = ++request.current;
    setActionError(null);
    const empty = { scope, bookings: [], messages: [], sources: [], error: null };
    setSnapshot({ ...empty, status: "loading" });
    const today = propertyDay();
    const future = shiftPropertyDay(today, 60);
    const client = supabase;

    try {
      const [bookingRows, messageRows, sourceResult] = await Promise.all([
        fetchAllRows<Booking>((from, to) =>
          client
            .from("bookings")
            .select("*, unit:units(name,max_guests)", { count: "exact" })
            .eq("property_id", propertyId)
            .gte("checkout_date", today)
            .lte("checkin_date", future)
            .order("checkin_date")
            .order("id")
            .range(from, to),
        ),
        fetchAllRows<MessageHealth>((from, to) =>
          client
            .from("scheduled_messages")
            .select("id,status,error,send_at,booking:bookings!inner(property_id)", {
              count: "exact",
            })
            .eq("booking.property_id", propertyId)
            .in("status", ["pending", "failed"])
            .order("send_at")
            .order("id")
            .range(from, to),
        ),
        client
          .from("ical_sources")
          .select("*, unit:units(name)")
          .is("retired_at", null)
          .eq("property_id", propertyId)
          .order("created_at"),
      ]);
      if (sourceResult.error) throw sourceResult.error;
      if (generation !== request.current) return;
      setSnapshot({
        scope,
        status: "ready",
        bookings: bookingRows,
        messages: messageRows,
        sources: (sourceResult.data as IcalSource[]) ?? [],
        error: null,
      });
    } catch {
      if (generation !== request.current) return;
      setSnapshot({
        ...empty,
        status: "error",
        error: "Översikten kunde inte hämtas. Försök igen.",
      });
    }
  }, [propertyId, ownerId, scope]);

  useEffect(() => {
    void load();
    return () => {
      request.current += 1;
    };
  }, [load]);

  const metrics = useMemo(() => {
    const today = propertyDay();
    const in30 = shiftPropertyDay(today, 30);
    const confirmed = bookings.filter((b) => b.status === "confirmed");
    const activeUnits = units.filter((u) => u.active);
    const occupiedNights = occupiedUnitNights(confirmed, units, today, in30);
    const capacityNights = Math.max(1, activeUnits.length * 30);
    const occupancy = Math.min(100, Math.round((occupiedNights / capacityNights) * 100));
    const arrivals = confirmed.filter((b) => b.checkin_date === today);
    const departures = confirmed.filter((b) => b.checkout_date === today);
    const inHouse = confirmed.filter(
      (b) => b.stay_status === "checked_in" && b.checkin_date <= today && b.checkout_date > today,
    );
    const pendingPayments = confirmed.filter((b) => b.payment_status === "pending");
    const paidValue = confirmed
      .filter((b) => b.payment_status === "paid")
      .reduce((sum, b) => sum + (b.payment_amount ?? 0), 0);
    const addonRevenue = confirmed
      .filter((b) => b.payment_status === "paid")
      .reduce((sum, b) => sum + (b.addons_total ?? 0), 0);

    let conflicts = 0;
    for (let i = 0; i < confirmed.length; i++) {
      for (let j = i + 1; j < confirmed.length; j++) {
        const a = confirmed[i];
        const b = confirmed[j];
        if (
          a.unit_id &&
          a.unit_id === b.unit_id &&
          a.checkin_date < b.checkout_date &&
          a.checkout_date > b.checkin_date
        )
          conflicts++;
      }
    }

    return {
      today,
      confirmed,
      occupancy,
      arrivals,
      departures,
      inHouse,
      pendingPayments,
      paidValue,
      addonRevenue,
      conflicts,
    };
  }, [bookings, units]);

  if (!property) return null;

  const failedMessages = messages.filter((m) => m.status === "failed");
  const sourceErrors = sources.filter(
    (s) => units.some((u) => u.active && u.id === s.unit_id) && !icalSourceFresh(s),
  );
  const alerts = [
    metrics.conflicts > 0
      ? {
          label: `${metrics.conflicts} kalenderkonflikt${metrics.conflicts === 1 ? "" : "er"}`,
          description: "Två bokningar verkar ligga på samma boende.",
          to: "/app/bokningar" as const,
          icon: AlertTriangle,
        }
      : null,
    metrics.pendingPayments.length > 0
      ? {
          label: `${metrics.pendingPayments.length} betalning${metrics.pendingPayments.length === 1 ? "" : "ar"} väntar`,
          description: "Kontrollera Swish eller utgående betalningslänkar.",
          to: "/app/bokningar" as const,
          icon: Clock3,
        }
      : null,
    failedMessages.length > 0
      ? {
          label: `${failedMessages.length} utskick misslyckades`,
          description: "Ett gästmeddelande behöver din uppmärksamhet.",
          to: "/app/bokningar" as const,
          icon: MailWarning,
        }
      : null,
    sourceErrors.length > 0
      ? {
          label: `${sourceErrors.length} kalenderkoppling${sourceErrors.length === 1 ? "" : "ar"} behöver kontrolleras`,
          description: "Synkningen mot en extern kanal behöver kontrolleras.",
          to: "/app/kallor" as const,
          icon: RefreshCw,
        }
      : null,
  ].filter(Boolean) as {
    label: string;
    description: string;
    to: "/app/bokningar" | "/app/kallor";
    icon: typeof AlertTriangle;
  }[];

  const todayLabel = propertyDateLabel(propertyDay(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const dailyLists = [
    {
      key: "arrivals",
      label: "Ankomster",
      bookings: metrics.arrivals,
      empty: "Inga ankomster idag.",
    },
    {
      key: "departures",
      label: "Avresor",
      bookings: metrics.departures,
      empty: "Inga avresor idag.",
    },
    {
      key: "inHouse",
      label: "Incheckade",
      bookings: metrics.inHouse,
      empty: "Inga gäster är markerade som incheckade just nu.",
    },
  ];
  const upcoming = metrics.confirmed.filter((booking) => booking.checkin_date >= metrics.today);

  return (
    <div className="space-y-6" data-private="true">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="font-display text-[32px] font-medium leading-tight sm:text-[38px]">
            Översikt
          </h1>
          <p className="mt-2 text-sm text-ink/65">
            {todayLabel} · {property.name}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/app/kalender" className="workspace-secondary">
            Öppna kalendern
          </Link>
          <Link to="/app/idag" className="workspace-primary workspace-primary-dark">
            Dagens bokningar
          </Link>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="workspace-secondary !px-3"
            aria-label="Uppdatera översikten"
          >
            <RefreshCw
              size={16}
              aria-hidden="true"
              className={loading ? "animate-spin" : undefined}
            />
          </button>
        </div>
      </header>

      {!property.booking_enabled && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-bg p-5">
          <div>
            <h2 className="!font-sans !text-sm !font-semibold">Bokningssidan är pausad</h2>
            <p className="mt-1 text-sm text-ink/65">
              Gör inställningarna klara innan du tar emot direktbokningar.
            </p>
          </div>
          <Link to="/app/startklart" className="workspace-secondary">
            Gör klart för bokning <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </section>
      )}

      {loading ? (
        <p role="status" className="workspace-card p-7 text-sm text-ink/65">
          Hämtar översikten…
        </p>
      ) : loadError ? (
        <section
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
        >
          <p>{loadError}</p>
          <button
            type="button"
            className="mt-3 min-h-11 font-semibold underline"
            onClick={() => void load()}
          >
            Försök igen
          </button>
        </section>
      ) : (
        <>
          {actionError && (
            <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
              {actionError}
            </p>
          )}
          <div className="workspace-kpi-grid">
            <Kpi
              label="Ankomster idag"
              value={String(metrics.arrivals.length)}
              sub={`${metrics.inHouse.length} vistelser markerade incheckade`}
            />
            <Kpi
              label="Avresor idag"
              value={String(metrics.departures.length)}
              sub="Se dagens bokningar och status"
            />
            <Kpi
              label="Beläggning · nästa 30 dagar"
              value={`${metrics.occupancy} %`}
              sub={`${units.filter((unit) => unit.active).length} aktiva boenden`}
              meter={metrics.occupancy}
            />
            <Kpi
              label="Betalt · vistelser inom 60 dagar"
              value={fmtKr(metrics.paidValue)}
              sub={`Varav tillval ${fmtKr(metrics.addonRevenue)}`}
            />
          </div>

          {alerts.length > 0 ? (
            <section aria-labelledby="workspace-attention">
              <h2
                id="workspace-attention"
                className="mb-3 !font-sans !text-xs !font-semibold !tracking-normal text-ink/65"
              >
                Behöver din uppmärksamhet
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {alerts.map((alert) => (
                  <Link
                    key={alert.label}
                    to={alert.to}
                    className="flex flex-col justify-between gap-4 rounded-xl border border-line bg-white p-4 transition hover:border-ink/40"
                  >
                    <div>
                      <p className="text-sm font-semibold">{alert.label}</p>
                      <p className="mt-1 text-xs leading-relaxed text-ink/65">
                        {alert.description}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-2 text-xs font-semibold">
                      Öppna <ArrowRight size={13} aria-hidden="true" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ) : (
            <p className="text-sm text-ink/65">Inga rapporterade problem i översikten.</p>
          )}

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(290px,0.8fr)]">
            <div className="min-w-0 space-y-5">
              <Tabs.Root defaultValue="arrivals" className="workspace-card workspace-day-card">
                <div className="workspace-card-heading">
                  <h2>Dagens bokningar</h2>
                  <Tabs.List className="workspace-tabs" aria-label="Dagens bokningar">
                    {dailyLists.map((list) => (
                      <Tabs.Trigger key={list.key} value={list.key} className="workspace-tab">
                        {list.label} <span className="ml-1">{list.bookings.length}</span>
                      </Tabs.Trigger>
                    ))}
                  </Tabs.List>
                </div>
                {dailyLists.map((list) => (
                  <Tabs.Content
                    key={list.key}
                    value={list.key}
                    className="px-4 pb-4 sm:px-5 sm:pb-5"
                  >
                    {list.bookings.length ? (
                      <div className="space-y-2.5">
                        {list.bookings.map((booking) => (
                          <div
                            key={booking.id}
                            className="rounded-xl border border-line bg-white p-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <Link
                                to="/app/bokningar"
                                search={{ booking: booking.id }}
                                className="min-w-0 flex-1 text-sm font-semibold underline-offset-4 hover:underline"
                              >
                                {booking.guest_name || "Bokning"}
                                <span className="mt-1 block text-xs font-normal text-ink/65">
                                  {booking.unit?.name ?? "Boende saknas"} · {booking.guests ?? "?"}{" "}
                                  gäster
                                </span>
                              </Link>
                              <PaymentStatus booking={booking} />
                            </div>
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                              <p className="text-xs text-ink/65">
                                {svDate(booking.checkin_date)}–{svDate(booking.checkout_date)}
                              </p>
                              <StayStatusControl
                                booking={booking}
                                today={metrics.today}
                                compact
                                onChanged={load}
                                onError={setActionError}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="workspace-empty rounded-xl bg-white">
                        <p>{list.empty}</p>
                        <Link to="/app/kalender" className="workspace-quiet-link mt-2">
                          Visa kalendern <ArrowRight size={13} aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </Tabs.Content>
                ))}
              </Tabs.Root>

              <section className="workspace-card">
                <div className="workspace-card-heading">
                  <h2>Kommande vistelser</h2>
                  <Link to="/app/bokningar" className="workspace-quiet-link">
                    Visa alla <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </div>
                {upcoming.length ? (
                  upcoming.slice(0, 6).map((booking) => (
                    <Link
                      key={booking.id}
                      to="/app/bokningar"
                      search={{ booking: booking.id }}
                      className="workspace-booking-row"
                    >
                      <span className="workspace-date" aria-hidden="true">
                        <span>{propertyDateLabel(booking.checkin_date, { month: "short" })}</span>
                        <strong>
                          {propertyDateLabel(booking.checkin_date, { day: "numeric" })}
                        </strong>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">
                          {booking.guest_name || "Bokning"}
                        </span>
                        <span className="mt-1 block text-xs leading-relaxed text-ink/65">
                          {booking.unit?.name ?? "Boende saknas"} · {svDate(booking.checkin_date)}–
                          {svDate(booking.checkout_date)}
                        </span>
                      </span>
                      <PaymentStatus booking={booking} />
                    </Link>
                  ))
                ) : (
                  <div className="workspace-empty">
                    <p>Inga kommande bokningar de närmaste 60 dagarna.</p>
                    <Link
                      to="/app/bokningar"
                      search={{ create: true }}
                      className="workspace-quiet-link mt-2"
                    >
                      Skapa en bokning <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </section>
            </div>

            <div className="space-y-5">
              <section className="workspace-card workspace-day-card">
                <div className="workspace-card-heading">
                  <h2>Städning & leveranser</h2>
                </div>
                <div className="px-5 pb-5">
                  <p className="text-sm leading-relaxed text-ink/65">
                    Se dagens städning och de tillval som ska levereras till gästerna.
                  </p>
                  <Link to="/app/arbete" className="workspace-secondary mt-4 w-full">
                    Öppna arbetslistan <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </section>
              <section className="workspace-card workspace-day-card">
                <div className="workspace-card-heading">
                  <h2>Boenden, priser & formulär</h2>
                </div>
                <div className="space-y-2 px-4 pb-4 sm:px-5 sm:pb-5">
                  <SetupLink
                    to="/app/installningar"
                    hash="boenden"
                    label="Boenden"
                    detail={`${units.filter((unit) => unit.active).length} aktiva boenden`}
                  />
                  <SetupLink
                    to="/app/prisregler"
                    label="Priser & datum"
                    detail="Prisregler och öppna datum"
                  />
                  <SetupLink
                    to="/app/installningar"
                    hash="bokningsformular"
                    label="Bokningsformulär"
                    detail="Fält, utseende och tillval"
                  />
                  <SetupLink to="/app/tillval" label="Tillval" detail="Det gästen kan lägga till" />
                </div>
              </section>
              <Link to="/app/inkorg" className="workspace-secondary w-full">
                Öppna inkorgen <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Kpi({
  label,
  value,
  sub,
  meter,
}: {
  label: string;
  value: string;
  sub: string;
  meter?: number;
}) {
  return (
    <div className="workspace-kpi">
      <p>{label}</p>
      <strong className="workspace-number">{value}</strong>
      {meter != null && (
        <div
          className="workspace-meter"
          role="meter"
          aria-label={label}
          aria-valuenow={meter}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span style={{ width: `${meter}%` }} />
        </div>
      )}
      <p className="mt-3">{sub}</p>
    </div>
  );
}
function PaymentStatus({ booking }: { booking: Booking }) {
  if (booking.payment_status === "paid")
    return <span className="workspace-status workspace-status-paid">Betald</span>;
  if (booking.payment_status === "pending")
    return <span className="workspace-status workspace-status-pending">Betalning väntar</span>;
  return null;
}
function SetupLink({
  to,
  hash,
  label,
  detail,
}: {
  to: "/app/installningar" | "/app/prisregler" | "/app/tillval";
  hash?: string;
  label: string;
  detail: string;
}) {
  return (
    <Link
      to={to}
      hash={hash}
      className="flex min-h-16 items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:border-ink/40"
    >
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        <span className="mt-1 block text-xs text-ink/65">{detail}</span>
      </span>
      <ArrowRight size={15} aria-hidden="true" />
    </Link>
  );
}
