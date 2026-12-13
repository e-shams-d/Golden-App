import { goldWeightUnitLabel, normalizeDigits, t, toGroupedPersianDigits } from "@gold/localization";

/**
 * An amount as an accountant reads it: Persian digits with the thousands grouped («۱٬۶۲۵٬۵۰۰٬۰۰۰»).
 *
 * Display only. `toGroupedPersianDigits` groups the digit string and does no arithmetic, so a
 * canonical value past `Number.MAX_SAFE_INTEGER` is shown exactly as the server sent it. The unit
 * is a sibling in the right-to-left flow, never inside the number's box
 * (`apps/trader-pwa/test/amounts-read-right-to-left.test.ts`).
 */
export function Amount({
  value,
  unit,
  className = "",
}: Readonly<{ value: string | number; unit?: "IRR" | "TOMAN" | null; className?: string }>) {
  return (
    <span className={`whitespace-nowrap ${className}`}>
      <span className="tabular-nums">{toGroupedPersianDigits(value)}</span>
      {unit ? ` ${t(unit === "IRR" ? "money.unit.IRR" : "money.unit.TOMAN")}` : null}
    </span>
  );
}

/**
 * A gold weight as an accountant reads it: grouped Persian digits, then the unit's Persian name
 * («۱۲٫۵ گرم»).
 *
 * The same reading the trader app gives the same field. Both halves sit in the right-to-left flow,
 * never one left-to-right box, where the pair reads backwards. The weight stays a string
 * (`MONEY_TIME_CONTRACT` rule 8: grams to three decimals are not safe as a JSON number), so nothing
 * here parses it.
 */
export function Weight({ value, unit }: Readonly<{ value: string; unit: string }>) {
  return (
    <span className="whitespace-nowrap">
      <span className="tabular-nums">{toGroupedPersianDigits(value)}</span>{" "}
      {goldWeightUnitLabel(unit)}
    </span>
  );
}

/**
 * A typed amount of rials as the number a command will send, or `null` when it is not whole digits.
 *
 * Folded first: a Persian keyboard types «۱۲۳», `Number` of that is `NaN`, and `JSON.stringify`
 * sends `NaN` as `null` (`test/typed-amounts-are-folded.test.ts`). Anything but digits is refused
 * rather than interpreted. `Number` would read «1e6» as a million and «0x10» as sixteen, and a
 * confirmation that showed what was typed while sending something else would be checking the wrong
 * value. A grouping separator is refused too: guessing whether «1,250» meant a thousand or one and
 * a quarter is not this screen's call.
 */
export function typedRials(typed: string): number | null {
  const folded = normalizeDigits(typed).trim();
  return /^\d+$/u.test(folded) ? Number(folded) : null;
}
