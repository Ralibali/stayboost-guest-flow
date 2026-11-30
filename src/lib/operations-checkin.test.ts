import { describe, expect, it } from "vitest";
import {
  checkInRequestIds,
  MAX_CHECK_IN_IDS,
} from "../../supabase/functions/_shared/operations-checkin";

const id = (n: number) => `${String(n).padStart(8, "0")}-1d2c-4f3e-9a8b-7c6d5e4f3a2b`;

describe("checkInRequestIds", () => {
  it("accepts up to twenty booking ids, without repeats", () => {
    expect(checkInRequestIds({ ids: [id(1), id(2).toUpperCase(), id(2)] })).toEqual([id(1), id(2)]);
    expect(
      checkInRequestIds({ ids: Array.from({ length: MAX_CHECK_IN_IDS }, (_, n) => id(n)) }),
    ).toHaveLength(20);
  });

  it("refuses anything else", () => {
    for (const body of [
      null,
      "x",
      [],
      {},
      { ids: [] },
      { ids: id(1) },
      { ids: [id(1), 42] },
      { ids: [id(1), "SB-0B6F2A4E1D"] },
      { ids: [`${id(1)}' or 1=1`] },
      { ids: Array.from({ length: 21 }, (_, n) => id(n)) },
    ])
      expect(checkInRequestIds(body)).toBeNull();
  });
});
