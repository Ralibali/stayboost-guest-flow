import type { EngineAddon } from "./booking-offer";

export type AssistantStay = {
  scope: string;
  checkin: string;
  checkout: string;
};

export function extraDisplayTotal(addon: EngineAddon, quantity: number, nights: number) {
  return addon.price * Math.max(quantity, 1) * (addon.priceType === "per_night" ? nights : 1);
}

const normalize = (s: string) =>
  s
    .normalize("NFC")
    .toLocaleLowerCase("sv")
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();

const topics = [
  /\b(hund|hundar|hunden|hundarna|hundavgift|husdjur|husdjuret|husdjursavgift|katt|katten|katter|pet|pets)\b/,
  /\b(frukost|frukosten|frukostkorg|frukostpaket|breakfast)\b/,
  /\b(fika|fikakorg|fikapaket)\b/,
  /\b(sen|senare|late) (utcheckning|check out|checkout|avresa)|(?:\bchecka ut|åka hem|\bstanna) (senare|sent|längre)\b/,
  /\b(tidig|tidigare|early) (incheckning|check in|checkin|ankomst)|\b(checka in|komma) (tidigare|tidigt)\b/,
];

const checkin =
  /\b(incheckning|incheckningen|ankomst|checka in|checkar (?:vi|man|jag) in|anlända|får vi komma|check in|checkin)\b/;
const checkout =
  /\b(utcheckning|utcheckningen|avresa|checka ut|checkar (?:vi|man|jag) ut|lämna (?:boendet|tältet|stugan)|check out|checkout)\b/;
const clock = /^([01]\d|2[0-3]):[0-5]\d(?::00)?$/;
const unknown = "Jag hittar inget säkert svar här. Fråga boendet innan du bokar.";

type Answer = { text: string; matches: EngineAddon[] };

// Search only the extras in this exact list. Never infer availability, permission,
// terms, payment or a booking change from the guest's question or an extra's name.
export function answerGuest(question: string, stay: AssistantStay, addons: EngineAddon[]): Answer {
  const q = normalize(question.slice(0, 200));
  const noMatch = { text: unknown, matches: [] };
  if (
    !q ||
    /avbok|återbetal|refund|portkod|dörrkod|lösenord|kortnummer|allerg|ingår|garanti|betala|faktura|bokningsnummer/.test(
      q,
    )
  ) {
    return noMatch;
  }
  const visible = addons.filter(
    (a) =>
      a.maxQuantity >= 1 &&
      a.price >= 0 &&
      Number.isFinite(a.price) &&
      a.pricingRole !== "manual_child_price",
  );
  const requested = topics.filter((re) => re.test(q));
  if (requested.some((re) => !visible.some((a) => re.test(normalize(a.name))))) return noMatch;
  const matches = requested.length
    ? visible.filter((a) => requested.some((re) => re.test(normalize(a.name))))
    : visible.filter((a) => {
        const name = normalize(a.name);
        return name.length >= 3 && (" " + q + " ").includes(" " + name + " ");
      });
  if (
    requested.length ||
    matches.length ||
    /^(tillval|vilka tillval finns|vad kostar tillvalen)$/.test(q)
  ) {
    const found = requested.length || matches.length ? matches : visible;
    if (!found.length) return noMatch;
    return {
      text: "Priset gäller hela vistelsen. Läs villkoren i listan innan du väljer.",
      matches: found,
    };
  }
  const times = [];
  if (checkin.test(q) && clock.test(stay.checkin)) {
    times.push("Incheckning från kl. " + stay.checkin.slice(0, 5) + ".");
  }
  if (checkout.test(q) && clock.test(stay.checkout)) {
    times.push("Ordinarie utcheckning kl. " + stay.checkout.slice(0, 5) + ".");
  }
  return times.length ? { text: times.join(" "), matches: [] } : noMatch;
}
