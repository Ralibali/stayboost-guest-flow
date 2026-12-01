import { expect, it } from "vitest";
import type { BookkeepingRow } from "./bookkeeping-export";
import { bookkeepingSie, defaultAccounts } from "./bookkeeping-sie";

const row: BookkeepingRow = {
  date: "2026-11-30",
  type: "payment",
  reference: "ref-1",
  method: "Kort",
  guest: "Privat namn",
  unit: "",
  checkin: "",
  checkout: "",
  amount: 237,
  note: "",
  vat: { 0: { net: 0, vat: 0 }, 12: { net: 100, vat: 12 }, 25: { net: 100, vat: 25 } },
};
const make = (input: BookkeepingRow) => bookkeepingSie([input], "Ö", defaultAccounts, "2026-12-01");
it("writes PC8 and splits a balanced mixed-rate voucher", () => {
  const bytes = make(row);
  expect(bytes).toContain(153); // Ö in CP437
  const file = String.fromCharCode(...bytes);
  expect(file).toContain('#VER "" "" 20261130 "Betalning Kort ref-1"\r\n{');
  expect(file).toContain("#TRANS 1580 {} 237.00");
  for (const line of ["3001 {} -100.00", "3002 {} -100.00", "2611 {} -25.00", "2621 {} -12.00"])
    expect(file).toContain("#TRANS " + line);
  expect(file).not.toContain(row.guest);
});
it("reverses refunds and uses the Swish account", () => {
  const file = String.fromCharCode(
    ...make({
      ...row,
      method: "Swish",
      type: "refund",
      amount: -1.12,
      vat: { 0: { net: 0, vat: 0 }, 12: { net: -1, vat: -0.12 }, 25: { net: 0, vat: 0 } },
    }),
  );
  expect(file).toContain("#TRANS 1930 {} -1.12");
  expect(file).toContain("#TRANS 2621 {} 0.12");
});
it("rejects incomplete or unbalanced vouchers", () => {
  expect(() => make({ ...row, vat: null })).toThrow("Momsunderlag");
  expect(() => make({ ...row, amount: 240 })).toThrow("balanserar");
});
