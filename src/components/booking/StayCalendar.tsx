import { ChevronLeft, ChevronRight, LockKeyhole, Minus } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { getStrings, type Lang } from "@/lib/boka-i18n";
import { addIsoDays } from "@/lib/booking-search";
import { bookingExtraStrings } from "@/lib/booking-extra-i18n";
import { flowStrings } from "@/lib/booking-flow-i18n";
import { BOOKING_COLORS as C, bookingCurrency, formatKr } from "@/lib/booking-theme";
import { calendarMonthStart, monthsBetween, type CalendarDay } from "@/lib/stay-planner";

function monthCells(start: string): (string | null)[] {
  const [year, month] = start.split("-").map(Number);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  return [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, index) => addIsoDays(start, index)),
  ];
}

/**
 * One calendar for the whole property. Shows one month on narrow screens and
 * two side by side where there is room; arrow keys move between dates.
 */
export function StayCalendar({
  today,
  monthOffset,
  maxOffset,
  onMonthOffset,
  day,
  checkin,
  checkout,
  shortest,
  onPick,
  lang,
  locale,
}: {
  today: string;
  monthOffset: number;
  maxOffset: number;
  onMonthOffset: (offset: number) => void;
  day: (iso: string) => CalendarDay;
  checkin: string | null;
  checkout: string | null;
  /** Fewest nights from the chosen check-in, for the hint on shorter stays. */
  shortest: number | null;
  onPick: (iso: string) => void;
  lang: Lang;
  locale: string;
}) {
  const t = getStrings(lang);
  const f = flowStrings(lang);
  const [preview, setPreview] = useState<string | null>(null);
  const [focusIso, setFocusIso] = useState<string | null>(null);
  const focusAfterRender = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  // Match the container, not the top-level viewport. A hidden day must
  // never own the only tab stop when a second month no longer fits.
  const [monthCount, setMonthCount] = useState(1);
  useEffect(() => {
    const node = root.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const update = () =>
      setMonthCount(node.querySelector<HTMLElement>("[data-second-month]")?.offsetParent ? 2 : 1);
    const observer = new ResizeObserver(update);
    observer.observe(node);
    update();
    return () => observer.disconnect();
  }, []);
  const months = [monthOffset, monthOffset + 1].map((offset) => calendarMonthStart(today, offset));
  const cells = months.map(monthCells);
  const visibleDays = cells
    .slice(0, monthCount)
    .flatMap((month) => month.flatMap((iso) => (iso && iso !== checkout ? [day(iso)] : [])));
  const visibleFrom = months[0];
  const visibleTo = addIsoDays(calendarMonthStart(today, monthOffset + monthCount), -1);

  const choosingCheckout = Boolean(checkin && !checkout);
  const previewEnd =
    choosingCheckout && preview && checkin && preview > checkin && day(preview).selectable
      ? preview
      : null;
  const rangeEnd = checkout ?? previewEnd;

  const firstChoice = () => {
    for (let iso = visibleFrom; iso <= visibleTo; iso = addIsoDays(iso, 1))
      if (day(iso).selectable) return iso;
    return visibleFrom;
  };
  const anchor =
    focusIso && focusIso >= visibleFrom && focusIso <= visibleTo
      ? focusIso
      : ([checkout, checkin].find((iso) => iso && iso >= visibleFrom && iso <= visibleTo) ??
        firstChoice());

  useEffect(() => {
    if (!focusAfterRender.current) return;
    focusAfterRender.current = false;
    root.current?.querySelector<HTMLButtonElement>(`[data-iso="${anchor}"]`)?.focus();
  });

  const moveFocus = (target: string) => {
    const element = root.current?.querySelector<HTMLButtonElement>(`[data-iso="${target}"]`);
    // The second month is hidden on narrow screens; move the calendar instead.
    if (element && element.offsetParent !== null) {
      setFocusIso(target);
      element.focus();
      return;
    }
    const shift = target < visibleFrom ? -1 : 1;
    const next = monthOffset + shift;
    if (next < 0 || next > maxOffset) return;
    onMonthOffset(next);
    setFocusIso(target);
    focusAfterRender.current = true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = (event.target as HTMLElement).dataset?.iso;
    if (!current) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (step !== undefined) {
      event.preventDefault();
      moveFocus(addIsoDays(current, step));
    }
    if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      moveFocus(addIsoDays(current, event.key === "PageUp" ? -28 : 28));
    }
  };

  const hintText = (info: CalendarDay) => {
    if (info.full) return f.hintFull;
    if (info.hint === "closed") return f.closed;
    if (info.hint === "no_arrival") return f.hintNoArrival;
    if (info.hint === "no_departure") return f.hintNoDeparture;
    if (info.hint === "min_stay") return f.hintMinStay(shortest ?? 2);
    if (info.hint === "gap") return f.hintGap;
    if (info.hint === "unavailable") return f.hintUnavailable;
    return info.selectable ? null : f.hintClosed;
  };

  const monthTitle = (start: string) =>
    new Date(`${start}T12:00:00Z`).toLocaleDateString(locale, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });

  return (
    <div ref={root} className="@container" onMouseLeave={() => setPreview(null)}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onMonthOffset(Math.max(0, monthOffset - 1))}
          disabled={monthOffset === 0}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full border bg-white transition disabled:opacity-25"
          style={{ borderColor: C.line }}
          aria-label={t.prevMonth}
        >
          <ChevronLeft size={18} />
        </button>
        <div className="grid min-w-0 flex-1 text-center text-[14px] font-bold capitalize @xl:grid-cols-2">
          <span aria-live="polite">{monthTitle(months[0])}</span>
          <span className="hidden @xl:block">{monthTitle(months[1])}</span>
        </div>
        <button
          type="button"
          onClick={() => onMonthOffset(Math.min(maxOffset, monthOffset + 1))}
          disabled={monthOffset >= maxOffset}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full border bg-white transition disabled:opacity-25"
          style={{ borderColor: C.line }}
          aria-label={t.nextMonth}
        >
          <ChevronRight size={18} />
        </button>
      </div>

      <p
        className="mt-1 text-center text-[12px] font-medium"
        style={{ color: C.muted }}
        aria-live="polite"
      >
        {choosingCheckout ? f.legendTotal : f.legendPrice} ({bookingCurrency(locale)})
      </p>
      <div className="mt-4 grid gap-8 @xl:grid-cols-2" onKeyDown={onKeyDown}>
        {months.map((start, monthIndex) => (
          <div
            key={start}
            data-second-month={monthIndex === 1 ? "" : undefined}
            role="group"
            aria-label={monthTitle(start)}
            className={monthIndex === 1 ? "hidden @xl:block" : undefined}
          >
            <div
              className="grid grid-cols-7 text-center text-[11px] font-bold uppercase tracking-[0.08em]"
              style={{ color: C.muted }}
              aria-hidden="true"
            >
              {t.weekdays.map((weekday) => (
                <div key={weekday} className="pb-2">
                  {weekday}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-y-1">
              {cells[monthIndex].map((iso, index) => {
                if (!iso) return <div key={`blank-${index}`} />;
                const info = day(iso);
                const isStart = iso === checkin;
                const isEnd = iso === rangeEnd;
                const inRange = Boolean(checkin && rangeEnd && iso > checkin && iso < rangeEnd);
                const filled = isStart || isEnd;
                // After a range is selected the planner prepares for a new
                // arrival. Keep the current departure distinct from that night.
                const departure = iso === checkout;
                const hint = departure ? bookingExtraStrings(lang).checkout : hintText(info);
                const label = [
                  new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    timeZone: "UTC",
                  }),
                  !departure && info.price !== null
                    ? f.stayFrom(formatKr(info.price, locale))
                    : null,
                  hint,
                ]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <div key={iso} className="relative">
                    {(inRange || (isStart && rangeEnd) || (isEnd && checkin)) && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0"
                        style={{
                          left: isStart ? "50%" : 0,
                          right: isEnd ? "50%" : 0,
                          background: C.forestSoft,
                          opacity: checkout ? 1 : 0.7,
                        }}
                      />
                    )}
                    <button
                      type="button"
                      data-iso={iso}
                      tabIndex={iso === anchor ? 0 : -1}
                      aria-pressed={filled}
                      aria-disabled={!info.selectable}
                      aria-label={label}
                      title={hint ?? undefined}
                      onClick={(event) => {
                        if (!info.selectable) return;
                        // E.g. 31 May on mobile: bring the first valid departure
                        // into view while leaving the choice to the guest.
                        if (info.firstCheckout && info.firstCheckout > visibleTo) {
                          const offset = monthsBetween(today, info.firstCheckout) - monthCount + 1;
                          onMonthOffset(Math.min(maxOffset, offset));
                          setFocusIso(info.firstCheckout);
                          focusAfterRender.current = event.detail === 0;
                        } else {
                          setFocusIso(iso);
                        }
                        onPick(iso);
                      }}
                      onMouseEnter={() => setPreview(choosingCheckout ? iso : null)}
                      onFocus={() => setPreview(choosingCheckout ? iso : null)}
                      className={`relative mx-auto flex h-[52px] w-full max-w-[56px] flex-col items-center justify-center rounded-xl outline-none transition focus-visible:ring-2 focus-visible:ring-[#173D2E] focus-visible:ring-offset-1 ${
                        info.selectable
                          ? filled
                            ? ""
                            : "hover:bg-white hover:shadow-[inset_0_0_0_1.5px_#173D2E]"
                          : "cursor-default"
                      }`}
                      style={{
                        background: filled ? C.forest : undefined,
                        color: filled ? "white" : info.selectable ? C.ink : C.faint,
                      }}
                    >
                      <span
                        className="text-[14px] font-bold leading-none"
                        style={{
                          textDecoration:
                            info.full && !info.selectable && !filled ? "line-through" : undefined,
                        }}
                      >
                        {Number(iso.slice(8))}
                      </span>
                      <span
                        className="mt-1 flex h-3.5 items-center text-[clamp(9px,3.55cqi,11px)] font-semibold leading-[14px] tabular-nums"
                        style={{
                          color: filled
                            ? "rgba(255,255,255,.78)"
                            : info.selectable
                              ? C.muted
                              : C.faint,
                        }}
                      >
                        {departure ? null : info.hint === "closed" ? (
                          <LockKeyhole aria-hidden="true" size={11} />
                        ) : (
                          info.price?.toLocaleString(locale)
                        )}
                      </span>
                      {iso === today && !filled ? (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 h-1 w-1 rounded-full"
                          style={{ background: C.brass }}
                        />
                      ) : null}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div
        className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] font-medium"
        style={{ color: C.muted }}
      >
        {visibleDays.some((info) => info.selectable) && (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-3 rounded-sm border bg-white"
              style={{ borderColor: C.ink }}
            />
            {f.legendFree}
          </span>
        )}
        {visibleDays.some((info) => info.full) && (
          <span className="inline-flex items-center gap-1.5">
            <Minus aria-hidden="true" size={16} />
            {f.legendFull}
          </span>
        )}
        {visibleDays.some((info) => info.hint === "closed") && (
          <span className="inline-flex items-center gap-1.5">
            <LockKeyhole aria-hidden="true" size={12} />
            {f.closed}
          </span>
        )}
      </div>
    </div>
  );
}
