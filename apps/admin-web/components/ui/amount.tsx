import { t, toGroupedPersianDigits } from "@gold/localization";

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
