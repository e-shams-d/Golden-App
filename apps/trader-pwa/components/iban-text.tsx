import { groupIbanForDisplay } from "@gold/localization";

/**
 * An IBAN in groups of four, for reading on a phone (doc 21 §4.6).
 *
 * The groups are spaced by a margin, not by space characters, so the value a person selects and
 * copies into their bank's app is the IBAN in one piece, in the form `compactIban` gives (a
 * beneficiary's IBAN is stored as typed, Persian digits and spaces included). It stays
 * left-to-right and untranslated for the reason `BidiText` gives.
 *
 * **Inline blocks, not flex items.** The first version laid the groups out with `inline-flex`.
 * A flex item is a block box, and the browser's plain-text copy puts a line break after every
 * block, so a selected IBAN pasted as seven lines (`IR06⏎2960⏎…`). An inline block is copied
 * as its bare text, and a line may still break only between groups, so a narrow screen never
 * splits one mid-group the way `break-all` did.
 */
export function IbanText({
  value,
  className = "",
}: Readonly<{ value: string; className?: string }>) {
  const groups = groupIbanForDisplay(value).split(" ");
  return (
    <bdi className={`font-mono ${className}`} dir="ltr" translate="no">
      {groups.map((group, index) => (
        <span className={index < groups.length - 1 ? "inline-block me-1" : "inline-block"} key={index}>
          {group}
        </span>
      ))}
    </bdi>
  );
}
