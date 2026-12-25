import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Bokningskollen } from "./Bokningskollen";
import { checklist, report, summary } from "@/lib/bokningskollen";

describe("Bokningskollen", () => {
  it("erbjuder hela checklistan innan värden har svarat", () => {
    const html = renderToStaticMarkup(<Bokningskollen />);
    expect(html).toContain("Ladda ner (.txt)");
    expect(html).toContain("0 av 5 testade");
    expect(html).toContain("1 490 kr exkl. moms");
    expect(html).toContain("mailto:info@auroramedia.se?subject=");
    expect(html).not.toContain("<form");
    expect(report([]).match(/Ej testat/g)).toHaveLength(checklist.length);
  });
  it("skiljer oprövat från fungerande och räknar bara genomförda prov", () => {
    expect(summary(["Fungerar", "Ej testat", "Fungerar"])).toEqual({
      tried: 2,
      message: "3 steg kvar att testa.",
    });
    expect(summary(checklist.map(() => "Fungerar"))).toEqual({
      tried: 5,
      message: "Du har markerat alla steg som fungerande.",
    });
  });
  it("visar stopp även när alla steg har testats och sparar rätt råd på rätt rad", () => {
    const results = ["Fungerar", "Stopp", "Fungerar", "Stopp", "Fungerar"] as const;
    expect(summary(results).message).toContain("2 stopp");
    expect(summary(["Stopp"]).message).toContain("1 stopp");
    const text = report(results);
    expect(text).toContain(summary(results).message);
    expect(text).toContain(checklist[1].hint);
    expect(text).toContain(checklist[3].hint);
    expect(text).toContain("testmiljö");
  });
});
