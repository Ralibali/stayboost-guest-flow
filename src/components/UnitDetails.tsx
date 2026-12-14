import { useState, useRef, useEffect, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Images } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { EngineUnit } from "@/lib/booking-offer";
import type { Lang } from "@/lib/boka-i18n";
import { unitAmenityLabel, unitDisplayImages } from "../../supabase/functions/_shared/unit-content";

const labels = {
  sv: {
    close: "Stäng",
    photosAndDetails: "Se alla bilder och läs mer",
    details: "Läs mer om boendet",
    gallery: "Bilder på boendet",
    previous: "Föregående bild",
    next: "Nästa bild",
    amenities: "Alla bekvämligheter",
    image: "Bild",
    of: "av",
  },
  en: {
    close: "Close",
    photosAndDetails: "See all photos and details",
    details: "View accommodation details",
    gallery: "Accommodation photos",
    previous: "Previous photo",
    next: "Next photo",
    amenities: "All amenities",
    image: "Photo",
    of: "of",
  },
  de: {
    close: "Schließen",
    photosAndDetails: "Alle Bilder und Details ansehen",
    details: "Details zur Unterkunft ansehen",
    gallery: "Bilder der Unterkunft",
    previous: "Vorheriges Bild",
    next: "Nächstes Bild",
    amenities: "Alle Ausstattungsmerkmale",
    image: "Bild",
    of: "von",
  },
  da: {
    close: "Luk",
    photosAndDetails: "Se alle billeder og læs mere",
    details: "Læs mere om overnatningsstedet",
    gallery: "Billeder af overnatningsstedet",
    previous: "Forrige billede",
    next: "Næste billede",
    amenities: "Alle faciliteter",
    image: "Billede",
    of: "af",
  },
  no: {
    close: "Lukk",
    photosAndDetails: "Se alle bilder og les mer",
    details: "Les mer om overnattingsstedet",
    gallery: "Bilder av overnattingsstedet",
    previous: "Forrige bilde",
    next: "Neste bilde",
    amenities: "Alle fasiliteter",
    image: "Bilde",
    of: "av",
  },
};

export type StayContent = Pick<
  EngineUnit,
  "id" | "name" | "imageUrl" | "gallery" | "description" | "amenities"
>;

