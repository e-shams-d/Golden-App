import { groupIbanForDisplay } from "@gold/localization";

/**
 * An IBAN in groups of four, the way it is read aloud and checked against a card.
 *
 * The same component as the trader's (`apps/trader-pwa/components/iban-text.tsx`): the groups are
 * spaced by margin rather than by spaces, so selecting and copying the value yields the stored
 * string a bank portal accepts.
 */
export function IbanText({
  value,
  className = "",
}: Readonly<{ value: string; className?: string }>) {
  const groups = groupIbanForDisplay(value).split(" ");
  return (
    <bdi className={`inline-flex flex-wrap gap-x-1.5 font-mono ${className}`} dir="ltr" translate="no">
      {groups.map((group, index) => (
        <span key={index}>{group}</span>
      ))}
    </bdi>
  );
}
