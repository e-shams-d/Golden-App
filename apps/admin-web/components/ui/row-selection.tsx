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
 * The selection is local to the rows on screen. Changing the page, the sort or a filter replaces
 * the rows, and ids that are no longer shown drop out of it, so a copy never includes a row the
 * person cannot see.
 */
export function useRowSelection(visibleIds: readonly string[]) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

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

/** The checkbox in a row. Labelled with the row's reference, not "select row 3". */
export function RowCheckbox({
  checked,
  onChange,
  reference,
}: Readonly<{ checked: boolean; onChange: () => void; reference: string }>) {
  return (
    <input
      aria-label={t("adminUi.selectRow").replace("{reference}", reference)}
      checked={checked}
      className="size-4 cursor-pointer accent-[var(--gold-700)]"
      onChange={onChange}
      type="checkbox"
    />
  );
}

/** The heading checkbox: all of the rows on screen, or none. */
export function SelectAllCheckbox({
  allSelected,
  someSelected,
  onChange,
}: Readonly<{ allSelected: boolean; someSelected: boolean; onChange: () => void }>) {
  return (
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