export function UnitDetails({
  unit,
  lang,
  children,
  action,
}: {
  unit: StayContent;
  lang: Lang;
  children?: (details: ReactNode) => ReactNode;
  action?: { label: string; price: string; select: () => void };
}) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [index, setIndex] = useState(0);
  const images = unitDisplayImages(unit);
  const selected = Math.min(index, Math.max(0, images.length - 1));
  const image = images[selected];
  const thumbs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Only move the filmstrip. scrollIntoView would also move the embedded page.
    const strip = thumbs.current;
    const active = strip?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!open || !strip || !active) return;
    const box = strip.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < box.left) strip.scrollLeft += item.left - box.left;
    else if (item.right > box.right) strip.scrollLeft += item.right - box.right;
  }, [open, selected]);
  const text = labels[lang];
  const move = (delta: number) => setIndex((selected + delta + images.length) % images.length);
  const trigger =
    image || unit.description || unit.amenities.length ? (
      <button
        type="button"
        className="sb-read-more min-h-11 text-left text-[13px] font-semibold underline underline-offset-4"
        style={{ color: "var(--booking-accent, #173D2E)" }}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          opener.current = event.currentTarget;
          setOpen(true);
        }}
      >
        {image ? text.photosAndDetails : text.details}
      </button>
    ) : null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {children && image && (
        <div className="sb-tent-media">
          <DialogTrigger asChild>
            <button
              type="button"
              className="sb-tent-main"
              aria-label={text.gallery + " · " + unit.name}
              onClick={(event) => {
                opener.current = event.currentTarget;
              }}
            >
              <img src={image.url} alt={image.altText || unit.name} loading="lazy" />
              <span>
                <Images size={15} aria-hidden="true" />
                {selected + 1} / {images.length}
              </span>
            </button>
          </DialogTrigger>
          {images.length > 1 && (
            <div className="sb-tent-thumbs">
              {images.slice(0, 3).map((photo, i) => (
                <button
                  type="button"
                  key={photo.id}
                  onClick={() => setIndex(i)}
                  aria-pressed={i === selected}
                  aria-label={
                    unit.name +
                    " · " +
                    text.image +
                    " " +
                    (i + 1) +
                    " " +
                    text.of +
                    " " +
                    images.length
                  }
                >
                  <img alt="" src={photo.url} loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {children ? children(trigger) : trigger}
      <DialogContent
        closeLabel={text.close}
        onOpenAutoFocus={(event) => {
          // Don't scroll the parent page as the portal takes focus.
          const content = event.currentTarget;
          if (!(content instanceof HTMLElement)) return;
          const target = content.querySelector<HTMLElement>('[role="group"]') ?? content;
          event.preventDefault();
          target.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => {
          if (opener.current?.isConnected) {
            event.preventDefault();
            opener.current.focus({ preventScroll: true });
          }
        }}
        className="sb-tent-dialog top-[calc(var(--sb-vp-top,0px)_+_var(--sb-vp-height,100dvh)/2)] max-h-[calc(var(--sb-vp-height,100dvh)*0.9)] w-[calc(100%-24px)] max-w-3xl overflow-hidden rounded-[18px] bg-white p-0"
        {...(unit.description ? {} : { "aria-describedby": undefined })}
      >
        <DialogTitle className="px-4 py-3 pr-14 font-[Fraunces] text-2xl leading-snug">
          {unit.name}
        </DialogTitle>
        <div className="sb-tent-scroll">
          {image && (
            <div
              role="group"
              aria-roledescription="carousel"
              aria-label={text.gallery}
              tabIndex={0}
              className="rounded-xl outline-offset-4"
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft") {
                  event.preventDefault();
                  move(-1);
                }
                if (event.key === "ArrowRight") {
                  event.preventDefault();
                  move(1);
                }
                if (event.key === "Home") {
                  event.preventDefault();
                  setIndex(0);
                }
                if (event.key === "End") {
                  event.preventDefault();
                  setIndex(images.length - 1);
                }
              }}
            >
              <img
                src={image.url}
                alt={image.altText || `${unit.name} · ${text.image} ${selected + 1}`}
                onTouchStart={(event) => {
                  const point = event.touches[0];
                  touch.current =
                    event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
                }}
                onTouchCancel={() => {
                  touch.current = null;
                }}
                onTouchEnd={(event) => {
                  const start = touch.current;
                  touch.current = null;
                  if (!start || images.length < 2) return;
                  const end = event.changedTouches[0];
                  const dx = end.clientX - start.x;
                  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(end.clientY - start.y) * 1.5)
                    move(dx < 0 ? 1 : -1);
                }}
                className="max-h-[calc(var(--sb-vp-height,100dvh)*0.5)] w-full rounded-xl bg-[#F4F2ED] object-contain"
              />
              <div className="mt-2 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={images.length < 2}
                  onClick={() => move(-1)}
                  aria-label={text.previous}
                  className="grid h-11 w-11 place-items-center rounded-full border disabled:opacity-30"
                >
                  <ChevronLeft size={18} />
                </button>
                <span aria-live="polite" aria-atomic="true" className="text-[12px]">
                  {text.image} {selected + 1} {text.of} {images.length}
                </span>
                <button
                  type="button"
                  disabled={images.length < 2}
                  onClick={() => move(1)}
                  aria-label={text.next}
                  className="grid h-11 w-11 place-items-center rounded-full border disabled:opacity-30"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              {images.length > 1 && (
                <div ref={thumbs} className="mt-3 flex gap-2 overflow-x-auto pb-2">
                  {images.map((item, position) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setIndex(position)}
                      aria-label={`${text.image} ${position + 1} ${text.of} ${images.length}`}
                      aria-pressed={position === selected}
                      className={`shrink-0 rounded-lg border-2 p-0.5 ${position === selected ? "border-[#191D19]" : "border-transparent"}`}
                    >
                      <img
                        src={item.url}
                        alt=""
                        loading="lazy"
                        className="h-14 w-20 rounded-md object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {unit.description && (
            <DialogDescription className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#17231D]">
              {unit.description}
            </DialogDescription>
          )}
          {unit.amenities.length > 0 && (
            <section>
              <h3 className="text-[14px] font-bold">{text.amenities}</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {unit.amenities.map((amenity, position) => (
                  <li
                    key={`${amenity}-${position}`}
                    className="rounded-full bg-[#F2F2EF] px-3 py-1.5 text-[12px] text-[#656765]"
                  >
                    {unitAmenityLabel(amenity, lang)}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        {action && (
          <div className="sb-dialog-book">
            <strong>{action.price}</strong>
            <button
              type="button"
              className="sb-tent-select"
              onClick={() => {
                setOpen(false);
                action.select();
              }}
            >
              {action.label}
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
