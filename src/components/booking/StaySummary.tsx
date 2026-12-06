import { CalendarDays } from "lucide-react";
import { useRef } from "react";
import { getStrings, type Lang } from "@/lib/boka-i18n";
import { bookingExtraStrings } from "@/lib/booking-extra-i18n";
import { flowStrings } from "@/lib/booking-flow-i18n";
import type { EngineAddon, EngineUnit } from "@/lib/booking-offer";
import { BOOKING_COLORS as C, formatDay, formatKr } from "@/lib/booking-theme";
import { childSupplementLabel, partyLabels } from "@/lib/party-i18n";
import type { BookingParty, StayQuote } from "../../../supabase/functions/_shared/pricing";
import { unitDisplayImages } from "../../../supabase/functions/_shared/unit-content";

export type ChosenAddon = EngineAddon & { qty: number; lineTotal: number };

function PriceRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span style={{ color: C.muted }}>{label}</span>
      <span className="shrink-0 font-semibold tabular-nums">{value}</span>
    </div>
  );
}

/** Every amount of the stay and the total, as the booking engine will charge it. */
export function PriceLines({
  unitName,
  quote,
  addons,
  discount,
  grandTotal,
  party,
  lang,
  locale,
  onRemoveAddon,
  busy = false,
}: {
  unitName: string;
  quote: StayQuote;
  addons: ChosenAddon[];
  discount: { code: string; amount: number } | null;
  grandTotal: number;
  party?: BookingParty;
  lang: Lang;
  locale: string;
  onRemoveAddon?: (addonId: string) => void;
  busy?: boolean;
}) {
  const t = getStrings(lang);
  const x = bookingExtraStrings(lang);
  const p = partyLabels[lang];
  const kr = (value: number) => formatKr(value, locale);
  const totalRef = useRef<HTMLSpanElement>(null);
  return (
    <div className="space-y-2 text-[13px]">
      <PriceRow
        label={`${x.nights(quote.nights)} · ${party ? p.adultPrice : unitName}`}
        value={kr(quote.adultSubtotal ?? quote.subtotal)}
      />
      {(quote.childrenSubtotal ?? 0) > 0 && (
        <PriceRow
          label={childSupplementLabel(quote.childrenPriceBasis, quote.nights, lang)}
          value={kr(quote.childrenSubtotal!)}
        />
      )}
      {quote.cleaningFee > 0 ? <PriceRow label={t.cleaning} value={kr(quote.cleaningFee)} /> : null}
      {addons.map((addon) => (
        <div key={addon.id}>
          <PriceRow
            label={`${addon.name} ×${addon.qty}${addon.priceType === "per_night" ? ` ×${quote.nights}` : ""}`}
            value={kr(addon.lineTotal)}
          />
          {onRemoveAddon ? (
            <button
              type="button"
              disabled={busy}
              aria-label={`${x.remove}: ${addon.name}`}
              className="min-h-11 text-[12px] font-semibold underline underline-offset-4 disabled:opacity-40"
              style={{ color: C.forest }}
              onClick={() => {
                onRemoveAddon(addon.id);
                // This row disappears; keep keyboard focus on the new total.
                totalRef.current?.focus({ preventScroll: true });
              }}
            >
              {x.remove}
            </button>
          ) : null}
        </div>
      ))}
      {discount && (
        <PriceRow label={x.discountRow(discount.code)} value={`−${kr(discount.amount)}`} />
      )}
      <div
        className="flex items-baseline justify-between gap-4 border-t pt-3 font-bold"
        style={{ borderColor: C.line }}
      >
        <span>{t.total}</span>
        <span
          ref={totalRef}
          tabIndex={-1}
          aria-live="polite"
          aria-atomic="true"
          className="font-[Fraunces] text-[22px] tabular-nums outline-offset-4"
        >
          <span className="sr-only">{t.total}: </span>
          {kr(grandTotal)}
        </span>
      </div>
      <p className="text-[12px]" style={{ color: C.muted }}>
        {x.taxesIncluded}
      </p>
    </div>
  );
}

