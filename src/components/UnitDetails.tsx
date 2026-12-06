import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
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

export function UnitDetails({ unit, lang }: { unit: EngineUnit; lang: Lang }) {
  const [index, setIndex] = useState(0);
  const images = unitDisplayImages(unit);
  const selected = Math.min(index, Math.max(0, images.length - 1));
  const image = images[selected];
  const text = labels[lang];
  const move = (delta: number) => setIndex((selected + delta + images.length) % images.length);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="min-h-11 w-full border-t px-4 py-3 text-left text-[13px] font-semibold underline underline-offset-4"
          style={{ color: "var(--booking-accent, #173D2E)" }}
        >
          {image ? text.photosAndDetails : text.details}
        </button>
      </DialogTrigger>
      <DialogContent
        className="top-[calc(var(--sb-vp-top,0px)_+_var(--sb-vp-height,100dvh)/2)] max-h-[calc(var(--sb-vp-height,100dvh)*0.9)] max-w-2xl overflow-y-auto rounded-[24px] bg-white p-5 sm:p-7"
        aria-describedby={unit.description ? `unit-description-${unit.id}` : undefined}
      >
        <DialogTitle className="pr-7 font-[Fraunces] text-2xl leading-snug">
          {unit.name}
        </DialogTitle>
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
              <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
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
          <DialogDescription
            id={`unit-description-${unit.id}`}
            className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-[#17231D]"
          >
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
      </DialogContent>
    </Dialog>
  );
}
