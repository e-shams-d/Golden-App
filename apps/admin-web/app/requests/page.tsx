"use client";

import { paymentRequestStatusLabel, t, toPersianDigits } from "@gold/localization";
import { BidiText, StateView } from "@gold/ui";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AdminShell } from "../../components/admin-shell";
import { Amount } from "../../components/ui/amount";
import { CopyButton } from "../../components/ui/copy-button";
import { IbanText } from "../../components/ui/iban-text";
import { PageHeader } from "../../components/ui/page-header";
import {
  RowCheckbox,
  SelectAllCheckbox,
  SelectionBar,
  useRowSelection,
} from "../../components/ui/row-selection";
import { SearchField, matchesQuery } from "../../components/ui/search-field";
import { SegmentedControl } from "../../components/ui/segmented-control";
import { TableSkeleton } from "../../components/ui/table-skeleton";
import { listRequests, type RequestListing } from "../../src/payment-requests";

/**
 * The accountant's queue. Before slice 8 there was no way to learn what was waiting.
 *
 * **The default view is what needs the centre, not everything.** `submitted_to_center` is
 * where work arrives, so that is the filter the screen opens with — a queue that opened on
 * every status would put cancelled and already-eligible requests in front of somebody looking
 * for the next thing to review. The other filters are there because a reviewer also needs to
 * find what they returned and what they have finished.
 *
 * **The status filter is the server's, not a client-side `.filter()`.** The request goes back
 * with `?status=`, so the screen shows a page of the queue rather than a page of whatever
 * happened to be in the first response — which is the difference that matters the day the
 * centre has more requests than one response carries.
 */

type Phase =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly items: readonly RequestListing[] }
  | { readonly kind: "forbidden" }
  | { readonly kind: "failed" };

const FILTERS = [
  "submitted_to_center",
  "under_accountant_review",
  "needs_trader_correction",
  "eligible_for_batching",
  "",
] as const;

