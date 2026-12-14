import { describe, expect, it } from "vitest";
import { parsePreviewSearch, previewCart } from "./demo-preview";

describe("public booking example", () => {
  it("only accepts the three demo lengths and known tents", () => {
    for (const nights of [0, -1, 4, Infinity, "1.5", null, [2], "2e0", true]) {
      expect(parsePreviewSearch({ tent: "sjobris", nights })).toEqual({});
    }
    expect(parsePreviewSearch({ tent: "__proto__", nights: 1, extras: "fika" })).toEqual({});
    expect(parsePreviewSearch({})).toEqual({});
    expect(parsePreviewSearch({ tent: "sjobris", nights: "2" })).toEqual({
      tent: "sjobris",
      nights: 2,
    });
  });
  it("drops arbitrary query values and keeps each permitted choice once", () => {
    const search = parsePreviewSearch({
      tent: "naturkarnan",
      nights: 3,
      extras: "fika,frukost,fika,sen-utcheckning,invalid",
      total: 1,
      guests: -2,
    });
    expect(search).toEqual({ tent: "naturkarnan", nights: 3, extras: "sen-utcheckning,fika" });
    expect(previewCart(search)).toEqual({ "sen-utcheckning": 1, fika: 1 });
    expect(previewCart({})).toEqual({});
  });
});
