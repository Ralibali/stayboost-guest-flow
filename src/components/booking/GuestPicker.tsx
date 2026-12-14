import { Minus, Plus } from "lucide-react";
import { getStrings, type Lang } from "@/lib/boka-i18n";
import { bookingExtraStrings } from "@/lib/booking-extra-i18n";
import { flowStrings } from "@/lib/booking-flow-i18n";
import { BOOKING_COLORS as C } from "@/lib/booking-theme";
import { partyLabels } from "@/lib/party-i18n";
import type { BookingParty } from "../../../supabase/functions/_shared/pricing";

function Stepper({
  label,
  detail,
  value,
  min,
  max,
  decrease,
  increase,
  onChange,
}: {
  label: string;
  detail?: string;
  value: number;
  min: number;
  max: number;
  decrease: string;
  increase: string;
  onChange: (value: number) => void;
}) {
  const button =
    "grid h-11 w-11 place-items-center rounded-full border bg-white transition hover:border-[#173D2E] disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-[#DDD8CB]";
  return (
    <div className="flex items-center justify-between gap-2 py-2.5">
      <div className="min-w-0">
        <p className="text-[15px] font-bold">{label}</p>
        {detail ? (
          <p className="text-[12px]" style={{ color: C.muted }}>
            {detail}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          className={button}
          style={{ borderColor: C.line }}
          disabled={value <= min}
          aria-label={`${decrease}: ${label}`}
          onClick={() => onChange(Math.max(min, value - 1))}
        >
          <Minus size={16} />
        </button>
        <span className="w-8 text-center text-[17px] font-bold tabular-nums" aria-live="polite">
          {value}
        </span>
        <button
          type="button"
          className={button}
          style={{ borderColor: C.line }}
          disabled={value >= max}
          aria-label={`${increase}: ${label}`}
          onClick={() => onChange(Math.min(max, value + 1))}
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}

/**
 * Who is coming. With party prices the guest gives adults and children with
 * their ages, since prices depend on them; otherwise just the number of guests.
 */
export function GuestPicker({
  party,
  withChildren,
  maxGuests,
  maxChildAge,
  lang,
  onChange,
}: {
  party: BookingParty;
  withChildren: boolean;
  maxGuests: number;
  maxChildAge: number;
  lang: Lang;
  onChange: (party: BookingParty) => void;
}) {
  const t = getStrings(lang);
  const x = bookingExtraStrings(lang);
  const f = flowStrings(lang);
  const p = partyLabels[lang];
  const children = party.childrenAges.length;

  if (!withChildren)
    return (
      <Stepper
        label={x.guests}
        value={party.adults}
        min={1}
        max={maxGuests}
        decrease={t.decrease}
        increase={t.increase}
        onChange={(adults) => onChange({ adults, childrenAges: [] })}
      />
    );

  return (
    <div className="@container">
      <div className="grid gap-x-8 @xl:grid-cols-2">
        <Stepper
          label={p.adults}
          detail={f.adultsAge(maxChildAge + 1)}
          value={party.adults}
          min={1}
          max={Math.max(1, maxGuests - children)}
          decrease={t.decrease}
          increase={t.increase}
          onChange={(adults) => onChange({ ...party, adults })}
        />
        <Stepper
          label={p.children}
          detail={f.childrenAge(maxChildAge)}
          value={children}
          min={0}
          max={Math.max(0, maxGuests - party.adults)}
          decrease={t.decrease}
          increase={t.increase}
          onChange={(count) =>
            onChange({
              ...party,
              childrenAges: Array.from(
                { length: count },
                (_, index) => party.childrenAges[index] ?? -1,
              ),
            })
          }
        />
      </div>
      {children > 0 ? (
        <div className="mt-2 grid grid-cols-2 gap-2.5 @xl:grid-cols-3">
          {party.childrenAges.map((age, index) => (
            <label key={index} className="block text-[13px] font-semibold">
              {f.childAge(index + 1)}
              <select
                className="mt-1 block min-h-11 w-full rounded-xl border bg-white px-2.5 text-[16px]"
                style={{ borderColor: age < 0 ? C.brass : C.line }}
                value={age}
                onChange={(event) =>
                  onChange({
                    ...party,
                    childrenAges: party.childrenAges.map((current, child) =>
                      child === index ? Number(event.target.value) : current,
                    ),
                  })
                }
              >
                <option value={-1} disabled>
                  {p.chooseAge}
                </option>
                {Array.from({ length: maxChildAge + 1 }, (_, value) => (
                  <option key={value} value={value}>
                    {value} {p.years}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}
