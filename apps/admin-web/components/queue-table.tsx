"use client";

import { queueSortLabel, t, toPersianDigits } from "@gold/localization";
import { BidiText, Instant, StateView } from "@gold/ui";
import Link from "next/link";

import type { QueueListing, QueueRow } from "../src/queues";
import { CopyButton } from "./ui/copy-button";
import { RowCheckbox, SelectAllCheckbox, SelectionBar, useRowSelection } from "./ui/row-selection";

/**
 * The rows of any queue, and the controls §19.3 (`15_Agent_Implementation_Plan.md:1298`) requires.
 *
 * M11 Screens, slice 2. **One component for all sixteen**, which is not an economy but the payoff
 * of a backend decision: `QueueRow` is the same five fields for every queue, chosen so that §19
 * `:1298`'s last rule — a technical admin does not receive full financial detail by default — is
 * checkable once instead of sixteen times. Sixteen bespoke tables would each be a new opportunity
 * to add a column nobody authorised.
 *
 * **The filter and sort controls are rendered from the server's allowlist**, not from a list here.
 * Each queue publishes its own `filters` and `sorts`, and `read_queue_page` *refuses* an unlisted
 * key rather than ignoring it — so a hardcoded control would put a 400 in front of somebody doing
 * their job the day a spec changed. A queue that allows no filters simply gets no filter row.
 *
 * **No amount column, on any queue.** There is no amount in the contract to render; the note is
 * here because the absence is a disclosure decision rather than an omission, and a well-meaning
 * later change would add one to "the table" and inherit it sixteen times.
 */

export type QueueTableProps = Readonly<{
  listing: QueueListing;
  rows: readonly QueueRow[];
  total: number;
  sort: string;
  filters: Readonly<Record<string, string>>;
  busy: boolean;
  hasNextPage: boolean;
  atFirstPage: boolean;
  onSortChange: (sort: string) => void;
  onFilterChange: (key: string, value: string) => void;
  onApplyFilters: () => void;
  onClearFilters: () => void;
  onNextPage: () => void;
  onFirstPage: () => void;
}>;

/**
 * The label for a filter key. Only the two the sixteen queues actually allowlist have names; a
 * third would render its raw key, which reads badly and is honest — the same choice `queueLabel`
 * makes, and the reason `test_queue_screens_exist.py` checks the queue labels rather than trusting
 * that somebody remembered.
 */
function filterLabel(key: string): string {
  if (key === "trader_id") return t("queues.filterTrader");
  if (key === "task_type") return t("queues.filterTaskType");
  return key;
}

