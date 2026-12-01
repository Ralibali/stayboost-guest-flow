import { describe, expect, it } from "vitest";
import { trialReminderEmail } from "../../supabase/functions/_shared/trial-reminders";

describe("trial reminder e-mails", () => {
  it("say when the trial ends, keep free days and link to the plans", () => {
    const week = trialReminderEmail("7d", "Bergs Glamping", "https://stayboost.se/");
    expect(week.subject).toBe("7 dagar kvar av din provperiod");
    expect(week.text).toContain("Provperioden för Bergs Glamping i StayBoost slutar om 7 dagar");
    expect(week.text).toContain("dras första betalningen först när provperioden slutar");
    expect(week.text).toContain("https://stayboost.se/app/installningar");
    expect(trialReminderEmail("1d", "X", "https://stayboost.se").subject).toBe(
      "Sista dagen av din provperiod",
    );
  });

  it("tell the owner the booking page is paused and that nothing is lost", () => {
    const ended = trialReminderEmail("ended", " ", "https://stayboost.se");
    expect(ended.subject).toBe("Bokningssidan är pausad");
    expect(ended.text).toContain("Provperioden för din anläggning");
    expect(ended.text).toContain("Dina uppgifter och bokningar finns kvar");
  });
});
