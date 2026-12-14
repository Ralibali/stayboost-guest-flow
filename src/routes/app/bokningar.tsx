import { reviewCalendar } from "@/lib/ical-review";
import { AdminDateInput } from "@/components/app/AdminDateInput";
import { BookingEditor } from "@/components/app/BookingEditor";
import { ImportedPaymentPanel } from "@/components/app/ImportedPaymentPanel";
import { RefundForm } from "@/components/app/RefundForm";
import { SirvoyCalendarPanel } from "@/components/app/SirvoyCalendarPanel";
import {
  formatSirvoyDecimal,
  isSirvoyCalendarBooking,
  matchingSirvoyValues,
  type SirvoyCalendarValues,
} from "@/lib/sirvoy-calendar";
import { AdminHistory } from "@/components/app/AdminHistory";
import { ContactActions } from "@/components/app/ContactActions";
import { StayStatusControl } from "@/components/app/StayStatusControl";
import {
  bookingGroups,
  guestLinkMessage,
  mailHref,
  partyText,
  paymentLabel,
  paymentSummary,
  priceBreakdown,
  smsHref,
  stayMoment,
  swishReminder,
} from "@/lib/booking-details";
import {
  STAY_STATUS,
  bookingAdminError,
  isCalendarDate,
  validateBookingDraft,
} from "@/lib/booking-admin";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  bookingContactGaps,
  bookingConflicts,
  bookingsNeedingAttention,
  fetchAllRows,
} from "@/lib/operator-bookings";
import { PROPERTY_TIME_ZONE, propertyDay, propertyDateLabel } from "@/lib/property-dates";
import { createFileRoute } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Ban,
  CalendarClock,
  Check,
  ChevronDown,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Mail,
  MessageSquare,
  Pencil,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Smartphone,
} from "lucide-react";
import { BookingLookup } from "@/components/app/AppShell";
import { useContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  guestPageUrl,
  supabase,
  useProperty,
  useSession,
  TRIGGER_LABELS,
  type Booking,
  type ScheduledMessage,
  type Unit,
} from "@/lib/supabase";
import {
  bookingsToCsv,
  csvFilename,
  emptyFilters,
  filterBookings,
  type BookingFilters,
} from "@/lib/booking-filters";

type BookingPageSearch = {
  booking?: string;
  create?: boolean;
  unitId?: string;
  checkin?: string;
  checkout?: string;
};
export const Route = createFileRoute("/app/bokningar")({
  validateSearch: (search: Record<string, unknown>): BookingPageSearch => ({
    booking: typeof search.booking === "string" ? search.booking : undefined,
    create: search.create === true || search.create === "true" ? true : undefined,
    unitId: typeof search.unitId === "string" ? search.unitId : undefined,
    checkin:
      typeof search.checkin === "string" && isCalendarDate(search.checkin)
        ? search.checkin
        : undefined,
    checkout:
      typeof search.checkout === "string" && isCalendarDate(search.checkout)
        ? search.checkout
        : undefined,
  }),
  component: BookingsPage,
});

const svDate = (iso: string) => propertyDateLabel(iso, { day: "numeric", month: "short" });
const fmtKr = (n: number) => `${Math.round(n).toLocaleString("sv-SE")} kr`;

type PaymentAction =
  | "cancel_booking"
  | "mark_swish_paid"
  | "request_swish_refund"
  | "confirm_swish_refunded";

async function invokePaymentAction(
  bookingId: string,
  action: PaymentAction,
  amount: number | null = null,
) {
  if (!supabase) return { error: "Supabase är inte konfigurerat." };
  const { data, error } = await supabase.functions.invoke("payment-action", {
    body: { bookingId, action, ...(amount === null ? {} : { amount }) },
  });
  const payload = data as { error?: string } | null;
  return { error: payload?.error ?? error?.message ?? null };
}

async function invokeStripeRefund(bookingId: string, amount: number | null = null) {
  if (!supabase) return { error: "Supabase är inte konfigurerat." };
  const { data, error } = await supabase.functions.invoke("stripe-refund", {
    body: { bookingId, ...(amount === null ? {} : { amount }) },
  });
  const payload = data as { detail?: string; error?: string } | null;
  return { error: payload?.detail ?? payload?.error ?? error?.message ?? null };
}

type View = "upcoming" | "attention" | "history";

function BookingsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const session = useSession();
  const { property, units } = useProperty(session);
  const [candidates, setCandidates] = useState<(Booking & { marked: boolean })[]>([]);
  const [markBusy, setMarkBusy] = useState(false);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [sourceValues, setSourceValues] = useState<Record<string, SirvoyCalendarValues>>({});
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<BookingFilters>(emptyFilters);
  const [view, setView] = useState<View>("upcoming");
  const [expanded, setExpanded] = useState<string | null>(search.booking ?? null);
  const [modalOpen, setModalOpen] = useState(Boolean(search.create));
  const [copied, setCopied] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [historyLimit, setHistoryLimit] = useState(80);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const generation = useRef(0);
  const propertyId = property?.id;

  const updateFilter = <K extends keyof BookingFilters>(k: K, v: BookingFilters[K]) =>
    setFilters((f) => ({ ...f, [k]: v }));
  const activeFilterCount =
    (filters.search ? 1 : 0) +
    (filters.unitId !== "alla" ? 1 : 0) +
    (filters.status !== "all" ? 1 : 0) +
    (filters.source !== "all" ? 1 : 0) +
    (filters.payment !== "all" ? 1 : 0) +
    (filters.from ? 1 : 0) +
    (filters.to ? 1 : 0);

  const load = useCallback(async () => {
    if (!supabase || !propertyId) return;
    const client = supabase;
    const ticket = ++generation.current;
    setLoading(true);
    setPageError(null);
    setSourceValues({});
    setCandidates([]);
    try {
      const data = await fetchAllRows<Booking>((from, to) =>
        client
          .from("bookings")
          .select("*, unit:units(name,max_guests)", { count: "exact" })
          .eq("property_id", propertyId)
          .order("checkin_date")
          .order("id")
          .range(from, to),
      );
      const checked = await reviewCalendar(data, propertyId);
      if (ticket !== generation.current) return;
      setBookings(checked.visible);
      setCandidates(checked.review);
      if (checked.failed)
        setPageError("Dubblettgranskningen kunde inte hämtas. Alla poster visas.");
      if (data.some(isSirvoyCalendarBooking)) {
        try {
          const values = await fetchAllRows<SirvoyCalendarValues>((from, to) =>
            client
              .from("sirvoy_calendar_documentary_values")
              .select("*", { count: "exact" })
              .eq("property_id", propertyId)
              .order("booking_id")
              .range(from, to),
          );
          if (ticket === generation.current)
            setSourceValues(Object.fromEntries(values.map((value) => [value.booking_id, value])));
        } catch {
          // The permanent booking markers keep controls closed even if the source read fails.
          if (ticket === generation.current) setSourceValues({});
        }
      }
    } catch (failure) {
      if (ticket === generation.current)
        setPageError(failure instanceof Error ? failure.message : "Bokningarna kunde inte hämtas.");
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }, [propertyId]);

  useEffect(() => {
    const currentGeneration = generation;
    void load();
    return () => {
      currentGeneration.current++;
    };
  }, [load]);

  async function reviewOne(b: Booking & { marked: boolean }) {
    if (!supabase || !propertyId || markBusy || b.property_id !== propertyId) return;
    const label =
      (b.unit?.name ?? "Boende") + " · " + svDate(b.checkin_date) + " – " + svDate(b.checkout_date);
    if (
      !window.confirm(
        label +
          "\n" +
          (b.marked
            ? "Visa posten som en egen bokning igen?"
            : "Har du kontrollerat att detta är en dubblett? Posten döljs i planeringen. Datumen förblir upptagna och inget skickas till gästen."),
      )
    )
      return;
    const ticket = generation.current;
    setMarkBusy(true);
    try {
      const table = supabase.from("ical_duplicate_marks");
      const result = b.marked
        ? await table
            .delete()
            .eq("booking_id", b.id)
            .eq("property_id", propertyId)
            .select("booking_id")
            .single()
        : await table
            .insert({ booking_id: b.id, property_id: propertyId })
            .select("booking_id")
            .single();
      if (result.error) throw result.error;
      if (ticket === generation.current) await load();
    } catch {
      if (ticket === generation.current)
        setPageError(
          "Markeringen kunde inte sparas. Uppdatera bokningslistan och kontrollera källan igen.",
        );
    } finally {
      setMarkBusy(false);
    }
  }
  const lookup = useContext(BookingLookup);
  const today = propertyDay();
  useEffect(() => {
    if (!lookup.query || loading) return;
    const next = { ...emptyFilters, search: lookup.query };
    setFilters(next);
    const matches = filterBookings(bookings, next);
    setView(
      matches.some((b) => b.status === "confirmed" && b.checkout_date >= today)
        ? "upcoming"
        : "history",
    );
    setHistoryLimit(80);
    lookup.clear();
  }, [lookup, loading, bookings, today]);
  const filtered = useMemo(() => filterBookings(bookings, filters), [bookings, filters]);
  const upcoming = useMemo(
    () => filtered.filter((b) => b.status === "confirmed" && b.checkout_date >= today),
    [filtered, today],
  );
  const past = useMemo(
    () =>
      filtered
        .filter((b) => !(b.status === "confirmed" && b.checkout_date >= today))
        .slice()
        .reverse(),
    [filtered, today],
  );

  const conflictIds = useMemo(() => bookingConflicts(bookings), [bookings]);

  const attention = useMemo(
    () => bookingsNeedingAttention(filtered, today, conflictIds, property?.booking_form),
    [filtered, today, conflictIds, property?.booking_form],
  );
  // A link to one booking (from the glamping site's admin, an e-mail or the
  // Today page) opens it once. Later reloads, e.g. after a check-in, leave
  // whatever the owner has opened since alone.
  const openedLink = useRef<string | null>(null);
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);
  useEffect(() => {
    if (!search.booking || loading || openedLink.current === search.booking) return;
    const booking = bookings.find((item) => item.id === search.booking);
    if (!booking) return;
    openedLink.current = booking.id;
    setScrollTarget(booking.id);
    setExpanded(booking.id);
    if (booking.status !== "confirmed" || booking.checkout_date < today) {
      setView("history");
      const index = past.findIndex((item) => item.id === booking.id);
      if (index >= 0) setHistoryLimit((limit) => Math.max(limit, index + 1));
    } else setView("upcoming");
  }, [search.booking, bookings, loading, today, past]);
  useEffect(() => {
    if (!scrollTarget || expanded !== scrollTarget) return;
    document.getElementById(`bokning-${scrollTarget}`)?.scrollIntoView({ block: "start" });
    setScrollTarget(null);
  }, [scrollTarget, expanded, view, historyLimit]);
  useEffect(() => {
    if (search.create) setModalOpen(true);
  }, [search.create, search.unitId, search.checkin, search.checkout]);

  const closeNewBooking = () => {
    setModalOpen(false);
    if (search.create)
      void navigate({ search: search.booking ? { booking: search.booking } : {}, replace: true });
  };

  const paidUpcoming = upcoming
    .filter((b) => !isSirvoyCalendarBooking(b) && b.payment_status === "paid")
    .reduce((sum, b) => sum + (b.payment_amount ?? 0), 0);
  const arrivingToday = upcoming.filter((b) => b.checkin_date === today).length;

  const exportCsv = () => {
    const csv = "\ufeff" + bookingsToCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = csvFilename();
    a.click();
    URL.revokeObjectURL(url);
  };

  const cancel = async (booking: Booking) => {
    if (["ical", "sirvoy", "channex"].includes(booking.source)) {
      setPageError("Avboka i ursprungskanalen. Bokningen uppdateras här vid nästa synkning.");
      return;
    }
    if (
      !window.confirm(
        `Avboka ${booking.guest_name ?? "bokningen"} ${svDate(booking.checkin_date)}–${svDate(booking.checkout_date)}? Bokningen avbokas och nätterna frigörs.`,
      )
    )
      return;
    const result = await invokePaymentAction(booking.id, "cancel_booking");
    if (result.error) setPageError(result.error);
    else load();
  };

  const copyLink = async (booking: Booking) => {
    try {
      await navigator.clipboard.writeText(guestPageUrl(booking.guest_token));
      setCopied(booking.id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      setPageError("Gästlänken kunde inte kopieras. Öppna gästsidan och kopiera adressen där.");
    }
  };

  if (!property) return null;

  const visible = view === "attention" ? attention : upcoming;
  const card = (booking: Booking) => (
    <BookingCard
      key={booking.id}
      booking={booking}
      contactGaps={bookingContactGaps(booking, property.booking_form)}
      sourceValues={sourceValues[booking.id]}
      units={units}
      maxStay={property.max_stay ?? 30}
      today={today}
      propertyName={property.name}
      swishNumber={property.swish_number}
      conflicting={conflictIds.has(booking.id)}
      expanded={expanded === booking.id}
      onToggle={() => setExpanded(expanded === booking.id ? null : booking.id)}
      onCancel={() => cancel(booking)}
      onCopy={() => copyLink(booking)}
      copied={copied === booking.id}
      onChanged={load}
      onError={setPageError}
    />
  );
  const filterControls = (
    <>
      <select
        value={filters.unitId}
        onChange={(e) => updateFilter("unitId", e.target.value)}
        className="inp !w-auto !shrink-0 !rounded-xl !border-black/[0.08] !bg-[#fafbf9] !text-[13px]"
        aria-label="Filtrera på boende"
      >
        <option value="alla">Alla boenden</option>
        {units.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </select>
      <select
        value={filters.source}
        onChange={(e) => updateFilter("source", e.target.value as BookingFilters["source"])}
        className="inp !w-auto !shrink-0 !rounded-xl !border-black/[0.08] !bg-[#fafbf9] !text-[13px]"
        aria-label="Filtrera på källa"
      >
        <option value="all">Alla källor</option>
        <option value="direct">Direkt</option>
        <option value="sirvoy">Sirvoy</option>
        <option value="channex">Bokningskanaler</option>
        <option value="ical">iCal</option>
        <option value="manual">Manuell</option>
      </select>
      <select
        value={filters.payment}
        onChange={(e) => updateFilter("payment", e.target.value as BookingFilters["payment"])}
        className="inp !w-auto !shrink-0 !rounded-xl !border-black/[0.08] !bg-[#fafbf9] !text-[13px]"
        aria-label="Filtrera på betalning"
      >
        <option value="all">Alla betalningar</option>
        <option value="none">Ingen betalning</option>
        <option value="pending">Väntar</option>
        <option value="paid">Betald</option>
        <option value="refund_pending">Återbetalning krävs</option>
        <option value="refunded">Återbetald</option>
        <option value="expired">Utgången</option>
      </select>
      <span className="inline-flex items-center gap-2">
        <AdminDateInput
          type="date"
          value={filters.from}
          onChange={(e) => updateFilter("from", e.target.value)}
          className="inp !w-auto !rounded-xl !border-black/[0.08] !bg-[#fafbf9] !text-[13px]"
          aria-label="Från datum"
        />
        <span className="text-[12px] text-[color:var(--ink)]/35">till</span>
        <AdminDateInput
          type="date"
          value={filters.to}
          onChange={(e) => updateFilter("to", e.target.value)}
          className="inp !w-auto !rounded-xl !border-black/[0.08] !bg-[#fafbf9] !text-[13px]"
          aria-label="Till datum"
        />
      </span>
    </>
  );
  const extraFilters =
    activeFilterCount - (filters.search ? 1 : 0) > 0
      ? activeFilterCount - (filters.search ? 1 : 0)
      : 0;

  return (
    <div className="space-y-4 sm:space-y-5" data-private="true">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="hidden text-[10px] font-bold uppercase tracking-[0.16em] text-[#2d684c]/60 sm:block">
            Drift & gäster
          </p>
          <h1 className="font-[Fraunces] text-[30px] font-semibold leading-tight text-[#173c2b] sm:mt-1.5 sm:text-[38px]">
            Bokningar
          </h1>
          <p className="mt-1 hidden text-[12px] text-[color:var(--ink)]/45 sm:block">
            Ankomster, betalningar, kontakt och utskick för varje bokning.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            onClick={exportCsv}
            disabled={filtered.length === 0 || loading || Boolean(pageError)}
            aria-label="Exportera bokningarna som CSV"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-black/[0.09] bg-white px-3.5 text-[12px] font-bold text-[color:var(--ink)]/60 shadow-sm transition hover:border-black/20 disabled:opacity-35"
          >
            <Download size={15} /> <span className="hidden sm:inline">Exportera</span>
          </button>
        </div>
      </div>

      <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-3 sm:overflow-visible sm:px-0 lg:grid-cols-4">
        <SummaryCard label="Kommande" value={String(upcoming.length)} sub="bekräftade vistelser" />
        <SummaryCard label="Ankommer idag" value={String(arrivingToday)} sub="gäster att ta emot" />
        <SummaryCard
          label="Behöver åtgärd"
          value={String(attention.length)}
          sub="kontakt, betalning eller krock"
          warn={attention.length > 0}
        />
        <SummaryCard
          label="Betalt framåt"
          value={fmtKr(paidUpcoming)}
          sub="registrerat bokningsvärde"
        />
      </div>

      <section className="lg:sticky lg:top-[61px] lg:z-20 rounded-[22px] border border-black/[0.07] bg-white p-3 shadow-[0_7px_26px_rgba(25,40,31,0.04)] sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="inline-flex w-full shrink-0 rounded-xl bg-[#f1f3ef] p-1 lg:w-auto">
            <ViewButton
              active={view === "upcoming"}
              onClick={() => setView("upcoming")}
              label={`Kommande ${upcoming.length}`}
            />
            <ViewButton
              active={view === "attention"}
              onClick={() => setView("attention")}
              label={`Åtgärda ${attention.length}`}
              warn={attention.length > 0}
            />
            <ViewButton
              active={view === "history"}
              onClick={() => setView("history")}
              label={`Historik ${past.length}`}
            />
          </div>

          <div className="flex min-w-0 flex-1 gap-2">
            <label className="relative min-w-0 flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[color:var(--ink)]/35"
              />
              <input
                type="search"
                value={filters.search}
                onChange={(e) => updateFilter("search", e.target.value)}
                placeholder="Sök namn, mobil, e-post eller bokningsnr"
                className="inp !rounded-xl !border-black/[0.08] !bg-[#fafbf9] !pl-9 !text-[16px] sm:!text-[13px]"
                aria-label="Sök i bokningar"
              />
            </label>
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-black/[0.08] bg-[#fafbf9] px-3 text-[13px] font-bold text-[color:var(--ink)]/60 xl:hidden"
            >
              <SlidersHorizontal size={15} />
              <span className="hidden sm:inline">Filter</span>
              {extraFilters > 0 ? (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#173c2b] px-1 text-[10px] text-white">
                  {extraFilters}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        <div className="mt-3 hidden flex-wrap items-center gap-2 border-t border-black/[0.055] pt-3 xl:flex">
          {filterControls}
        </div>

        {filtersOpen ? (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-black/[0.055] pt-3 xl:hidden">
            {filterControls}
          </div>
        ) : null}

        {activeFilterCount > 0 && (
          <div className="mt-3 flex items-center border-t border-black/[0.055] pt-3">
            <span className="text-[12px] text-[color:var(--ink)]/50">
              {filtered.length} {filtered.length === 1 ? "bokning matchar" : "bokningar matchar"}
            </span>
            <button
              onClick={() => setFilters(emptyFilters)}
              className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[12px] font-bold text-[color:var(--ink)]/50 hover:bg-[#f1f3ef] hover:text-[color:var(--ink)]/75"
            >
              <RotateCcw size={13} /> Rensa filter ({activeFilterCount})
            </button>
          </div>
        )}
      </section>

      {pageError && (
        <p
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium text-red-700"
        >
          {pageError}
        </p>
      )}

      {candidates.length > 0 && (
        <details className="rounded-2xl border border-line bg-white p-4 text-sm">
          <summary className="cursor-pointer font-semibold">
            Granska importerade kalenderposter · {candidates.filter((b) => !b.marked).length} kvar
            av {candidates.length}
          </summary>
          <p className="my-3 max-w-2xl leading-relaxed">
            De här posterna saknades i flera hämtningar före arkiveringen. För varje post finns en
            annan post kvar i samma kalender med exakt samma boende och datum. Kontrollera mot
            underlaget innan du markerar en dubblett. Du kan ångra markeringen här.
          </p>
          {candidates.map((b) => (
            <div
              key={b.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3"
            >
              <div>
                <strong>
                  {b.unit?.name} · {svDate(b.checkin_date)} – {svDate(b.checkout_date)}
                </strong>
                <p className="mt-1 text-xs">
                  Post {b.id.slice(0, 8)} · Saknades {b.ical_missing_count} gånger{" "}
                  {b.marked ? "· Dold som dubblett" : ""}
                </p>
              </div>
              <button
                type="button"
                className="workspace-secondary min-h-11"
                disabled={markBusy}
                onClick={() => void reviewOne(b)}
              >
                {b.marked ? "Ångra markering" : "Markera som dubblett"}
              </button>
            </div>
          ))}
        </details>
      )}
      {conflictIds.size > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-[13px] text-red-800">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" />
          <span>
            <strong>{conflictIds.size} bokningsposter överlappar.</strong> Jämför gäster, datum och
            bokningsreferenser. En kalenderpost kan vara en spärr och sakna gästuppgifter. Låt
            datumen vara upptagna tills du vet vilken post som gäller.
          </span>
        </div>
      )}

      {loading ? (
        <div className="rounded-[22px] border border-black/[0.06] bg-white py-16 text-center text-[13px] text-[color:var(--ink)]/40">
          Laddar bokningar…
        </div>
      ) : view === "history" ? (
        past.length === 0 ? (
          <EmptyState text="Ingen historik matchar filtren." />
        ) : (
          <div className="space-y-2">
            {past.slice(0, historyLimit).map(card)}
            {past.length > historyLimit && (
              <button
                onClick={() => setHistoryLimit((limit) => limit + 80)}
                className="min-h-11 w-full rounded-xl border bg-white p-3 text-sm font-semibold"
              >
                Visa fler ({past.length - historyLimit} återstår)
              </button>
            )}
          </div>
        )
      ) : visible.length === 0 ? (
        <EmptyState
          text={
            view === "attention"
              ? "Snyggt — inget behöver åtgärdas just nu."
              : "Inga kommande bokningar matchar filtren."
          }
        />
      ) : view === "attention" ? (
        <div className="space-y-2.5">{visible.map(card)}</div>
      ) : (
        <div className="space-y-5">
          {bookingGroups(visible, today).map((group) => (
            <section key={group.key} aria-label={group.label}>
              <h2 className="mb-2 flex items-center gap-2 px-1 font-sans text-[12px] font-bold uppercase tracking-[0.12em] text-[color:var(--ink)]/45">
                {group.label}{" "}
                <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] tracking-normal">
                  {group.bookings.length}
                </span>
              </h2>
              <div className="space-y-2.5">{group.bookings.map(card)}</div>
            </section>
          ))}
        </div>
      )}

      {modalOpen && (
        <ManualBookingModal
          propertyId={property.id}
          maxStay={property.max_stay ?? 30}
          initialUnitId={search.unitId}
          initialCheckin={search.checkin}
          initialCheckout={search.checkout}
          units={units.filter((u) => u.active)}
          bookings={bookings}
          onClose={closeNewBooking}
          onCreated={() => {
            closeNewBooking();
            load();
          }}
        />
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  sub,
  warn = false,
}: {
  label: string;
  value: string;
  sub: string;
  warn?: boolean;
}) {
  return (
    <div
      className={`min-w-[138px] shrink-0 rounded-[18px] border bg-white px-3.5 py-3 shadow-[0_5px_18px_rgba(25,40,31,0.035)] sm:min-w-0 sm:p-4 ${warn ? "border-amber-200" : "border-black/[0.06]"}`}
    >
      <p
        className={`text-[10px] font-bold uppercase tracking-[0.13em] ${warn ? "text-amber-700" : "text-[color:var(--ink)]/40"}`}
      >
        {label}
      </p>
      <p
        className={`mt-1.5 whitespace-nowrap font-[Fraunces] text-[22px] font-semibold leading-none sm:mt-2 sm:text-[25px] ${warn ? "text-amber-900" : "text-[#173c2b]"}`}
      >
        {value}
      </p>
      <p className="mt-1.5 hidden text-[11px] text-[color:var(--ink)]/40 sm:block">{sub}</p>
    </div>
  );
}

function ViewButton({
  active,
  onClick,
  label,
  warn = false,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  warn?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 text-[12px] font-bold transition xl:flex-none ${
        active
          ? "bg-white text-[#173c2b] shadow-sm"
          : warn
            ? "text-amber-700 hover:text-amber-900"
            : "text-[color:var(--ink)]/45 hover:text-[color:var(--ink)]/70"
      }`}
    >
      {label}
    </button>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-[22px] border border-dashed border-black/[0.11] bg-white/70 px-6 py-14 text-center">
      <CalendarClock className="mx-auto text-[#2d684c]/25" size={28} />
      <p className="mt-3 text-[13px] font-semibold text-[color:var(--ink)]/45">{text}</p>
    </div>
  );
}

function BookingCard({
  booking: b,
  contactGaps,
  sourceValues,
  units,
  maxStay,
  today,
  propertyName,
  swishNumber,
  conflicting,
  expanded,
  onToggle,
  onCancel,
  onCopy,
  copied,
  onChanged,
  onError,
}: {
  booking: Booking;
  contactGaps: { email: boolean; phone: boolean };
  sourceValues?: SirvoyCalendarValues;
  units: Unit[];
  maxStay: number;
  today: string;
  propertyName: string;
  swishNumber: string | null;
  conflicting: boolean;
  expanded: boolean;
  onToggle: () => void;
  onCancel: () => void;
  onCopy: () => void;
  copied: boolean;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const [messages, setMessages] = useState<ScheduledMessage[] | null>(null);
  const [messagesError, setMessagesError] = useState("");
  const [editing, setEditing] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [refunding, setRefunding] = useState<"stripe" | "swish" | null>(null);
  const paymentLock = useRef(false);
  // The amount a refund returns: a stored part of the payment, or all of it.
  const refundAmount = b.payment_refund_amount ?? b.payment_amount;
  const external = ["ical", "sirvoy", "channex"].includes(b.source);
  const sourceCalendar = isSirvoyCalendarBooking(b);
  const documentary = matchingSirvoyValues(b, sourceValues);

  useEffect(() => {
    if (!expanded || !supabase) return;
    let active = true;
    setMessagesError("");
    supabase
      .from("scheduled_messages")
      .select(
        "id, booking_id, channel, send_at, status, error, template:message_templates(trigger_type)",
      )
      .eq("booking_id", b.id)
      .order("send_at")
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setMessagesError("Meddelandekön kunde inte hämtas.");
        else setMessages((data as unknown as ScheduledMessage[]) ?? []);
      });
    return () => {
      active = false;
    };
  }, [expanded, b.id, b.updated_at]);

  const runPaymentAction = async (action: PaymentAction, amount: number | null = null) => {
    if (paymentLock.current || sourceCalendar) return;
    paymentLock.current = true;
    setPaymentBusy(true);
    onError(null);
    try {
      const result = await invokePaymentAction(b.id, action, amount);
      if (result.error) onError(result.error);
      else {
        setRefunding(null);
        onChanged();
      }
    } catch {
      onError("Ingen kontakt med servern. Uppdatera bokningen innan du försöker igen.");
    } finally {
      paymentLock.current = false;
      setPaymentBusy(false);
    }
  };

  const refundStripe = async (amount: number | null = null) => {
    if (paymentLock.current || sourceCalendar) return;
    paymentLock.current = true;
    setPaymentBusy(true);
    onError(null);
    try {
      const result = await invokeStripeRefund(b.id, amount);
      if (result.error) onError(`Återbetalningen misslyckades: ${result.error}`);
      else {
        setRefunding(null);
        onChanged();
      }
    } catch {
      onError(
        "Ingen kontakt med servern. Kontrollera återbetalningens status innan du försöker igen.",
      );
    } finally {
      paymentLock.current = false;
      setPaymentBusy(false);
    }
  };

  const needsContact = contactGaps.email || contactGaps.phone;
  const payment = paymentSummary(b);
  const breakdown = b.source === "direct" ? priceBreakdown(b.quote_snapshot) : null;
  const moment = stayMoment(b, today);

  return (
    <div
      id={`bokning-${b.id}`}
      className={`scroll-mt-24 overflow-hidden rounded-[20px] border bg-white shadow-[0_6px_24px_rgba(25,40,31,0.035)] transition ${conflicting ? "border-red-300 ring-1 ring-red-200" : "border-black/[0.065] hover:border-black/[0.11]"}`}
    >
      <button
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left sm:gap-4 sm:px-5"
      >
        <div
          className={`w-[54px] shrink-0 rounded-xl px-2 py-2 text-center ${conflicting ? "bg-red-50 text-red-800" : "bg-[#edf2ed] text-[#173c2b]"}`}
        >
          <span className="block text-[9px] font-bold uppercase tracking-wider opacity-55">
            {propertyDateLabel(b.checkin_date, { month: "short" })}
          </span>
          <span className="block font-[Fraunces] text-[21px] font-semibold leading-none">
            {Number(b.checkin_date.slice(8))}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[13px] font-bold sm:text-[14px]">
              {b.guest_name ?? "Okänd gäst"}
            </span>
            {sourceCalendar ? (
              <Badge tone="amber">Sirvoy · kalender</Badge>
            ) : (
              <SourceBadge source={b.source} />
            )}
            {b.status === "cancelled" && (
              <Badge tone="red">{b.guest_cancelled_at ? "Avbokad av gästen" : "Avbokad"}</Badge>
            )}
            {b.stay_status && b.stay_status !== "expected" && (
              <Badge tone="green">{STAY_STATUS[b.stay_status]}</Badge>
            )}
            {!sourceCalendar && b.payment_status === "pending" && (
              <Badge tone="amber">Betalning väntar</Badge>
            )}
            {!sourceCalendar && b.payment_status === "paid" && <Badge tone="green">Betald</Badge>}
            {!sourceCalendar && b.payment_status === "refund_pending" && (
              <Badge tone="red">Återbetalning krävs</Badge>
            )}
            {!sourceCalendar && b.payment_status === "refunded" && (
              <Badge tone="green">Återbetald</Badge>
            )}
            {conflicting && <Badge tone="red">Krock</Badge>}
            {b.source === "ical" && b.ical_missing_since && (
              <Badge tone="red">
                {"Saknas i källan sedan " + b.ical_missing_since.slice(0, 10)}
              </Badge>
            )}
            {needsContact && <Badge tone="amber">Kontakt saknas</Badge>}
            {!b.unit_id && <Badge tone="red">Boende saknas</Badge>}
            {moment ? <Badge tone={moment.tone}>{moment.label}</Badge> : null}
          </div>
          <div className="mt-0.5 line-clamp-2 text-[12px] text-[color:var(--ink)]/50 sm:truncate">
            {b.unit?.name ?? "Ingen enhet"} · {svDate(b.checkin_date)}–{svDate(b.checkout_date)} ·{" "}
            {partyText(b)}
          </div>
          <div className="mt-0.5 text-[12px] font-bold text-[#173c2b] md:hidden">
            {sourceCalendar
              ? formatSirvoyDecimal(documentary?.accommodation_amount)
              : b.payment_amount
                ? `${fmtKr(b.payment_amount)} · ${paymentLabel(b)}`
                : paymentLabel(b)}
          </div>
        </div>
        <div className="hidden shrink-0 text-right md:block">
          <p className="text-[12px] font-bold text-[#173c2b]">
            {sourceCalendar
              ? formatSirvoyDecimal(documentary?.accommodation_amount)
              : b.payment_amount
                ? fmtKr(b.payment_amount)
                : "—"}
          </p>
          <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-[color:var(--ink)]/28">
            {sourceCalendar
              ? `Sirvoy-underlag · ${documentary?.currency ?? "valuta ej verifierad"}`
              : paymentLabel(b)}
          </p>
        </div>
        <ChevronDown
          size={16}
          className={`shrink-0 text-[color:var(--ink)]/30 transition-transform ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: "auto" }}
            exit={{ height: 0 }}
            className="overflow-hidden"
          >
            <div className="border-t border-black/[0.055] bg-[#fafbf9] px-3 py-4 sm:px-5 sm:py-5">
              {editing ? (
                <BookingEditor
                  booking={b}
                  units={units}
                  maxStay={maxStay}
                  onClose={() => setEditing(false)}
                  onSaved={() => {
                    setEditing(false);
                    onChanged();
                  }}
                />
              ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="space-y-3">
                    <Panel title="Gäst">
                      <p className="text-[15px] font-bold">{b.guest_name ?? "Okänd gäst"}</p>
                      <p className="mt-0.5 break-words text-[13px] text-[color:var(--ink)]/55">
                        {[b.guest_phone, b.guest_email].filter(Boolean).join(" · ") ||
                          "Kontaktuppgifter saknas"}
                      </p>
                      {b.form_answers?.map((a, i) => (
                        <p key={i} className="mt-2 whitespace-pre-wrap break-words">
                          <strong>{a.label}</strong>
                          <br />
                          {a.value}
                        </p>
                      ))}
                      {b.guest_address && (
                        <p className="mt-2 whitespace-pre-line text-sm">{b.guest_address}</p>
                      )}
                      <div className="mt-3">
                        <ContactActions
                          phone={b.guest_phone}
                          email={b.guest_email}
                          emailSubject={`Din bokning hos ${propertyName}`}
                        />
                      </div>
                    </Panel>

                    <Panel title="Vistelse">
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
                        <Fact label="Boende" value={b.unit?.name ?? "Inget boende valt"} />
                        <Fact label="Gäster" value={partyText(b)} />
                        <Fact label="Incheckning" value={longDate(b.checkin_date)} />
                        <Fact label="Utcheckning" value={longDate(b.checkout_date)} />
                      </dl>
                      <div className="mt-4">
                        <StayStatusControl
                          booking={b}
                          today={today}
                          onChanged={onChanged}
                          onError={onError}
                        />
                      </div>
                    </Panel>

                    {b.internal_notes || (b.notes && b.source !== "direct") ? (
                      <Panel title="Anteckningar">
                        {b.internal_notes ? (
                          <p className="whitespace-pre-wrap rounded-xl bg-amber-50 p-3 text-[13px] text-amber-950">
                            {b.internal_notes}
                          </p>
                        ) : null}
                        {b.notes && b.source !== "direct" ? (
                          <p className="mt-2 whitespace-pre-wrap text-[12px] text-[color:var(--ink)]/55">
                            {b.notes}
                          </p>
                        ) : null}
                      </Panel>
                    ) : null}
                  </div>

                  <div className="space-y-3">
                    <Panel title="Betalning">
                      {!sourceCalendar ? (
                        <div
                          className={`rounded-xl px-3.5 py-3 ${
                            payment.tone === "green"
                              ? "bg-emerald-50 text-emerald-900"
                              : payment.tone === "amber"
                                ? "bg-amber-50 text-amber-900"
                                : payment.tone === "red"
                                  ? "bg-red-50 text-red-900"
                                  : "bg-[#f1f3ef] text-[color:var(--ink)]/70"
                          }`}
                        >
                          <p className="text-[14px] font-bold">{payment.title}</p>
                          {payment.detail ? (
                            <p className="mt-0.5 text-[12px] opacity-75">{payment.detail}</p>
                          ) : null}
                        </div>
                      ) : null}
                      {breakdown ? (
                        <div className="mt-3 space-y-1.5 text-[13px]">
                          {breakdown.lines.map((line, index) => (
                            <div key={index} className="flex justify-between gap-4">
                              <span className="text-[color:var(--ink)]/60">{line.label}</span>
                              <span className="shrink-0 font-semibold tabular-nums">
                                {line.amount < 0 ? "−" : ""}
                                {fmtKr(Math.abs(line.amount))}
                              </span>
                            </div>
                          ))}
                          <div className="flex justify-between gap-4 border-t border-black/[0.06] pt-2 font-bold">
                            <span>Totalt</span>
                            <span className="tabular-nums">{fmtKr(breakdown.total)}</span>
                          </div>
                          {breakdown.nightly.length > 1 ? (
                            <details className="pt-1 text-[12px] text-[color:var(--ink)]/55">
                              <summary className="cursor-pointer font-semibold">
                                Pris per natt
                              </summary>
                              <ul className="mt-1.5 space-y-0.5">
                                {breakdown.nightly.map((night) => (
                                  <li key={night.date} className="flex justify-between gap-4">
                                    <span>
                                      {propertyDateLabel(night.date, {
                                        weekday: "short",
                                        day: "numeric",
                                        month: "short",
                                      })}
                                    </span>
                                    <span className="tabular-nums">{fmtKr(night.price)}</span>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          ) : null}
                        </div>
                      ) : null}

                      {!sourceCalendar &&
                      b.payment_status === "pending" &&
                      b.payment_method === "stripe" ? (
                        <p className="mt-3 rounded-xl border border-sky-100 bg-sky-50 px-3.5 py-2.5 text-[12px] text-sky-800">
                          Kortbetalningen blir betald automatiskt när Stripe bekräftar den.
                          Stripe-betalningar kan inte markeras betalda manuellt.
                        </p>
                      ) : null}

                      {b.guest_cancelled_at ? (
                        <p className="mt-3 rounded-xl border border-amber-100 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-900">
                          Gästen avbokade{" "}
                          {new Date(b.guest_cancelled_at).toLocaleString("sv-SE", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                            timeZone: PROPERTY_TIME_ZONE,
                          })}{" "}
                          via gästsidan enligt avbokningsvillkoren.{" "}
                          {b.payment_status === "paid" && b.payment_amount
                            ? `Ingen återbetalning – ni behåller ${fmtKr(b.payment_amount)}.`
                            : ""}
                        </p>
                      ) : null}

                      {!sourceCalendar &&
                      b.payment_status === "refund_pending" &&
                      b.payment_method === "swish" ? (
                        <p className="mt-3 rounded-xl border border-red-100 bg-red-50 px-3.5 py-2.5 text-[12px] text-red-800">
                          Swisha tillbaka {refundAmount ? fmtKr(refundAmount) : "beloppet"} till{" "}
                          {b.guest_phone ?? "gästen"} och bekräfta sedan här.
                        </p>
                      ) : null}

                      <div className="mt-3 empty:hidden">
                        <ImportedPaymentPanel booking={b} onChanged={onChanged} />
                      </div>
                      {sourceCalendar && <SirvoyCalendarPanel booking={b} values={documentary} />}

                      <fieldset
                        disabled={paymentBusy}
                        className="mt-3 flex flex-wrap gap-2 empty:hidden disabled:opacity-50"
                      >
                        {!sourceCalendar &&
                          b.payment_status === "pending" &&
                          b.payment_method === "swish" && (
                            <>
                              <button
                                onClick={() => runPaymentAction("mark_swish_paid")}
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-[12px] font-bold text-white hover:bg-emerald-800"
                              >
                                <CreditCard size={14} /> Markera Swish betald
                                {b.payment_amount ? ` · ${fmtKr(b.payment_amount)}` : ""}
                              </button>
                              {swishNumber && smsHref(b.guest_phone) ? (
                                <a
                                  href={smsHref(b.guest_phone, swishReminder(b, swishNumber))!}
                                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-3.5 text-[12px] font-bold text-[color:var(--ink)]/70 hover:border-black/20"
                                >
                                  <MessageSquare size={14} /> Påminn om Swish
                                </a>
                              ) : null}
                            </>
                          )}

                        {!sourceCalendar &&
                          b.payment_status === "paid" &&
                          (b.payment_method === "stripe" || b.payment_method === "swish") &&
                          !refunding && (
                            <button
                              onClick={() => setRefunding(b.payment_method as "stripe" | "swish")}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-3.5 text-[12px] font-bold text-[color:var(--ink)]/70 hover:border-black/20"
                            >
                              <RotateCcw size={14} />{" "}
                              {b.payment_method === "stripe"
                                ? "Återbetala via Stripe"
                                : "Starta Swish-återbetalning"}
                            </button>
                          )}

                        {!sourceCalendar && b.payment_status === "paid" && refunding && (
                          <RefundForm
                            booking={b}
                            method={refunding}
                            busy={paymentBusy}
                            onClose={() => setRefunding(null)}
                            onSubmit={(amount) =>
                              refunding === "stripe"
                                ? refundStripe(amount)
                                : runPaymentAction("request_swish_refund", amount)
                            }
                          />
                        )}

                        {!sourceCalendar &&
                          b.payment_status === "refund_pending" &&
                          b.payment_method === "stripe" && (
                            <button
                              onClick={() => refundStripe()}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-red-700 px-3.5 text-[12px] font-bold text-white hover:bg-red-800"
                            >
                              <RotateCcw size={14} /> Slutför Stripe-återbetalning
                              {refundAmount ? ` · ${fmtKr(refundAmount)}` : ""}
                            </button>
                          )}

                        {!sourceCalendar &&
                          b.payment_status === "refund_pending" &&
                          b.payment_method === "swish" && (
                            <button
                              onClick={async () => {
                                if (
                                  !window.confirm(
                                    `Bekräfta endast om du redan har swishat tillbaka ${refundAmount ? fmtKr(refundAmount) : "pengarna"} till ${b.guest_name ?? "gästen"}.`,
                                  )
                                )
                                  return;
                                await runPaymentAction("confirm_swish_refunded");
                              }}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-red-700 px-3.5 text-[12px] font-bold text-white hover:bg-red-800"
                            >
                              <Check size={14} /> Jag har swishat tillbaka
                              {refundAmount ? ` ${fmtKr(refundAmount)}` : ""}
                            </button>
                          )}
                      </fieldset>
                    </Panel>

                    <Panel title="Gästsidan">
                      <p className="text-[12px] text-[color:var(--ink)]/55">
                        Gästens egen sida med bokningen, kvitto, avbokning och allt inför vistelsen.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          onClick={onCopy}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-3.5 text-[12px] font-bold text-[color:var(--ink)]/70 hover:border-black/20"
                        >
                          {copied ? <Check size={14} /> : <Copy size={14} />}{" "}
                          {copied ? "Kopierad" : "Kopiera länk"}
                        </button>
                        {smsHref(b.guest_phone) ? (
                          <a
                            href={
                              smsHref(
                                b.guest_phone,
                                guestLinkMessage(b, propertyName, guestPageUrl(b.guest_token)),
                              )!
                            }
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-3.5 text-[12px] font-bold text-[color:var(--ink)]/70 hover:border-black/20"
                          >
                            <MessageSquare size={14} /> Skicka med sms
                          </a>
                        ) : null}
                        {mailHref(b.guest_email) ? (
                          <a
                            href={
                              mailHref(
                                b.guest_email,
                                `Din bokning hos ${propertyName}`,
                                guestLinkMessage(b, propertyName, guestPageUrl(b.guest_token)),
                              )!
                            }
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-3.5 text-[12px] font-bold text-[color:var(--ink)]/70 hover:border-black/20"
                          >
                            <Mail size={14} /> Skicka med e-post
                          </a>
                        ) : null}
                        <a
                          href={guestPageUrl(b.guest_token)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-3.5 text-[12px] font-bold text-[color:var(--ink)]/70 hover:border-black/20"
                        >
                          <ExternalLink size={14} /> Öppna
                        </a>
                      </div>
                    </Panel>

                    <Panel title="Utskick till gästen">
                      {messagesError ? (
                        <p role="alert" className="text-xs text-red-700">
                          {messagesError}
                        </p>
                      ) : !messages ? (
                        <p className="text-[12px] text-[color:var(--ink)]/40">Laddar…</p>
                      ) : messages.length === 0 ? (
                        <p className="text-[12px] text-[color:var(--ink)]/45">
                          Inga meddelanden schemalagda.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {messages.map((message) => (
                            <div
                              key={message.id}
                              className="flex items-center gap-2.5 rounded-xl border border-black/[0.055] bg-white px-3 py-2.5 text-[12px]"
                            >
                              {message.channel === "email" ? (
                                <Mail size={13} />
                              ) : (
                                <Smartphone size={13} />
                              )}
                              <span className="font-bold">
                                {message.template
                                  ? (TRIGGER_LABELS[
                                      message.template.trigger_type as keyof typeof TRIGGER_LABELS
                                    ] ?? "Meddelande")
                                  : "Meddelande"}
                              </span>
                              <span className="text-[color:var(--ink)]/45">
                                {new Date(message.send_at).toLocaleString("sv-SE", {
                                  day: "numeric",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  timeZone: PROPERTY_TIME_ZONE,
                                })}
                              </span>
                              <span
                                className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold ${message.status === "sent" ? "bg-emerald-100 text-emerald-800" : message.status === "failed" ? "bg-red-50 text-red-700" : message.status === "cancelled" ? "bg-black/5 text-[color:var(--ink)]/45" : "bg-amber-100 text-amber-800"}`}
                                title={message.error ?? undefined}
                              >
                                {message.status === "sent"
                                  ? "Skickat"
                                  : message.status === "failed"
                                    ? "Misslyckades"
                                    : message.status === "cancelled"
                                      ? "Avbrutet"
                                      : "Väntar"}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </Panel>
                  </div>
                </div>
              )}

              {external && !editing ? (
                <p className="mt-3 rounded-xl bg-amber-50 p-3 text-[12px] text-amber-900">
                  {b.source === "ical"
                    ? "Importerad kalenderpost. Jämför med kanalens bokningsunderlag. Avslutade kopplingar kan inte längre uppdatera posten."
                    : "Avboka eller flytta bokningen i ursprungskanalen."}
                </p>
              ) : null}

              {!editing ? (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-black/[0.055] pt-4">
                  <button
                    onClick={() => setEditing(true)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-4 text-[13px] font-bold text-[#173c2b] hover:border-black/20"
                  >
                    <Pencil size={14} /> Ändra bokning
                  </button>
                  <button
                    onClick={onCancel}
                    disabled={b.status === "cancelled" || external}
                    className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-bold text-red-600 hover:bg-red-50 disabled:opacity-35"
                  >
                    <Ban size={14} /> Avboka
                  </button>
                </div>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[color:var(--ink)]/40">
                <span>Bokning {b.payment_ref ?? b.id.slice(0, 8).toUpperCase()}</span>
                <span>{SOURCE_LABELS[b.source]}</span>
                <span>
                  Skapad{" "}
                  {new Date(b.created_at).toLocaleString("sv-SE", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: PROPERTY_TIME_ZONE,
                  })}
                </span>
              </div>
              <details className="mt-2">
                <summary className="cursor-pointer text-[12px] font-semibold text-[color:var(--ink)]/55">
                  Ändringshistorik
                </summary>
                <AdminHistory propertyId={b.property_id} bookingId={b.id} />
              </details>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Badge({ children, tone }: { children: string; tone: "amber" | "green" | "red" }) {
  const cls =
    tone === "green"
      ? "bg-emerald-100 text-emerald-800"
      : tone === "red"
        ? "bg-red-100 text-red-800"
        : "bg-amber-100 text-amber-800";
  return <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${cls}`}>{children}</span>;
}

const SOURCE_LABELS: Record<Booking["source"], string> = {
  direct: "Direktbokning",
  manual: "Manuell bokning",
  ical: "Bokningskanal (iCal)",
  channex: "Bokningskanal",
  sirvoy: "Sirvoy",
};

const longDate = (iso: string) => {
  const text = propertyDateLabel(iso, { weekday: "short", day: "numeric", month: "long" });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-black/[0.06] bg-white p-4">
      <h3 className="mb-2.5 font-sans text-[11px] font-bold uppercase tracking-[0.14em] text-[color:var(--ink)]/40">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold text-[color:var(--ink)]/45">{label}</dt>
      <dd className="mt-0.5 font-semibold text-[color:var(--ink)]/85">{value}</dd>
    </div>
  );
}

function SourceBadge({ source }: { source: Booking["source"] }) {
  const label =
    source === "ical"
      ? "iCal"
      : source === "direct"
        ? "Direkt"
        : source === "channex"
          ? "Bokningskanal"
          : source === "sirvoy"
            ? "Sirvoy"
            : "Manuell";
  return (
    <span className="rounded-full bg-[#eff2ee] px-2 py-0.5 text-[9px] font-bold text-[color:var(--ink)]/45">
      {label}
    </span>
  );
}

function ManualBookingModal({
  propertyId,
  units,
  maxStay,
  initialUnitId,
  initialCheckin,
  initialCheckout,
  bookings,
  onClose,
  onCreated,
}: {
  propertyId: string;
  units: Unit[];
  /** Every booking already loaded, to show which tents are free for the dates. */
  bookings: Booking[];
  maxStay: number;
  initialUnitId?: string;
  initialCheckin?: string;
  initialCheckout?: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [chosenUnitId, setUnitId] = useState(initialUnitId ?? "");
  // The tents can arrive after the modal opened (a ?create=true link), so the
  // choice falls back to the requested or the first tent until one is picked.
  const selectedUnit =
    units.find((unit) => unit.id === chosenUnitId) ??
    units.find((unit) => unit.id === initialUnitId) ??
    units[0];
  const unitId = selectedUnit?.id ?? "";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [guests, setGuests] = useState(Math.min(2, selectedUnit?.max_guests ?? 2));
  const [checkin, setCheckin] = useState(initialCheckin ?? "");
  const [checkout, setCheckout] = useState(initialCheckout ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = Boolean(
    name ||
    email ||
    phone ||
    notes ||
    chosenUnitId !== (initialUnitId ?? "") ||
    guests !== Math.min(2, selectedUnit?.max_guests ?? 2) ||
    checkin !== (initialCheckin ?? "") ||
    checkout !== (initialCheckout ?? ""),
  );
  const closeDraft = () => {
    if (
      !busy &&
      (!dirty ||
        window.confirm(
          "Stäng utan att spara den nya bokningen? Uppgifterna du har fyllt i försvinner.",
        ))
    )
      onClose();
  };
  const lock = useRef(false);

  const datesChosen = isCalendarDate(checkin) && isCalendarDate(checkout) && checkout > checkin;
  const taken = (id: string) =>
    datesChosen &&
    bookings.some(
      (booking) =>
        booking.status === "confirmed" &&
        booking.unit_id === id &&
        booking.checkin_date < checkout &&
        checkin < booking.checkout_date,
    );
  const freeUnits = units.filter((unit) => !taken(unit.id));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase || lock.current) return;
    if (taken(unitId)) {
      setError("Tältet är redan bokat de datumen. Välj ett ledigt tält eller andra datum.");
      return;
    }
    const issue = validateBookingDraft(
      {
        unit_id: unitId,
        guest_name: name,
        guest_email: email,
        guest_phone: phone,
        guests,
        checkin_date: checkin,
        checkout_date: checkout,
        internal_notes: notes,
        stay_status: "expected",
      },
      selectedUnit,
      maxStay,
    );
    if (issue) {
      setError(issue);
      return;
    }
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const { error: failure } = await supabase
        .from("bookings")
        .insert({
          property_id: propertyId,
          unit_id: unitId,
          source: "manual",
          guest_name: name.trim(),
          guest_email: email.trim() || null,
          guest_phone: phone.trim() || null,
          guests,
          checkin_date: checkin,
          checkout_date: checkout,
          internal_notes: notes.trim() || null,
        })
        .select("id")
        .single();
      if (failure) setError(bookingAdminError(failure));
      else onCreated();
    } catch {
      setError("Ingen kontakt med servern. Kontrollera bokningslistan innan du försöker igen.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) closeDraft();
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-xl overflow-y-auto rounded-2xl bg-white p-5 sm:p-6"
        data-private="true"
      >
        <div className="rounded-2xl bg-[#edf2ed] p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2d684c]">
            Manuell reservation
          </p>
          <DialogTitle className="mt-1 font-[Fraunces] text-2xl text-[#173c2b]">
            Ny bokning
          </DialogTitle>
          <DialogDescription className="mt-2 text-xs text-black/60">
            För telefonbokning, drop-in eller bokning utanför den publika motorn. Bokningen
            reserverar boendet. Ingen betalning debiteras här.
          </DialogDescription>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <fieldset disabled={busy} className="space-y-3">
            {!units.length && (
              <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm">
                Aktivera ett boende i Inställningar för att kunna skapa en bokning.
              </p>
            )}
            <label className="block text-sm">
              Boende
              <select
                value={unitId}
                onChange={(event) => setUnitId(event.target.value)}
                className="inp mt-1"
                required
              >
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name} · max {unit.max_guests}
                    {taken(unit.id) ? " · bokat de datumen" : datesChosen ? " · ledigt" : ""}
                  </option>
                ))}
              </select>
            </label>
            {taken(unitId) ? (
              <div className="rounded-xl bg-amber-50 p-3 text-[13px] text-amber-900">
                <p className="font-semibold">{selectedUnit?.name} är bokat de datumen.</p>
                {freeUnits.length ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {freeUnits.map((unit) => (
                      <button
                        key={unit.id}
                        type="button"
                        onClick={() => setUnitId(unit.id)}
                        className="min-h-10 rounded-lg border border-amber-300 bg-white px-3 text-[12px] font-bold"
                      >
                        Välj {unit.name}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1">Inget tält är ledigt de datumen.</p>
                )}
              </div>
            ) : null}
            <label className="block text-sm">
              Gästens namn
              <input
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="inp mt-1"
                autoComplete="name"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm">
                Incheckning
                <AdminDateInput
                  type="date"
                  required
                  value={checkin}
                  onChange={(event) => setCheckin(event.target.value)}
                  className="inp mt-1"
                />
              </label>
              <label className="text-sm">
                Utcheckning
                <AdminDateInput
                  type="date"
                  required
                  min={checkin || undefined}
                  value={checkout}
                  onChange={(event) => setCheckout(event.target.value)}
                  className="inp mt-1"
                />
              </label>
            </div>
            <p className="text-xs text-black/55">Vistelsen får vara högst {maxStay} nätter.</p>
            <label className="block text-sm">
              Antal gäster · max {selectedUnit?.max_guests ?? "—"}
              <input
                type="number"
                required
                min={1}
                max={selectedUnit?.max_guests ?? 20}
                step={1}
                value={guests}
                onChange={(event) => setGuests(Number(event.target.value))}
                className="inp mt-1"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                E-post
                <input
                  type="email"
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="inp mt-1"
                  autoComplete="email"
                />
              </label>
              <label className="text-sm">
                Mobil
                <input
                  type="tel"
                  maxLength={40}
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  className="inp mt-1"
                  autoComplete="tel"
                />
              </label>
            </div>
            <label className="block text-sm">
              Interna anteckningar
              <textarea
                maxLength={10000}
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className="inp mt-1"
              />
            </label>
          </fieldset>
          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={closeDraft}
              className="flex-1 rounded-xl border px-4 py-3 text-sm font-semibold disabled:opacity-40"
            >
              Avbryt
            </button>
            <button
              disabled={!units.length || busy}
              className="flex-1 rounded-xl bg-[#173c2b] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
            >
              {busy ? "Sparar…" : "Skapa bokning"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