export default function AdminRequestsPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [status, setStatus] = useState<string>("submitted_to_center");
  const [query, setQuery] = useState("");

  // A 403 is a different screen from a 500: one says "not for you", the other says "try
  // again". Rendering the same panel for both sends an operator to fix a network they cannot.
  const phaseForError = (error: unknown): Phase =>
    (error as { status?: number }).status === 403 ? { kind: "forbidden" } : { kind: "failed" };

  const load = useCallback(
    (next: string, signal?: AbortSignal) =>
      listRequests(next || undefined, signal)
        .then((items) => setPhase({ kind: "ready", items }))
        .catch((error: unknown) => {
          if (!signal?.aborted) setPhase(phaseForError(error));
        }),
    [],
  );

  // The effect subscribes and nothing more. `react-hooks/set-state-in-effect` refuses a
  // synchronous `setPhase` here and is right to — an effect that sets state on the way in can
  // cascade renders. So the loading state is set where the filter actually changes, by the
  // handler below, and the first render already starts in it.
  useEffect(() => {
    const controller = new AbortController();
    void load(status, controller.signal);
    return () => controller.abort();
  }, [load, status]);

  const choose = (value: string) => {
    if (value === status) return;
    setPhase({ kind: "loading" });
    setStatus(value);
  };

  // The search narrows the rows the server already returned for this status: number,
  // beneficiary and IBAN, the three things an accountant is asked about on the phone.
  const shown = useMemo(
    () =>
      (phase.kind === "ready" ? phase.items : []).filter(({ request, current_revision: revision }) =>
        matchesQuery(query, [
          request.request_number,
          revision?.beneficiary_name_snapshot,
          revision?.beneficiary_iban_snapshot,
        ]),
      ),
    [phase, query],
  );
  // A new status filter is a new set of rows from the server, so it clears the selection.
  const selection = useRowSelection(
    shown.map(({ request }) => request.id),
    status,
  );
  const selectedNumbers = shown
    .filter(({ request }) => selection.selected.has(request.id))
    .map(({ request }) => request.request_number);

  return (
    <AdminShell>
      <PageHeader
        crumbs={[]}
        description={t("admin.requests.description")}
        title={t("admin.requests.title")}
      />

      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <SegmentedControl
          hideLegend
          legend={t("trader.request.status")}
          name="request-status"
          onChange={choose}
          options={FILTERS.map((value) => ({
            value,
            label: value ? paymentRequestStatusLabel(value) : t("admin.requests.filterAll"),
          }))}
          value={status as (typeof FILTERS)[number]}
        />
        <SearchField label={t("adminUi.search")} onChange={setQuery} value={query} />
      </div>

      <div className="space-y-4">
        {phase.kind === "loading" ? (
          <TableSkeleton columns={5} label={t("admin.requests.loading")} />
        ) : null}

        {phase.kind === "forbidden" ? (
          <StateView
            headingLevel={2}
            description={t("admin.requests.forbidden")}
            kind="forbidden"
            title={t("admin.requests.forbiddenTitle")}
          />
        ) : null}

        {phase.kind === "failed" ? (
          <StateView
            headingLevel={2}
            actions={
              <button
                className="admin-press rounded-control border border-default bg-panel px-4 py-2 font-bold"
                onClick={() => void load(status)}
                type="button"
              >
                {t("common.refresh")}
              </button>
            }
            description={t("admin.requests.failed")}
            kind="error"
            title={t("admin.requests.failedTitle")}
          />
        ) : null}

        {phase.kind === "ready" && phase.items.length === 0 ? (
          <StateView
            headingLevel={2}
            description={t("admin.requests.empty")}
            kind="empty"
            title={t("admin.requests.emptyTitle")}
          />
        ) : null}

        {phase.kind === "ready" && phase.items.length > 0 ? (
          <>
            <p aria-live="polite" className="text-sm text-muted">
              {t("adminUi.matches")
                .replace("{shown}", toPersianDigits(shown.length))
                .replace("{total}", toPersianDigits(phase.items.length))}
            </p>
            <SelectionBar onClear={selection.clear} references={selectedNumbers} />
            {shown.length === 0 ? (
              <p className="admin-surface p-6 text-muted" role="status">
                {t("adminUi.noMatches").replace("{query}", query)}
              </p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <caption className="sr-only">{t("admin.requests.title")}</caption>
                  <thead>
                    <tr>
                      <th className="w-10" scope="col">
                        <SelectAllCheckbox
                          allSelected={selection.allSelected}
                          onChange={selection.toggleAll}
                          someSelected={selection.selected.size > 0}
                        />
                      </th>
                      <th scope="col">{t("adminUi.requestNumber")}</th>
                      <th scope="col">{t("trader.requests.beneficiary")}</th>
                      <th scope="col">{t("trader.requests.amount")}</th>
                      <th scope="col">{t("trader.request.status")}</th>
                      <th scope="col">{t("admin.traders.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(({ request, current_revision: revision }) => (
                      <tr data-selected={selection.selected.has(request.id)} key={request.id}>
                        <td>
                          <RowCheckbox
                            checked={selection.selected.has(request.id)}
                            onChange={() => selection.toggle(request.id)}
                            reference={request.request_number}
                          />
                        </td>
                        {/* Latin-digit identifier in a right-to-left table: isolated so its
                            parts do not reorder into a different number. */}
                        <td>
                          <span className="inline-flex items-center gap-2">
                            <Link className="admin-row-link" href={`/requests/${request.id}`}>
                              <BidiText>{request.request_number}</BidiText>
                            </Link>
                            <CopyButton
                              label={t("adminUi.requestNumber")}
                              value={request.request_number}
                            />
                          </span>
                        </td>
                        <td>
                          <div className="font-bold">{revision?.beneficiary_name_snapshot ?? "—"}</div>
                          {revision ? (
                            <div className="mt-1 text-xs text-muted">
                              <IbanText value={revision.beneficiary_iban_snapshot} />
                            </div>
                          ) : null}
                        </td>
                        {/* Not `dir="ltr"`, unlike the identifier above: an amount and its Persian
                            unit inside a left-to-right box read backwards ("تومان ۱۲۰"). The
                            entered value and unit first, as the trader typed them, and the
                            server's canonical rial amount under it: both are the server's, and
                            nothing here converts one into the other. */}
                        <td className="admin-num">
                          {revision ? (
                            revision.entered_amount ? (
                              <>
                                <Amount
                                  className="font-bold"
                                  unit={revision.entered_amount.unit === "TOMAN" ? "TOMAN" : "IRR"}
                                  value={revision.entered_amount.value}
                                />
                                {revision.entered_amount.unit === "TOMAN" ? (
                                  <div className="mt-1 text-xs text-muted">
                                    <Amount unit="IRR" value={revision.amount_irr} />
                                  </div>
                                ) : null}
                              </>
                            ) : (
                              <Amount className="font-bold" unit="IRR" value={revision.amount_irr} />
                            )
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>{paymentRequestStatusLabel(request.status)}</td>
                        <td>
                          <Link
                            className="admin-press inline-flex min-h-8 items-center rounded-control border border-default px-3 text-sm font-bold text-accent hover:bg-accent-subtle"
                            href={`/requests/${request.id}`}
                          >
                            {t("admin.requests.open")}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}
      </div>
    </AdminShell>
  );
}
