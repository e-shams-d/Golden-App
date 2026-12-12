import { groupIbanForDisplay } from "@gold/localization";

/**
 * An IBAN in groups of four, for reading on a phone (doc 21 §4.6).
 *
 * The groups are spans spaced by a margin, not by space characters, so the value a person
 * copies into their bank's app is the IBAN in one piece, in the form `compactIban` gives
 * (a beneficiary's IBAN is stored as typed, Persian digits and spaces included). It stays left-to-right and
 * untranslated for the reason `BidiText` gives; and because a line may only break between
 * groups, a narrow screen no longer splits it mid-group the way `break-all` did.
 */
export function IbanText({
  value,
  className = "",
}: Readonly<{ value: string; className?: string }>) {
  const groups = groupIbanForDisplay(value).split(" ");
  return (
    <bdi className={`inline-flex flex-wrap gap-x-1 font-mono ${className}`} dir="ltr" translate="no">
      {groups.map((group, index) => (
        <span key={index}>{group}</span>
      ))}
    </bdi>
  );
}
