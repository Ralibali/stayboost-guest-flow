import { expect, it } from "vitest";
import { propertyLinks, wantsPropertyPage } from "./property-page";

it("keeps the guest page separate from calendar links and embed codes", () => {
  const links = propertyLinks("grona-garden", 'Gården "Sol" & <Sjö>');
  expect(links.page).toBe("https://stayboost.se/boka/grona-garden?view=stay");
  expect(links.calendar).toBe("https://stayboost.se/boka/grona-garden");
  expect(links.embed).toContain('src="' + links.calendar + '"');
  expect(links.embed).toContain("Gården &quot;Sol&quot; &amp; &lt;Sjö&gt;");
  expect(links.embed).not.toContain("view=stay");
  expect(propertyLinks("a/b?test", "Firma", "en").calendar).toBe(
    "https://stayboost.se/boka/a%2Fb%3Ftest?lang=en",
  );
  expect(wantsPropertyPage(new URL(propertyLinks("stuga", "Stuga", "de").page).search, false)).toBe(
    true,
  );
});

it("never puts a showcase ahead of a checkout return, embed or direct accommodation link", () => {
  expect(wantsPropertyPage("?view=stay", true)).toBe(false);
  for (const search of [
    "",
    "?view=stay&payment=paid",
    "?view=stay&embed=goglamping",
    "?view=stay&unit=b",
  ]) {
    expect(wantsPropertyPage(search, false)).toBe(false);
  }
});
