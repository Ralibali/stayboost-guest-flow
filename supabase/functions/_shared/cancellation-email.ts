// Confirmation to the guest and a notice to the host when a guest cancels.
// Plain text in the guest's booking language; the host always gets Swedish.

export type CancellationLang = "sv" | "en" | "de" | "da" | "no";

export interface CancellationEmailFacts {
  lang: CancellationLang;
  propertyName: string;
  guestName: string | null;
  unitName: string | null;
  checkin: string;
  checkout: string;
  paymentRef: string | null;
  paidAmount: number;
  refundAmount: number;
  method: "stripe" | "swish" | "none";
  /** "refunded": back with the guest; "pending": on its way; "none": nothing to return. */
  refund: "refunded" | "pending" | "none";
  guestPageUrl: string | null;
}

const LOCALE: Record<CancellationLang, string> = {
  sv: "sv-SE",
  en: "en-GB",
  de: "de-DE",
  da: "da-DK",
  no: "nb-NO",
};

const TEXT = {
  sv: {
    subject: (property: string) => `Avbokning bekräftad – ${property}`,
    hello: (name: string | null) => (name ? `Hej ${name}!` : "Hej!"),
    cancelled: "Din bokning är avbokad.",
    stay: "Vistelse",
    ref: "Bokningsnummer",
    refundCard: (amount: string) =>
      `Vi återbetalar ${amount} till kortet du betalade med. Det brukar synas på kontot inom 5–10 bankdagar.`,
    refundedCard: (amount: string) => `${amount} har återbetalats till kortet du betalade med.`,
    refundSwish: (amount: string) => `Vi swishar tillbaka ${amount} till dig inom kort.`,
    noRefund: "Enligt avbokningsvillkoren återbetalas inget belopp.",
    nothingPaid: "Ingen betalning hade dragits.",
    page: "Din gästsida",
    closing: "Välkommen tillbaka en annan gång!",
  },
  en: {
    subject: (property: string) => `Cancellation confirmed – ${property}`,
    hello: (name: string | null) => (name ? `Hi ${name},` : "Hi,"),
    cancelled: "Your booking has been cancelled.",
    stay: "Stay",
    ref: "Booking reference",
    refundCard: (amount: string) =>
      `We are refunding ${amount} to the card you paid with. It usually shows on your account within 5–10 business days.`,
    refundedCard: (amount: string) => `${amount} has been refunded to the card you paid with.`,
    refundSwish: (amount: string) => `We will send ${amount} back to you by Swish shortly.`,
    noRefund: "Under the cancellation terms, no amount is refunded.",
    nothingPaid: "No payment had been taken.",
    page: "Your guest page",
    closing: "We hope to welcome you another time!",
  },
  de: {
    subject: (property: string) => `Stornierung bestätigt – ${property}`,
    hello: (name: string | null) => (name ? `Hallo ${name},` : "Hallo,"),
    cancelled: "Ihre Buchung wurde storniert.",
    stay: "Aufenthalt",
    ref: "Buchungsnummer",
    refundCard: (amount: string) =>
      `Wir erstatten ${amount} auf die Karte, mit der Sie bezahlt haben. Der Betrag ist meist innerhalb von 5–10 Bankarbeitstagen sichtbar.`,
    refundedCard: (amount: string) =>
      `${amount} wurden auf die Karte erstattet, mit der Sie bezahlt haben.`,
    refundSwish: (amount: string) => `Wir überweisen Ihnen ${amount} in Kürze per Swish zurück.`,
    noRefund: "Gemäß den Stornierungsbedingungen wird kein Betrag erstattet.",
    nothingPaid: "Es war noch keine Zahlung erfolgt.",
    page: "Ihre Gästeseite",
    closing: "Wir freuen uns, Sie ein anderes Mal begrüßen zu dürfen!",
  },
  da: {
    subject: (property: string) => `Afbestilling bekræftet – ${property}`,
    hello: (name: string | null) => (name ? `Hej ${name}!` : "Hej!"),
    cancelled: "Din booking er afbestilt.",
    stay: "Ophold",
    ref: "Bookingnummer",
    refundCard: (amount: string) =>
      `Vi tilbagebetaler ${amount} til det kort, du betalte med. Det plejer at kunne ses på kontoen inden for 5–10 bankdage.`,
    refundedCard: (amount: string) => `${amount} er tilbagebetalt til det kort, du betalte med.`,
    refundSwish: (amount: string) => `Vi sender ${amount} tilbage til dig via Swish om kort tid.`,
    noRefund: "Ifølge afbestillingsbetingelserne tilbagebetales intet beløb.",
    nothingPaid: "Der var ikke trukket nogen betaling.",
    page: "Din gæsteside",
    closing: "Velkommen tilbage en anden gang!",
  },
  no: {
    subject: (property: string) => `Avbestilling bekreftet – ${property}`,
    hello: (name: string | null) => (name ? `Hei ${name}!` : "Hei!"),
    cancelled: "Bestillingen din er avbestilt.",
    stay: "Opphold",
    ref: "Bestillingsnummer",
    refundCard: (amount: string) =>
      `Vi tilbakebetaler ${amount} til kortet du betalte med. Det pleier å vises på kontoen innen 5–10 virkedager.`,
    refundedCard: (amount: string) => `${amount} er tilbakebetalt til kortet du betalte med.`,
    refundSwish: (amount: string) => `Vi sender ${amount} tilbake til deg med Swish snart.`,
    noRefund: "Etter avbestillingsvilkårene tilbakebetales ikke noe beløp.",
    nothingPaid: "Ingen betaling var trukket.",
    page: "Din gjesteside",
    closing: "Velkommen tilbake en annen gang!",
  },
} as const;

