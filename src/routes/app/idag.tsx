import { reviewCalendar } from "@/lib/ical-review";
import { NextArrival } from "@/components/app/NextArrival";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  DoorOpen,
  Mail,
  Phone,
  RefreshCw,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { guestPageUrl, supabase, useProperty, useSession, type Booking } from "@/lib/supabase";
import { bookingContactGaps, fetchAllRows } from "@/lib/operator-bookings";
import { propertyDay, propertyDateLabel, shiftPropertyDay } from "@/lib/property-dates";
import { STAY_STATUS } from "@/lib/booking-admin";
import { ContactActions } from "@/components/app/ContactActions";
import { StayStatusControl } from "@/components/app/StayStatusControl";
import { partyText } from "@/lib/booking-details";

export const Route = createFileRoute("/app/idag")({
  component: TodayPage,
});

type OpsBooking = Booking & {
  reported?: boolean;
  unit?: {
    name: string;
    max_guests?: number;
    door_code?: string | null;
    checkin_instructions?: string | null;
  } | null;
};

const EMPTY_BOOKINGS: OpsBooking[] = [];
const fmtKr = (n: number) => `${Math.round(n).toLocaleString("sv-SE")} kr`;
const dateLabel = (value: string) =>
  propertyDateLabel(value, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

function TodayPage() {
  const session = useSession();
  const { property } = useProperty(session);
  const propertyId = property?.id;
  const ownerId = session?.user.id;
  const scope = `${ownerId}:${propertyId}`;
  const request = useRef(0);
  const [snapshot, setSnapshot] = useState<{
    scope: string;
    status: "loading" | "ready" | "error";
    bookings: OpsBooking[];
    error: string | null;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const current = snapshot?.scope === scope ? snapshot : null;
  const bookings = current?.bookings ?? EMPTY_BOOKINGS;
  const loading = !current || current.status === "loading";
  const error = current?.error;

  const load = useCallback(async () => {
    if (!supabase || !propertyId || !ownerId) return;
    const generation = ++request.current;
    setActionError(null);
    setSnapshot({ scope, status: "loading", bookings: [], error: null });
    const client = supabase;
    const today = propertyDay();
    try {
      const data = await fetchAllRows<OpsBooking>((from, to) =>
        client
          .from("bookings")
          .select("*, unit:units(name,max_guests,door_code,checkin_instructions)", {
            count: "exact",
          })
          .eq("property_id", propertyId)
          .eq("status", "confirmed")
          .gte("checkout_date", shiftPropertyDay(today, -1))
          .lte("checkin_date", shiftPropertyDay(today, 3))
          .order("checkin_date")
          .order("id")
          .range(from, to),
      );
      const { visible } = await reviewCalendar(data, propertyId);
      let arrivals: string[] = [];
      let noticeError = false;
      if (visible.some((b) => b.checkin_date === today)) {
        try {
          const notices = await fetchAllRows<{ booking_id: string }>((from, to) =>
            client
              .from("guest_arrival_notices")
              .select("booking_id", { count: "exact" })
              .eq("property_id", propertyId)
              .eq("arrival_day", today)
              .order("booking_id")
              .range(from, to),
          );
          arrivals = notices.map((n) => n.booking_id);
        } catch {
          noticeError = true;
        }
      }
      if (generation === request.current) {
        if (noticeError) setActionError("Ankomstanmälningar kunde inte hämtas.");
        setSnapshot({
          scope,
          status: "ready",
          bookings: visible.map((b) => ({ ...b, reported: arrivals.includes(b.id) })),
          error: null,
        });
      }
    } catch {
      if (generation === request.current)
        setSnapshot({
          scope,
          status: "error",
          bookings: [],
          error: "Dagens bokningar kunde inte hämtas. Försök igen.",
        });
    }
  }, [propertyId, ownerId, scope]);

  useEffect(() => {
    void load();
    return () => {
      request.current += 1;
    };
  }, [load]);

  const board = useMemo(() => {
    const today = propertyDay();
    const tomorrow = shiftPropertyDay(today, 1);
    const arrivals = bookings.filter((b) => b.checkin_date === today);
    const departures = bookings.filter((b) => b.checkout_date === today);
    const tomorrowArrivals = bookings.filter((b) => b.checkin_date === tomorrow);
    const inHouse = bookings.filter(
      (b) =>
        b.checkin_date <= today &&
        b.checkout_date > today &&
        b.stay_status !== "checked_out" &&
        b.stay_status !== "no_show",
    );
    const attention = bookings.filter((b) => {
      const missing = bookingContactGaps(b, property?.booking_form);
      return (
        (b.checkin_date === today || b.checkin_date === tomorrow) &&
        (b.payment_status === "pending" || missing.email || missing.phone)
      );
    });
    const pendingValue = attention
      .filter((b) => b.payment_status === "pending")
      .reduce((sum, b) => sum + (b.payment_amount ?? 0), 0);
    return {
      today,
      tomorrow,
      arrivals,
      departures,
      tomorrowArrivals,
      inHouse,
      attention,
      pendingValue,
    };
  }, [bookings, property?.booking_form]);

  if (!property) return null;

  const todayLong = propertyDateLabel(propertyDay(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="space-y-6" data-private="true">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="font-display text-[32px] font-medium leading-tight sm:text-[38px]">
            Idag
          </h1>
          <p className="mt-2 text-sm text-ink/65">
            {todayLong} · {property.name}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/app/arbete" className="workspace-primary workspace-primary-dark">
            Städning & leveranser
          </Link>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="workspace-secondary"
          >
            <RefreshCw
              size={15}
              aria-hidden="true"
              className={loading ? "animate-spin" : undefined}
            />{" "}
            Uppdatera
          </button>
        </div>
      </header>
      {current?.status === "ready" && <NextArrival propertyId={property.id} />}
      {actionError && current?.status === "ready" && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          {actionError}
        </p>
      )}
      {error && (
        <section
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
        >
          <p>{error}</p>
          <button
            type="button"
            className="mt-2 min-h-11 font-semibold underline"
            onClick={() => void load()}
          >
            Försök igen
          </button>
        </section>
      )}
      {loading ? (
        <p role="status" className="workspace-card p-7 text-sm text-ink/65">
          Hämtar dagens bokningar…
        </p>
      ) : (
        !error && (
          <>
            <div className="workspace-kpi-grid">
              <Stat
                label="Ankomster idag"
                value={board.arrivals.length}
                sub={`${board.tomorrowArrivals.length} imorgon`}
              />
              <Stat
                label="Avresor idag"
                value={board.departures.length}
                sub="Utcheckningar och städning"
              />
              <Stat
                label="Pågående vistelser"
                value={board.inHouse.length}
                sub="Enligt datum och ankomststatus"
              />
              <Stat
                label="Behöver åtgärdas"
                value={board.attention.length}
                sub={
                  board.pendingValue
                    ? `${fmtKr(board.pendingValue)} väntar på betalning`
                    : "Ankomster idag och imorgon"
                }
                attention={board.attention.length > 0}
              />
            </div>
            {board.attention.length > 0 ? (
              <section aria-labelledby="today-attention">
                <h2 id="today-attention" className="mb-3 !font-sans !text-sm !font-semibold">
                  Börja här
                </h2>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {board.attention.map((booking) => {
                    const missing = bookingContactGaps(booking, property.booking_form);
                    return (
                      <Link
                        key={booking.id}
                        to="/app/bokningar"
                        search={{ booking: booking.id }}
                        className="rounded-xl border border-line bg-white p-4 hover:border-ink/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold">{booking.guest_name || "Bokning"}</p>
                          <span className="text-xs text-ink/65">
                            {dateLabel(booking.checkin_date)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink/65">
                          {booking.unit?.name ?? "Boende saknas"}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {booking.payment_status === "pending" && (
                            <Tag
                              text={
                                booking.payment_amount
                                  ? `${fmtKr(booking.payment_amount)} väntar på betalning`
                                  : "Betalning väntar"
                              }
                            />
                          )}
                          {missing.email && <Tag text="Saknar e-post" />}
                          {missing.phone && <Tag text="Saknar mobil" />}
                        </div>
                        <span className="mt-4 inline-flex min-h-8 items-center gap-2 text-xs font-semibold">
                          Öppna bokningen <ArrowRight size={13} aria-hidden="true" />
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            ) : (
              <p className="text-sm text-ink/65">
                Inga väntande betalningar eller saknade obligatoriska kontaktuppgifter för ankomster
                idag och imorgon.
              </p>
            )}
            <div className="grid items-start gap-5 xl:grid-cols-2">
              <StayList
                title="Ankommer idag"
                bookings={board.arrivals}
                empty="Inga ankomster idag."
                today={board.today}
                propertyName={property.name}
                onChanged={load}
                onError={setActionError}
              />
              <StayList
                title="Åker idag"
                bookings={board.departures}
                empty="Inga avresor idag."
                departure
                today={board.today}
                propertyName={property.name}
                onChanged={load}
                onError={setActionError}
              />
            </div>
            <StayList
              title="Morgondagens ankomster"
              bookings={board.tomorrowArrivals}
              empty="Inga ankomster imorgon."
              today={board.today}
              propertyName={property.name}
              onChanged={load}
              onError={setActionError}
            />
          </>
        )
      )}
    </div>
  );
}

type RowActions = {
  today: string;
  propertyName: string;
  onChanged: () => void;
  onError: (message: string | null) => void;
};

function StayList({
  title,
  bookings,
  empty,
  departure = false,
  ...actions
}: {
  title: string;
  bookings: OpsBooking[];
  empty: string;
  departure?: boolean;
} & RowActions) {
  return (
    <section className="workspace-card workspace-day-card">
      <div className="workspace-card-heading">
        <h2>{title}</h2>
        <span className="text-xs text-ink/65">{bookings.length} bokningar</span>
      </div>
      <div className="space-y-3 px-4 pb-4 sm:px-5 sm:pb-5">
        {bookings.length ? (
          bookings.map((booking) => (
            <BookingRow key={booking.id} booking={booking} departure={departure} {...actions} />
          ))
        ) : (
          <div className="workspace-empty rounded-xl bg-white">
            <p>{empty}</p>
            <Link to="/app/kalender" className="workspace-quiet-link mt-2">
              Visa kalendern <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

function BookingRow({
  booking,
  departure = false,
  today,
  propertyName,
  onChanged,
  onError,
}: { booking: OpsBooking; departure?: boolean } & RowActions) {
  return (
    <article className="rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <Link
            to="/app/bokningar"
            search={{ booking: booking.id }}
            className="text-sm font-semibold underline-offset-4 hover:underline"
          >
            {booking.guest_name || "Bokning"}
          </Link>
          <p className="mt-1 text-xs leading-relaxed text-ink/65">
            {booking.unit?.name ?? "Boende saknas"} · {partyText(booking)}
          </p>
          <p className="mt-1 text-xs text-ink/65">
            {departure
              ? `Avresa ${dateLabel(booking.checkout_date)}`
              : `Ankomst ${dateLabel(booking.checkin_date)}`}
          </p>
        </div>
        <span className="workspace-status">{STAY_STATUS[booking.stay_status ?? "expected"]}</span>
      </div>
      {booking.reported && booking.stay_status === "expected" && (
        <p role="status" className="mt-3 text-sm font-medium text-[#24523d]">
          Gästen har anmält sin ankomst. Bekräfta incheckningen när allt är klart.
        </p>
      )}
      {booking.payment_status === "pending" && (
        <p className="mt-3">
          <span className="workspace-status workspace-status-pending">Betalning väntar</span>
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <StayStatusControl
          booking={booking}
          today={today}
          compact
          onChanged={onChanged}
          onError={onError}
        />
        {(booking.guest_phone || booking.guest_email) && (
          <ContactActions
            phone={booking.guest_phone}
            email={booking.guest_email}
            emailSubject={`Din bokning hos ${propertyName}`}
          />
        )}
        <a
          href={guestPageUrl(booking.guest_token)}
          target="_blank"
          rel="noreferrer"
          className="workspace-quiet-link ml-auto"
          aria-label={`Öppna gästsidan för ${booking.guest_name || "bokningen"}`}
        >
          Gästsida <ArrowRight size={13} aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}
function Stat({
  label,
  value,
  sub,
  attention = false,
}: {
  label: string;
  value: number;
  sub: string;
  attention?: boolean;
}) {
  return (
    <div className={`workspace-kpi ${attention ? "!bg-[#fff8e6]" : ""}`}>
      <p>{label}</p>
      <strong className="workspace-number">{value}</strong>
      <p className="mt-3">{sub}</p>
    </div>
  );
}
function Tag({ text }: { text: string }) {
  return <span className="workspace-status workspace-status-pending">{text}</span>;
}
