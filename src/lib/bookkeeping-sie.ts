import type { BookkeepingRow } from "./bookkeeping-export";

export const accounts = {
  card: ["Kortfordringar", "1580"],
  swish: ["Swish", "1930"],
  net25: ["Försäljning 25 %", "3001"],
  net12: ["Försäljning 12 %", "3002"],
  net0: ["Momsfri försäljning", "3004"],
  vat25: ["Utgående moms 25 %", "2611"],
  vat12: ["Utgående moms 12 %", "2621"],
} as const;

export type Accounts = Record<keyof typeof accounts, string>;
export const defaultAccounts = Object.fromEntries(
  Object.entries(accounts).map(([key, [, number]]) => [key, number]),
) as Accounts;

const cp437 =
  "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";
// Control characters would break an SIE line, so each becomes a space.
const withoutControlCharacters = (value: string) =>
  Array.from(value, (char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127 ? " " : char;
  }).join("");

function quoted(value: string) {
  return '"' + withoutControlCharacters(value).replace(/\\/g, "/").replace(/"/g, "'") + '"';
}

export function bookkeepingSie(
  rows: BookkeepingRow[],
  company: string,
  mapping: Accounts,
  generated: string,
) {
  if (!rows.length) throw new Error("Perioden saknar betalningar och återbetalningar.");
  for (const key of Object.keys(accounts) as (keyof Accounts)[]) {
    if (!/^[1-9]\d{3}$/.test(mapping[key]))
      throw new Error("Kontrollera kontonumret för " + accounts[key][0] + ".");
  }
  const lines = [
    "#FLAGGA 0",
    '#PROGRAM "StayBoost" "1.0"',
    "#FORMAT PC8",
    "#GEN " + generated.replace(/-/g, ""),
    "#SIETYP 4",
    "#FNAMN " + quoted(company),
  ];
  for (const row of rows) {
    if (!row.vat)
      throw new Error("Momsunderlag saknas för " + row.reference + ". Granska CSV-underlaget.");
    const entries: [string, number][] = [
      [row.method === "Kort" ? mapping.card : mapping.swish, Math.round(row.amount * 100)],
    ];
    for (const rate of [25, 12, 0] as const) {
      entries.push([mapping[`net${rate}`], -Math.round(row.vat[rate].net * 100)]);
      if (rate) entries.push([mapping[`vat${rate}`], -Math.round(row.vat[rate].vat * 100)]);
    }
    if (
      !entries.every(([, ore]) => Number.isSafeInteger(ore)) ||
      entries.reduce((sum, [, ore]) => sum + ore, 0) !== 0
    )
      throw new Error("Beloppen balanserar inte för " + row.reference + ".");
    const label = row.type === "refund" ? "Återbetalning" : "Betalning";
    lines.push(
      `#VER "" "" ${row.date.replace(/-/g, "")} ${quoted(label + " " + row.method + " " + row.reference)}`,
      "{",
    );
    for (const [account, ore] of entries)
      if (ore) lines.push(`#TRANS ${account} {} ${(ore / 100).toFixed(2)}`);
    lines.push("}");
  }
  // SIE 4i uses IBM PC code page 437 and CRLF, without a BOM.
  return Uint8Array.from(
    Array.from((lines.join("\r\n") + "\r\n").normalize("NFC"), (ch) => {
      if (ch.charCodeAt(0) < 128) return ch.charCodeAt(0);
      const index = cp437.indexOf(ch);
      return index < 0 ? 63 : index + 128;
    }),
  );
}