export function QueueTable({
  listing,
  rows,
  total,
  sort,
  filters,
  busy,
  hasNextPage,
  atFirstPage,
  onSortChange,
  onFilterChange,
  onApplyFilters,
  onClearFilters,
  onNextPage,
  onFirstPage,
}: QueueTableProps) {
  const ids = rows.map((row) => row.id);
  // New rows from the server (another page, sort or filter) clear the selection.
  const selection = useRowSelection(ids, ids.join(" "));
  const selectedReferences = rows
    .filter((row) => selection.selected.has(row.id))
    .map((row) => row.reference);

  return (
    <div className="space-y-4">
      {/* The filter row is a form, so Enter in a filter field applies it; Enter never reaches a
          command here, because a queue screen issues none. */}
      <form
        className="admin-surface flex flex-wrap items-end gap-4 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          onApplyFilters();
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-bold">{t("queues.sortLabel")}</span>
          <select
            className="min-h-9 rounded-control border border-default bg-panel px-3"
            disabled={busy}
            onChange={(event) => onSortChange(event.target.value)}
            value={sort}
          >
            {listing.sorts.map((field) => (
              <option key={field} value={field}>
                {queueSortLabel(field)}
              </option>
            ))}
          </select>
        </label>

        {listing.filters.map((key) => (
          <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm sm:flex-none" key={key}>
            <span className="font-bold">{filterLabel(key)}</span>
            <input
              className="min-h-9 rounded-control border border-default bg-panel px-3 font-mono"
              data-page-search=""
              dir="ltr"
              disabled={busy}
              onChange={(event) => onFilterChange(key, event.target.value)}
              type="text"
              value={filters[key] ?? ""}
            />
          </label>
        ))}

        {listing.filters.length > 0 ? (
          <div className="flex gap-2">
            <button
              className="admin-press inline-flex min-h-9 items-center rounded-control bg-action px-4 text-sm font-bold text-inverse hover:bg-action-hover disabled:opacity-60"
              disabled={busy}
              type="submit"
            >
              {t("queues.applyFilters")}
            </button>
            <button
              className="admin-press inline-flex min-h-9 items-center rounded-control border border-default bg-panel px-4 text-sm font-bold hover:bg-subtle disabled:opacity-60"
              disabled={busy}
              onClick={onClearFilters}
              type="button"
            >
              {t("queues.clearFilters")}
            </button>
          </div>
        ) : null}
      </form>

      {/* The server's count, announced rather than only drawn. It is deliberately not
          `rows.length`: a page is at most `limit` rows and the queue is however long it is, so
          the two differ by construction rather than in an edge case. */}
      <p aria-live="polite" className="text-sm text-muted">
        {toPersianDigits(t("queues.total").replace("{count}", String(total)))}
      </p>

      <SelectionBar onClear={selection.clear} references={selectedReferences} />

      {rows.length === 0 ? (
        <StateView
          description={t("queues.emptyDescription")}
          headingLevel={2}
          kind="empty"
          title={t("queues.emptyTitle")}
        />
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <caption className="sr-only">
              {t("queues.showing").replace("{count}", toPersianDigits(rows.length))}
            </caption>
            <thead>
              <tr>
                <th className="w-10" scope="col">
                  <SelectAllCheckbox
                    allSelected={selection.allSelected}
                    onChange={selection.toggleAll}
                    someSelected={selection.selected.size > 0}
                  />
                </th>
                <th scope="col">{t("queues.reference")}</th>
                <th scope="col">{t("queues.status")}</th>
                <th scope="col">{t("queues.createdAt")}</th>
                <th scope="col">{t("queues.trader")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                // `data-status` for the same reason the count is announced: a state that exists
                // only as a colour is a state some people cannot read.
                <tr
                  data-selected={selection.selected.has(row.id)}
                  data-status={row.status}
                  key={row.id}
                >
                  <td>
                    <RowCheckbox
                      checked={selection.selected.has(row.id)}
                      onChange={() => selection.toggle(row.id)}
                      reference={row.reference}
                    />
                  </td>
                  <td>
                    {/*
                      A link only when the server named a destination. M11 Screens slice 4 added
                      `detail_path` to the queue definition, so which screen opens a row is the
                      backend's answer rather than a mapping here — a table of sixteen queue names
                      to sixteen destinations would drift, and its failure mode is the wrong screen
                      for the right row.

                      `null` renders plain text, which is the honest rendering of a queue whose
                      rows have nowhere to go yet. Slices 5 to 7 fill the field in.
                    */}
                    <span className="inline-flex items-center gap-2">
                      {listing.detail_path === null ? (
                        <BidiText>{row.reference}</BidiText>
                      ) : (
                        <Link className="admin-row-link" href={`${listing.detail_path}/${row.id}`}>
                          <BidiText>{row.reference}</BidiText>
                        </Link>
                      )}
                      <CopyButton label={t("queues.reference")} value={row.reference} />
                    </span>
                  </td>
                  {/*
                    The raw status code, and this is a deliberate deferral rather than an
                    oversight. The sixteen queues draw from eight tables and their statuses are
                    eight separate vocabularies. Two of them — payment requests and gold orders —
                    now have reviewed Persian labels (`paymentRequestStatusLabel`,
                    `goldOrderStatusLabel`, held to the catalogue by
                    `tests/backend/test_status_labels_agree.py`); the other six have none, and a
                    column mixing reviewed words with raw codes would read as if some rows were
                    translated and others forgotten. A guessed Persian translation of a financial
                    state is a claim the software cannot support, and a code an operator can
                    search for beats a word that might be wrong.

                    Shown as a code chip, so it reads as an identifier rather than as a sentence
                    somebody forgot to translate.
                  */}
                  <td>
                    <span className="inline-block rounded-control border border-default bg-subtle px-2 py-0.5 font-mono text-xs">
                      <BidiText>{row.status}</BidiText>
                    </span>
                  </td>
                  <td className="admin-num">
                    <Instant value={row.created_at} />
                  </td>
                  <td>
                    {row.trader_id === null ? (
                      // Not every queue is about one business: a batch version spans many and a
                      // maintenance task belongs to none. An em dash rather than a blank cell,
                      // which reads as a missing value.
                      <span>{t("queues.noTrader")}</span>
                    ) : (
                      // The first eight characters, which is enough to tell rows apart at a
                      // glance; the whole id is in the tooltip and on the copy button, which is
                      // what the trader filter above takes.
                      <span className="inline-flex items-center gap-2">
                        <span className="font-mono text-xs" title={row.trader_id}>
                          <BidiText>{row.trader_id.slice(0, 8)}…</BidiText>
                        </span>
                        <CopyButton label={t("queues.trader")} value={row.trader_id} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/*
        A cursor forward and a return to the start — deliberately not "previous".

        A cursor is one-directional: going back would need the cursor of the page before, which
        means keeping a stack and being wrong whenever rows shift under a person draining the
        queue. "Back to the start" is a claim this paging model can actually keep.
      */}
      <div className="flex items-center gap-2">
        <button
          className="admin-press inline-flex min-h-9 items-center rounded-control border border-default bg-panel px-4 text-sm font-bold hover:bg-subtle disabled:opacity-60"
          disabled={busy || atFirstPage}
          onClick={onFirstPage}
          type="button"
        >
          {t("queues.previousPage")}
        </button>
        <button
          className="admin-press inline-flex min-h-9 items-center rounded-control border border-default bg-panel px-4 text-sm font-bold hover:bg-subtle disabled:opacity-60"
          disabled={busy || !hasNextPage}
          onClick={onNextPage}
          type="button"
        >
          {t("queues.nextPage")}
        </button>
        <span className="text-sm text-muted">
          {t("queues.showing").replace("{count}", toPersianDigits(rows.length))}
        </span>
      </div>
    </div>
  );
}
