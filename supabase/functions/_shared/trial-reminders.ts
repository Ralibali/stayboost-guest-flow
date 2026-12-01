import type { TrialReminder } from "./billing-access.ts";

/** The e-mail an owner gets about the end of the free trial. */
export function trialReminderEmail(
  kind: TrialReminder,
  placeName: string,
  appUrl: string,
): { subject: string; text: string } {
  const name = placeName.trim() || "din anläggning";
  const link = `${appUrl.replace(/\/+$/, "")}/app/installningar`;
  const sign = "\n\nHälsningar\nStayBoost";
  if (kind === "ended")
    return {
      subject: "Bokningssidan är pausad",
      text:
        `Hej!\n\nProvperioden för ${name} i StayBoost har slutat, så bokningssidan tar inte emot nya bokningar just nu. ` +
        `Dina uppgifter och bokningar finns kvar.\n\nVälj ett abonnemang, så öppnar sidan igen direkt:\n${link}` +
        sign,
    };
  const when = kind === "1d" ? "inom ett dygn" : "om 7 dagar";
  return {
    subject: kind === "1d" ? "Sista dagen av din provperiod" : "7 dagar kvar av din provperiod",
    text:
      `Hej!\n\nProvperioden för ${name} i StayBoost slutar ${when}. Välj ett abonnemang, så fortsätter bokningssidan att ta emot bokningar. ` +
      `Lägger du in kortet nu dras första betalningen först när provperioden slutar.\n\nVälj abonnemang:\n${link}` +
      sign,
  };
}
