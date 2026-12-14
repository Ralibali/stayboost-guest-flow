import { dateKey, minAvailablePrice } from "@/lib/booking-data";

const WEEKDAYS = ["Mån", "Tis", "Ons", "Tor", "Fre", "Lör", "Sön"];

/** Månadskalender med lägsta nattpris per dag — används i bokningsflödet och Min sida. */
export function MonthGrid({
  base,
  today,
  guests = 1,
  checkIn,
  checkOut,
  onPick,
}: {
  base: Date;
  today: Date;
  guests?: number;
  checkIn: Date | null;
  checkOut: Date | null;
  onPick: (d: Date) => void;
}) {
  const year = base.getFullYear();
  const month = base.getMonth();
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadBlanks = (first.getDay() + 6) % 7; // måndag = 0

  const cells: (Date | null)[] = [
    ...Array.from({ length: leadBlanks }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(year, month, i + 1)),
  ];

  return (
    <div>
      <div className="mb-2 text-center text-[13px] font-bold capitalize">
        {base.toLocaleDateString("sv-SE", { month: "long", year: "numeric" })}
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[color:var(--ink)]/45">
        {WEEKDAYS.map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (!d) return <div key={`b${i}`} />;
          const past = d < today;
          const price = past ? null : minAvailablePrice(d, guests);
          const full = !past && price === null;
          const isStart = checkIn && dateKey(d) === dateKey(checkIn);
          const isEnd = checkOut && dateKey(d) === dateKey(checkOut);
          const inRange = checkIn && checkOut && d > checkIn && d < checkOut;
          return (
            <button
              key={dateKey(d)}
              aria-pressed={Boolean(isStart || isEnd)}
              aria-label={[
                d.toLocaleDateString("sv-SE", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                }),
                isStart ? "ankomst" : isEnd ? "avresa" : "",
                past
                  ? ""
                  : full
                    ? checkIn && !checkOut && d > checkIn
                      ? "endast avresa"
                      : "fullbokat"
                    : "från " + price!.toLocaleString("sv-SE") + " kr",
              ]
                .filter(Boolean)
                .join(", ")}
              disabled={past || (full && !(checkIn && !checkOut && d > checkIn))}
              onClick={() => onPick(d)}
              className={`flex min-h-[52px] flex-col items-center justify-center rounded-xl px-0.5 py-1 transition ${
                isStart || isEnd
                  ? "bg-[color:var(--forest)] text-white"
                  : inRange
                    ? "bg-[color:var(--brass)]/20"
                    : past || full
                      ? "opacity-40"
                      : "hover:bg-[color:var(--brass)]/15"
              }`}
            >
              <span className={`text-[13px] font-semibold ${isStart || isEnd ? "text-white" : ""}`}>
                {d.getDate()}
              </span>
              {!past && (
                <span
                  className={`text-[clamp(9px,2.7vw,11px)] leading-tight tabular-nums ${
                    isStart || isEnd
                      ? "text-white/85"
                      : full
                        ? "font-semibold text-red-500"
                        : "text-[color:var(--ink)]/75"
                  }`}
                >
                  {full
                    ? checkIn && !checkOut && d > checkIn
                      ? "Avresa"
                      : "Fullt"
                    : price!.toLocaleString("sv-SE")}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
