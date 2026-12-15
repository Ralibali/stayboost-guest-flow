import { useMemo } from "react";
import { BOOKING_COLORS as C } from "@/lib/booking-theme";

// ISO 3166-1 alpha-2, plus Kosovo. Keep the selected value stable across language switches.
const regions =
  `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ
BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM
DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS
GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN
KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ
MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM
PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV
SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI
VN VU WF WS XK YE YT ZA ZM ZW`.split(/\s+/);

export function CountryPicker({
  locale,
  label,
  value,
  required,
  error,
  onChange,
}: {
  locale: string;
  label: string;
  value: string;
  required: boolean;
  error?: string;
  onChange: (value: string) => void;
}) {
  const options = useMemo(() => {
    const names = new Intl.DisplayNames(locale, { type: "region" });
    const sorter = new Intl.Collator(locale);
    return regions
      .map((code) => ({ code, name: names.of(code) ?? code }))
      .sort((a, b) => sorter.compare(a.name, b.name))
      .map(({ code, name }) => (
        <option value={code} key={code}>
          {name}
        </option>
      ));
  }, [locale]);
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-[13px] font-bold" style={{ color: C.muted }}>
        {label}
      </span>
      <select
        className="sb-checkout-input min-h-12 w-full min-w-0 rounded-xl border bg-white px-3.5 text-[16px]"
        style={{ borderColor: error ? C.danger : C.line }}
        data-booking-field="country"
        autoComplete="country"
        value={value}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "booking-error-country" : undefined}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">—</option>
        {options}
      </select>
      {error && (
        <span id="booking-error-country" className="mt-1 block text-sm" style={{ color: C.danger }}>
          {error}
        </span>
      )}
    </label>
  );
}
