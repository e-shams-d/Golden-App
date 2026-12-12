"use client";

import { t, toPersianDigits } from "@gold/localization";
import { useCallback, useMemo, useState } from "react";

import { CopyButton } from "./copy-button";

/**
 * Picking several rows to copy their references at once, and nothing more.
 *
 * **The owner chose this on 2026-12-12 over group decisions.** Selection never approves, rejects,
 * starts or sends anything: every decision in this console stays one record at a time, behind its
 * own confirmation, because the server accepts them one at a time and a group decision is where a
 * wrong row slips through with the right ones. What a selection is for is the work around a
 * decision: pasting ten request numbers into a message to a colleague or a bank.
 *
 * **A copy only ever includes rows on screen.** The selection is cleared whenever the server
 * returns a different set of rows (another page, sort or status filter, named by `scope`): those
 * are new rows, and ticks carried over from the old ones would be a surprise. Narrowing the rows
 * already loaded with the search box keeps the ticks of the rows it hides, and they come back
 * with them, but a hidden row is never copied.
 */
export function useRowSelection(visibleIds: readonly string[], scope: string) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());
  // Reset during render when the scope changes, React's pattern for state that follows a prop:
  // an effect would paint the stale ticks once first, and `react-hooks/set-state-in-effect`
  // refuses it anyway.
  const [pickedIn, setPickedIn] = useState(scope);
  if (pickedIn !== scope) {
    setPickedIn(scope);
    setPicked(new Set());
  }

  const selected = useMemo(
    () => new Set(visibleIds.filter((id) => picked.has(id))),
    [picked, visibleIds],
  );

  const toggle = useCallback((id: string) => {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const allSelected = visibleIds.length > 0 && selected.size === visibleIds.length;

  const toggleAll = useCallback(() => {
    setPicked(allSelected ? new Set() : new Set(visibleIds));
  }, [allSelected, visibleIds]);

  const clear = useCallback(() => setPicked(new Set()), []);

  return { selected, toggle, toggleAll, allSelected, clear };
}

/**
 * The checkbox in a row. Labelled with the row's reference, not "select row 3". The box is 16px,
 * and the label around it makes the target 32px, the console's compact size (`gold-ui` §5), so a
 * click a little beside the box still lands.
 */
export function RowCheckbox({
  checked,
  onChange,
  reference,
}: Readonly<{ checked: boolean; onChange: () => void; reference: string }>) {
  return (
    <label className="-m-2 inline-flex size-8 cursor-pointer items-center justify-center">
      <input
        aria-label={t("adminUi.selectRow").replace("{reference}", reference)}
        checked={checked}
        className="size-4 cursor-pointer accent-[var(--gold-700)]"
        onChange={onChange}
        type="checkbox"
      />
    </label>
  );
}

/** The heading checkbox: all of the rows on screen, or none. */
export function SelectAllCheckbox({
  allSelected,
  someSelected,
  onChange,
}: Readonly<{ allSelected: boolean; someSelected: boolean; onChange: () => void }>) {
  return (
    <label className="-m-2 inline-flex size-8 cursor-pointer items-center justify-center">
      <input
        aria-label={t("adminUi.selectAll")}
        checked={allSelected}
        className="size-4 cursor-pointer accent-[var(--gold-700)]"
        onChange={onChange}
        ref={(element) => {
          if (element) element.indeterminate = someSelected && !allSelected;
        }}
        type="checkbox"
      />
    </label>
  );
}

/**
 * What appears once something is selected: how many, copy their references, clear.
 *
 * The references are copied one per line, in the order the rows are shown, which is what pastes
 * cleanly into a message, a spreadsheet column or a bank portal's search box.
 */
export function SelectionBar({
  references,
  onClear,
}: Readonly<{ references: readonly string[]; onClear: () => void }>) {
  if (references.length === 0) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-control border border-accent bg-accent-subtle px-3 py-2 text-sm"
      role="region"
      aria-label={t("adminUi.selectedCount").replace("{count}", toPersianDigits(references.length))}
    >
      <span className="font-bold" aria-live="polite">
        {t("adminUi.selectedCount").replace("{count}", toPersianDigits(references.length))}
      </span>
      <CopyButton
        label={t("adminUi.copySelected")}
        value={references.join("\n")}
        visibleLabel={t("adminUi.copySelected")}
      />
      <button
        className="admin-press ms-auto inline-flex min-h-8 items-center rounded-control px-2 font-bold text-accent hover:bg-panel"
        onClick={onClear}
        type="button"
      >
        {t("adminUi.clearSelection")}
      </button>
    </div>
  );
}