const kronor = (amount: number, lang: CancellationLang) =>
  `${amount.toLocaleString(LOCALE[lang])} kr`;

const day = (iso: string, lang: CancellationLang) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(LOCALE[lang], {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

function refundLine(facts: CancellationEmailFacts): string {
  const t = TEXT[facts.lang];
  if (facts.paidAmount === 0) return t.nothingPaid;
  if (facts.refundAmount === 0 || facts.refund === "none") return t.noRefund;
  const amount = kronor(facts.refundAmount, facts.lang);
  if (facts.method === "swish") return t.refundSwish(amount);
  return facts.refund === "refunded" ? t.refundedCard(amount) : t.refundCard(amount);
}

export function guestCancellationEmail(facts: CancellationEmailFacts): {
  subject: string;
  text: string;
} {
  const t = TEXT[facts.lang];
  const lines = [
    t.hello(facts.guestName),
    "",
    t.cancelled,
    "",
    `${t.stay}: ${day(facts.checkin, facts.lang)} – ${day(facts.checkout, facts.lang)}${facts.unitName ? ` · ${facts.unitName}` : ""}`,
    ...(facts.paymentRef ? [`${t.ref}: ${facts.paymentRef}`] : []),
    "",
    refundLine(facts),
    ...(facts.guestPageUrl ? ["", `${t.page}: ${facts.guestPageUrl}`] : []),
    "",
    t.closing,
    facts.propertyName,
  ];
  return { subject: t.subject(facts.propertyName), text: lines.join("\n") };
}

export function hostCancellationEmail(facts: CancellationEmailFacts): {
  subject: string;
  text: string;
} {
  const sv = (iso: string) => day(iso, "sv");
  const guest = facts.guestName ?? "En gäst";
  const refund =
    facts.paidAmount === 0
      ? "Ingen betalning hade dragits."
      : facts.refundAmount === 0
        ? `Ingen återbetalning enligt villkoren. Ni behåller ${kronor(facts.paidAmount, "sv")}.`
        : facts.method === "swish"
          ? `Swisha tillbaka ${kronor(facts.refundAmount, "sv")} och bekräfta det på bokningen i StayBoost.`
          : facts.refund === "refunded"
            ? `${kronor(facts.refundAmount, "sv")} har återbetalats automatiskt via Stripe.`
            : `Återbetalning av ${kronor(facts.refundAmount, "sv")} via Stripe är startad. Kontrollera bokningen i StayBoost om den inte blir klar.`;
  const lines = [
    `${guest} har avbokat via gästsidan.`,
    "",
    `Vistelse: ${sv(facts.checkin)} – ${sv(facts.checkout)}${facts.unitName ? ` · ${facts.unitName}` : ""}`,
    ...(facts.paymentRef ? [`Bokningsnummer: ${facts.paymentRef}`] : []),
    `Betalt: ${kronor(facts.paidAmount, "sv")}`,
    "",
    refund,
    "",
    "Datumen är lediga igen och bokningskanalerna uppdateras automatiskt.",
  ];
  return {
    subject: `Avbokning: ${guest}, ${sv(facts.checkin)} – ${facts.propertyName}`,
    text: lines.join("\n"),
  };
}
