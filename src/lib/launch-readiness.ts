export type LaunchReadiness = {
  stripeConfigured: boolean;
  stripeWebhookConfigured: boolean;
  emailConfigured: boolean;
  smsConfigured: boolean;
  enabledSmsTemplates: number;
  paymentCheck?:
    | { status: "waiting" | "unavailable" | "unconfirmed" | "receipt_missing" }
    | { status: "verified"; paidAt: string };
};

export function isLaunchReadiness(value: unknown): value is LaunchReadiness {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<LaunchReadiness>;
  return (
    [
      data.stripeConfigured,
      data.stripeWebhookConfigured,
      data.emailConfigured,
      data.smsConfigured,
    ].every((field) => typeof field === "boolean") &&
    Number.isSafeInteger(data.enabledSmsTemplates) &&
    (data.enabledSmsTemplates ?? -1) >= 0
  );
}

export function paymentCheckText(check: LaunchReadiness["paymentCheck"]) {
  const unavailable = "Betalningen kunde inte kontrolleras. Välj Uppdatera för att försöka igen.";
  switch (check?.status) {
    case "waiting":
      return "Ingen betald direktbokning via Stripe ännu. När en gäst har betalat kan du kontrollera betalningen och kvittot här.";
    case "unconfirmed":
      return "Bokningen är markerad som betald, men Stripe-bekräftelsen saknas. Kontrollera betalningen i Stripe innan du går vidare.";
    case "receipt_missing":
      return "Stripe har bekräftat betalningen. Kontrollera kvittouppgifterna och att bokningens delbelopp stämmer med det betalda beloppet.";
    case "verified": {
      if (typeof check.paidAt !== "string" || !Number.isFinite(Date.parse(check.paidAt)))
        return unavailable;
      const date = new Intl.DateTimeFormat("sv-SE", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Europe/Stockholm",
      }).format(new Date(check.paidAt));
      return (
        "Stripe bekräftade betalningen den " + date + ". Kvittot kan skapas och beloppet stämmer."
      );
    }
    default:
      return unavailable;
  }
}
export function smsLaunchReadiness(data: LaunchReadiness | null) {
  const required = data != null && data.enabledSmsTemplates > 0;
  return {
    required,
    ok: data != null && (!required || data.smsConfigured),
    label:
      data?.enabledSmsTemplates === 0
        ? "Inga aktiva gästmeddelanden använder SMS"
        : "SMS för aktiva gästmeddelanden anslutet",
  };
}