/** The stay as chosen so far, beside the steps on wide screens. */
export function StaySummary({
  unit,
  checkin,
  checkout,
  guestsText,
  quote,
  addons,
  discount,
  grandTotal,
  fromTotal,
  party,
  checkinTime,
  checkoutTime,
  lang,
  locale,
  onRemoveAddon,
  busy = false,
}: {
  unit: EngineUnit | null;
  checkin: string | null;
  checkout: string | null;
  guestsText: string;
  quote: StayQuote | null;
  addons: ChosenAddon[];
  discount: { code: string; amount: number } | null;
  grandTotal: number;
  fromTotal: number | null;
  party?: BookingParty;
  checkinTime: string;
  checkoutTime: string;
  lang: Lang;
  locale: string;
  onRemoveAddon?: (addonId: string) => void;
  busy?: boolean;
}) {
  const t = getStrings(lang);
  const x = bookingExtraStrings(lang);
  const f = flowStrings(lang);
  const cover = unit ? unitDisplayImages(unit)[0] : null;
  const nights =
    checkin && checkout
      ? Math.round(
          (Date.parse(`${checkout}T12:00:00Z`) - Date.parse(`${checkin}T12:00:00Z`)) / 86_400_000,
        )
      : 0;
  return (
    <div>
      <p className="sb-summary-heading" style={{ color: C.ink }}>
        {x.bookSummary}
      </p>
      {unit ? (
        <div className="sb-summary-unit mt-4 flex items-center gap-3">
          {cover ? (
            <img src={cover.url} alt="" className="h-14 w-14 shrink-0 rounded-2xl object-cover" />
          ) : null}
          <p className="min-w-0 break-words text-[15px] font-semibold leading-snug">{unit.name}</p>
        </div>
      ) : null}
      <div className="mt-4 flex gap-3 rounded-2xl p-4" style={{ background: C.page }}>
        <CalendarDays size={18} className="mt-0.5 shrink-0" style={{ color: C.forest }} />
        <div className="min-w-0 text-[13px]">
          {checkin ? (
            <p className="font-bold">
              {formatDay(checkin, locale)} – {checkout ? formatDay(checkout, locale, false) : "…"}
            </p>
          ) : (
            <p className="font-bold">{f.pickCheckin}</p>
          )}
          <p className="mt-0.5" style={{ color: C.muted }}>
            {nights > 0 ? `${x.nights(nights)} · ` : ""}
            {guestsText}
          </p>
          <p className="mt-1 text-[12px]" style={{ color: C.muted }}>
            {t.checkinFrom(checkinTime)} · {t.checkoutAt(checkoutTime)}
          </p>
        </div>
      </div>
      <div className="mt-5">
        {quote && unit ? (
          <PriceLines
            unitName={unit.name}
            quote={quote}
            addons={addons}
            discount={discount}
            grandTotal={grandTotal}
            party={party}
            lang={lang}
            locale={locale}
            onRemoveAddon={onRemoveAddon}
            busy={busy}
          />
        ) : fromTotal !== null ? (
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[13px]" style={{ color: C.muted }}>
              {t.total}
            </span>
            <span className="font-[Fraunces] text-[22px] font-semibold">
              {f.stayFrom(formatKr(fromTotal, locale))}
            </span>
          </div>
        ) : (
          <p className="text-[13px]" style={{ color: C.muted }}>
            {x.chooseDatesPrice}
          </p>
        )}
      </div>
      <div
        className="mt-5 space-y-2.5 border-t pt-5 text-[12px] font-semibold"
        style={{ borderColor: C.line, color: C.muted }}
      >
        <p>{x.securePayment}</p>
        <p>{x.directHost}</p>
        <p>{x.instantConfirmation}</p>
      </div>
    </div>
  );
}
