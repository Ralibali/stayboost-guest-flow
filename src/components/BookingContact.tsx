import { useRef, useState, type FormEvent } from "react";
import { validateChatInput } from "../../supabase/functions/_shared/chat";
import type { BookingContactInfo } from "@/lib/booking-offer";
import type { Lang } from "@/lib/boka-i18n";
import { SUPABASE_URL } from "@/lib/supabase-config";

const copy = {
  sv: {
    ask: "Fråga boendet om en vistelse",
    email: "Din e-post",
    message: "Din fråga",
    send: "Skicka förfrågan",
    sent: "Boendet har fått din fråga och kan svara via e-post.",
    error: "Vi kunde inte bekräfta att frågan kom fram. Du kan också kontakta boendet direkt.",
    invalid: "Ange din e-postadress och skriv en fråga.",
  },
  en: {
    ask: "Ask the property about a stay",
    email: "Your email",
    message: "Your question",
    send: "Send enquiry",
    sent: "The property has received your enquiry and can reply by email.",
    error: "We could not confirm delivery. You can also contact the property directly.",
    invalid: "Enter your email address and a question.",
  },
  de: {
    ask: "Die Unterkunft zu einem Aufenthalt fragen",
    email: "Ihre E-Mail-Adresse",
    message: "Ihre Frage",
    send: "Anfrage senden",
    sent: "Die Unterkunft hat Ihre Anfrage erhalten und kann per E-Mail antworten.",
    error:
      "Der Eingang konnte nicht bestätigt werden. Sie können die Unterkunft auch direkt kontaktieren.",
    invalid: "Geben Sie Ihre E-Mail-Adresse und Ihre Frage ein.",
  },
  da: {
    ask: "Spørg overnatningsstedet om et ophold",
    email: "Din e-mail",
    message: "Dit spørgsmål",
    send: "Send forespørgsel",
    sent: "Overnatningsstedet har modtaget dit spørgsmål og kan svare via e-mail.",
    error: "Vi kunne ikke bekræfte modtagelsen. Du kan også kontakte stedet direkte.",
    invalid: "Angiv din e-mailadresse, og skriv dit spørgsmål.",
  },
  no: {
    ask: "Spør overnattingsstedet om et opphold",
    email: "Din e-post",
    message: "Ditt spørsmål",
    send: "Send forespørsel",
    sent: "Overnattingsstedet har mottatt spørsmålet og kan svare på e-post.",
    error: "Vi kunne ikke bekrefte mottaket. Du kan også kontakte stedet direkte.",
    invalid: "Oppgi e-postadressen din og skriv et spørsmål.",
  },
};

export function BookingContact({
  contact,
  slug,
  lang,
}: {
  contact: BookingContactInfo;
  slug: string;
  lang: Lang;
}) {
  const t = copy[lang];
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error" | "invalid">("idle");
  const pending = useRef(false);
  const dial = contact.contactPhone?.replace(/[\s().-]/g, "") ?? "";
  const phone = /^\+?\d{5,15}$/.test(dial) ? dial : null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || status === "sent") return;
    const fields = new FormData(event.currentTarget);
    const enquiry = {
      slug,
      email: String(fields.get("email") ?? ""),
      message: String(fields.get("message") ?? ""),
      company: String(fields.get("company") ?? ""),
      pageUrl: window.location.origin + window.location.pathname,
    };
    if (!validateChatInput(enquiry)) {
      setStatus("invalid");
      return;
    }
    pending.current = true;
    setStatus("sending");
    try {
      const response = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/chat-message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(enquiry),
        signal: AbortSignal.timeout(20000),
      });
      setStatus(response.ok && (await response.json())?.ok === true ? "sent" : "error");
    } catch {
      setStatus("error");
    } finally {
      pending.current = false;
    }
  }
  return (
    <div className="mt-4 space-y-3">
      {contact.contactEmail && (
        <a className="block break-all underline" href={`mailto:${contact.contactEmail}`}>
          {contact.contactEmail}
        </a>
      )}
      {phone && (
        <a className="block underline" href={`tel:${phone}`}>
          {contact.contactPhone}
        </a>
      )}
      {contact.acceptsInquiries && (
        <details className="rounded-xl border border-line p-4 text-left">
          <summary className="cursor-pointer font-semibold">{t.ask}</summary>
          {status === "sent" ? (
            <p role="status" className="mt-4">
              {t.sent}
            </p>
          ) : (
            <form className="mt-4 space-y-3" onSubmit={submit} aria-busy={status === "sending"}>
              <label className="block text-sm">
                {t.email}
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={200}
                  required
                  className="inp mt-1"
                />
              </label>
              <label className="block text-sm">
                {t.message}
                <textarea
                  name="message"
                  required
                  minLength={2}
                  maxLength={2000}
                  rows={3}
                  className="inp mt-1"
                />
              </label>
              <input name="company" tabIndex={-1} autoComplete="off" hidden />
              {(status === "error" || status === "invalid") && (
                <p className="text-sm text-red-700" role="alert">
                  {status === "invalid" ? t.invalid : t.error}
                </p>
              )}
              <button disabled={status === "sending"} className="btn-primary min-h-11 !rounded-xl">
                {t.send}
              </button>
            </form>
          )}
        </details>
      )}
    </div>
  );
}
