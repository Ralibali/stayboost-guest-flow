import type { Lang } from "./boka-i18n";
import { bookingAddonAvailableForUnit, type EngineAddon, type EngineUnit } from "./booking-offer";

const labels = {
  sv: ["Kaffe och te", "Gemensam dusch ca 150 m bort", "Husdjur som tillval"],
  en: ["Coffee and tea", "Shared shower about 150 m away", "Pets as an extra"],
  de: ["Kaffee und Tee", "Gemeinschaftsdusche ca. 150 m entfernt", "Haustiere als Zusatzoption"],
  da: ["Kaffe og te", "Fælles bruser ca. 150 m væk", "Kæledyr som tilvalg"],
  no: ["Kaffe og te", "Felles dusj ca. 150 m unna", "Kjæledyr som tilvalg"],
};

/** Berg's service building is separate from the tents. Never imply laundry or Wi-Fi is included. */
export function glampingAmenities(unit: EngineUnit, addons: EngineAddon[], lang: Lang) {
  const [coffee, shower, pets] = labels[lang];
  const amenities = unit.amenities
    .filter((item) => !/^(?:wi[- ]?fi|tvättmaskin|husdjur tillåts)$/i.test(item.trim()))
    .map((item) => (item === "Dusch" ? shower : item === "Kaffemaskin" ? coffee : item));

  // The old pet tag only appeared on one tent. Advertise the option before date
  // selection only if the published add-on is unrestricted by season for this unit.
  if (
    addons.some(
      (addon) =>
        /^husdjur$/i.test(addon.name.trim()) &&
        addon.maxQuantity > 0 &&
        !addon.availableFrom &&
        !addon.availableTo &&
        bookingAddonAvailableForUnit(addon, unit.id, unit.partyPricingEnabled),
    )
  )
    amenities.push(pets);
  return amenities;
}
