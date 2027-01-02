import { useEffect, useRef } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { getStrings, type Lang } from "@/lib/boka-i18n";
import { bookingExtraStrings } from "@/lib/booking-extra-i18n";
import { flowStrings } from "@/lib/booking-flow-i18n";
import type { EngineAddon } from "@/lib/booking-offer";
import { BOOKING_COLORS as C, formatKr } from "@/lib/booking-theme";
import { addonVatLabel } from "../../../supabase/functions/_shared/addon-content";
import { GuestAssistant } from "./GuestAssistant";
import { extraDisplayTotal, type AssistantStay } from "@/lib/guest-assistant";

/** The extras that can be added to the chosen stay, with the price of each choice. */
export function ExtrasList({
  stay,
  addons,
  quantities,
  nights,
  lang,
  locale,
  onChange,
}: {
  stay?: AssistantStay;
  addons: EngineAddon[];
  quantities: Record<string, number>;
  nights: number;
  lang: Lang;
  locale: string;
  onChange: (addonId: string, quantity: number) => void;
}) {
  const t = getStrings(lang);
  const x = bookingExtraStrings(lang);
  const f = flowStrings(lang);
  // "Lägg till" and the stepper replace each other. The control that takes the
  // place of the one just pressed gets focus, so keyboard and screen reader
  // users stay on the extra they changed.
  const addButtons = useRef(new Map<string, HTMLButtonElement>());
  const decreaseButtons = useRef(new Map<string, HTMLButtonElement>());
  const focusNext = useRef<{ id: string; control: "add" | "decrease" } | null>(null);
  useEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    const buttons = next.control === "add" ? addButtons : decreaseButtons;
    const button = buttons.current.get(next.id);
    if (!button) return;
    focusNext.current = null;
    button.focus();
  });
  const keep =
    (map: Map<string, HTMLButtonElement>, id: string) => (button: HTMLButtonElement | null) => {
      if (button) map.set(id, button);
      else map.delete(id);
    };
  return (
    <div className="sb-extra-list divide-y" style={{ borderColor: C.line }}>
      {lang === "sv" && stay && (
        <GuestAssistant
          key={stay.scope}
          stay={stay}
          addons={addons}
          quantities={quantities}
          nights={nights}
          locale={locale}
          showExtra={(id) => {
            const button = addButtons.current.get(id) ?? decreaseButtons.current.get(id);
            button?.focus();
          }}
        />
      )}
      {addons.map((addon) => {
        const quantity = quantities[addon.id] ?? 0;
        const max = addon.maxQuantity ?? 20;
        const perNight = addon.priceType === "per_night";
        // Show the whole-stay cost before the guest adds an extra, then the
        // cost of the selected quantity. Never present a nightly rate as a total.
        const lineTotal = extraDisplayTotal(addon, quantity, nights);
        return (
          <div
            key={addon.id}
            className={`sb-extra-card flex gap-4 py-4 first:pt-0 last:pb-0${quantity > 0 ? " is-selected" : ""}`}
          >
            {addon.imageUrl ? (
              <img
                src={addon.imageUrl}
                alt=""
                loading="lazy"
                className="h-16 w-16 shrink-0 rounded-2xl object-cover sm:h-20 sm:w-20"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="text-[15px] font-bold">{addon.name}</p>
                  {addon.description ? (
                    <p
                      className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed"
                      style={{ color: C.muted }}
                    >
                      {addon.description}
                    </p>
                  ) : null}
                </div>
                <div className="sm:shrink-0 sm:text-right">
                  <p className="text-[16px] font-bold tabular-nums">
                    {formatKr(lineTotal, locale)}
                  </p>
                  <p className="text-[12px]" style={{ color: C.muted }}>
                    {perNight ? `${t.total} · ${x.nights(nights)}` : t.total}
                  </p>
                  {perNight || quantity > 1 ? (
                    <p className="mt-1 text-[12px]" style={{ color: C.muted }}>
                      {formatKr(addon.price, locale)}
                      {addon.fulfillmentType === "each_morning"
                        ? t.perMorning
                        : perNight
                          ? t.perNight
                          : ""}
                      {quantity > 1 ? ` × ${quantity}` : ""}
                    </p>
                  ) : null}
                  {addonVatLabel(addon.vatRate, lang) ? (
                    <p className="text-[11px]" style={{ color: C.muted }}>
                      {addonVatLabel(addon.vatRate, lang)}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 sm:justify-end">
                {quantity > 0 ? (
                  <span
                    className="inline-flex items-center gap-1.5 text-[13px] font-semibold"
                    style={{ color: C.forest }}
                  >
                    <Check size={14} aria-hidden="true" /> {f.chosen}
                  </span>
                ) : null}
                {quantity === 0 ? (
                  <button
                    type="button"
                    ref={keep(addButtons.current, addon.id)}
                    disabled={max < 1}
                    onClick={() => {
                      focusNext.current = { id: addon.id, control: "decrease" };
                      onChange(addon.id, 1);
                    }}
                    className="min-h-11 rounded-full border px-5 text-[13px] font-bold transition hover:bg-[#E9F0EC] disabled:cursor-not-allowed disabled:opacity-40"
                    style={{ borderColor: C.forest, color: C.forest }}
                    aria-label={`${t.add}: ${addon.name}`}
                  >
                    {t.add}
                  </button>
                ) : max === 1 ? (
                  <button
                    type="button"
                    ref={keep(decreaseButtons.current, addon.id)}
                    onClick={() => {
                      focusNext.current = { id: addon.id, control: "add" };
                      onChange(addon.id, 0);
                    }}
                    className="min-h-11 rounded-full border px-5 text-[13px] font-bold"
                    style={{ borderColor: C.forest, color: C.forest }}
                    aria-label={`${x.remove}: ${addon.name}`}
                  >
                    {x.remove}
                  </button>
                ) : (
                  <div
                    className="flex items-center gap-1 rounded-full border bg-white p-1"
                    style={{ borderColor: C.forest }}
                  >
                    <button
                      type="button"
                      ref={keep(decreaseButtons.current, addon.id)}
                      onClick={() => {
                        if (quantity === 1) focusNext.current = { id: addon.id, control: "add" };
                        onChange(addon.id, Math.max(0, quantity - 1));
                      }}
                      className="grid h-11 w-11 place-items-center rounded-full"
                      aria-label={`${t.decrease}: ${addon.name}`}
                    >
                      <Minus size={14} />
                    </button>
                    <span className="min-w-6 text-center text-[14px] font-bold" aria-live="polite">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      disabled={quantity >= max}
                      onClick={() => onChange(addon.id, Math.min(max, quantity + 1))}
                      className="grid h-11 w-11 place-items-center rounded-full disabled:opacity-30"
                      aria-label={`${t.increase}: ${addon.name}`}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
