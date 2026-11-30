import { Mail, MessageSquare, Phone } from "lucide-react";
import { dialable, mailHref, smsHref } from "@/lib/booking-details";

/**
 * Call, text or e-mail the guest with one tap. Missing details show as a
 * quiet hint instead of a dead button.
 */
export function ContactActions({
  phone,
  email,
  emailSubject = "",
  compact = false,
}: {
  phone: string | null;
  email: string | null;
  emailSubject?: string;
  /** Round icon buttons, for rows in a list. */
  compact?: boolean;
}) {
  const number = dialable(phone);
  const sms = smsHref(phone);
  const mail = mailHref(email, emailSubject);
  const base = compact
    ? "grid h-10 w-10 place-items-center rounded-full border border-black/[0.08] bg-white text-[#2d684c] transition hover:border-[#2d684c]"
    : "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-black/[0.09] bg-white px-3 text-[13px] font-bold text-[#173c2b] transition hover:border-[#2d684c] sm:flex-none";
  if (!number && !mail)
    return compact ? null : (
      <p className="text-[12px] text-[color:var(--ink)]/45">
        Ingen telefon eller e-post. Lägg till under Ändra bokning.
      </p>
    );
  return (
    <div className={compact ? "flex gap-1.5" : "flex flex-wrap gap-2"}>
      {number ? (
        <a href={`tel:${number}`} className={base} aria-label={`Ring ${phone}`}>
          <Phone size={compact ? 15 : 14} />
          {compact ? null : "Ring"}
        </a>
      ) : null}
      {sms ? (
        <a href={sms} className={base} aria-label={`Skicka sms till ${phone}`}>
          <MessageSquare size={compact ? 15 : 14} />
          {compact ? null : "Sms"}
        </a>
      ) : null}
      {mail ? (
        <a href={mail} className={base} aria-label={`Mejla ${email}`}>
          <Mail size={compact ? 15 : 14} />
          {compact ? null : "Mejla"}
        </a>
      ) : null}
    </div>
  );
}
