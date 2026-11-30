import { BedDouble, CalendarDays, Check, ShieldCheck, Sparkles } from "lucide-react";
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
}: {
  unitName: string;
  quote: StayQuote;
  addons: ChosenAddon[];
  discount: { code: string; amount: number } | null;
  grandTotal: number;
  party?: BookingParty;
  lang: Lang;
  locale: string;
}) {
  const t = getStrings(lang);
  const x = bookingExtraStrings(lang);
  const p = partyLabels[lang];
  const kr = (value: number) => formatKr(value, locale);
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
        <PriceRow
          key={addon.id}
          label={`${addon.name} ×${addon.qty}${addon.priceType === "per_night" ? ` ×${quote.nights}` : ""}`}
          value={kr(addon.lineTotal)}
        />
      ))}
      {discount && (
        <PriceRow label={x.discountRow(discount.code)} value={`−${kr(discount.amount)}`} />
      )}
      <div
        className="flex items-baseline justify-between gap-4 border-t pt-3 font-bold"
        style={{ borderColor: C.line }}
      >
        <span>{t.total}</span>
        <span className="font-[Fraunces] text-[22px] tabular-nums">{kr(grandTotal)}</span>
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
      <p className="text-[11px] font-bold uppercase tracking-[0.18em]" style={{ color: C.brass }}>
        {x.bookSummary}
      </p>
      {unit ? (
        <div className="mt-4 flex items-center gap-3">
          <div
            className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-2xl"
            style={{ background: C.page, color: C.muted }}
          >
            {cover ? (
              <img src={cover.url} alt="" className="h-full w-full object-cover" />
            ) : (
              <BedDouble size={20} />
            )}
          </div>
          <p className="font-[Fraunces] text-[20px] font-semibold leading-snug">{unit.name}</p>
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
        <p className="flex items-center gap-2">
          <ShieldCheck size={15} style={{ color: C.forest }} /> {x.securePayment}
        </p>
        <p className="flex items-center gap-2">
          <Sparkles size={15} style={{ color: C.forest }} /> {x.directHost}
        </p>
        <p className="flex items-center gap-2">
          <Check size={15} style={{ color: C.forest }} /> {x.instantConfirmation}
        </p>
      </div>
    </div>
  );
}
