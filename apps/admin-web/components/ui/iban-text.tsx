import { groupIbanForDisplay } from "@gold/localization";

/**
 * An IBAN in groups of four, the way it is read aloud and checked against a card.
 *
 * The same component as the trader's (`apps/trader-pwa/components/iban-text.tsx`): the groups are
 * spaced by margin rather than by spaces, so selecting and copying the value yields the stored
 * string a bank portal accepts.
 *
 * **Inline blocks, not flex items.** The first version laid the groups out with `inline-flex`.
 * A flex item is a block box, and the browser's plain-text copy ends every block with a line
 * break, so an IBAN selected with the mouse pasted as seven lines (`IR82⏎0540⏎…`), on every
 * screen that shows one. An inline block is copied as its bare text, and a line may still break
 * only between groups, so a narrow column never splits one mid-group.
 */
export function IbanText({
  value,
  className = "",
}: Readonly<{ value: string; className?: string }>) {
  const groups = groupIbanForDisplay(value).split(" ");
  return (
    <bdi className={`font-mono ${className}`} dir="ltr" translate="no">
      {groups.map((group, index) => (
        <span className={index < groups.length - 1 ? "inline-block me-1.5" : "inline-block"} key={index}>
          {group}
        </span>
      ))}
    </bdi>
  );
}
