"use client";

import { t, toPersianDigits } from "@gold/localization";
import { Instant, StateView } from "@gold/ui";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { AdminShell } from "../../components/admin-shell";
import { Amount } from "../../components/ui/amount";
import { PageHeader } from "../../components/ui/page-header";
import { SegmentedControl } from "../../components/ui/segmented-control";
import { TableSkeleton } from "../../components/ui/table-skeleton";
import { listBatches, type QueueRow } from "../../src/batches";

/**
 * The manager's approval queue. §13.2 of the screen specification.
 *
 * **Every row identifies the exact version**, which is that section's opening sentence and the
 * reason this screen exists in the shape it does: a batch may have had several versions, a
 * manager approves one of them, and a queue keyed on the batch alone would ask somebody to
 * decide about the wrong thing. `version_number` is beside the batch reference in every row and
 * the link carries the version id.
 *
 * **Ten columns, and none of them computed here.** `warning_count` arrives counted,
 * `prepared_by` and `finalized_by` arrive as names, and the bank and source account arrive
 * resolved. Slice 0 added all of that to the read for this screen; deriving any of it client-side
 * would be a second answer to a question the server already answered.
 *
 * **The default view is what is waiting.** `awaiting_decision=true` is the queue; the toggle
 * shows everything, because §13.4 requires a superseded version's page to stay reachable and a
 * filter that became the only view would take that away.
 */

type Phase =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly rows: readonly QueueRow[] }
  | { readonly kind: "forbidden" }
  | { readonly kind: "failed" };

export default function AdminBatchesPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [awaiting, setAwaiting] = useState(true);

  // A 403 is a different screen from a 500: one says "not for you", the other says "try again".
  const phaseForError = (error: unknown): Phase =>
    (error as { status?: number }).status === 403 ? { kind: "forbidden" } : { kind: "failed" };

  const load = useCallback(
    (next: boolean, signal?: AbortSignal) =>
      listBatches(next, signal)
        .then((rows) => setPhase({ kind: "ready", rows }))
        .catch((error: unknown) => {
          if (!signal?.aborted) setPhase(phaseForError(error));
        }),
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(awaiting, controller.signal);
    return () => controller.abort();
  }, [load, awaiting]);

  const choose = (value: boolean) => {
    if (value === awaiting) return;
    setPhase({ kind: "loading" });
    setAwaiting(value);
  };

  return (
    <AdminShell>
      <PageHeader
        crumbs={[]}
        description={t("admin.batches.description")}
        title={t("admin.batches.title")}
      />

      <div className="mb-4">
        <SegmentedControl
          hideLegend
          legend={t("admin.batches.title")}
          name="batch-filter"
          onChange={(value) => choose(value === "awaiting")}
          options={[
            { value: "awaiting", label: t("admin.batches.filterAwaiting") },
            { value: "all", label: t("admin.batches.filterAll") },
          ]}
          value={awaiting ? "awaiting" : "all"}
        />
      </div>

      <section>
        <div>
          {phase.kind === "loading" ? (
            <TableSkeleton columns={3} label={t("admin.batches.loading")} rows={3} />
          ) : null}

          {phase.kind === "forbidden" ? (
            <StateView
              description={t("admin.batches.forbidden")}
              headingLevel={2}
              kind="forbidden"
              title={t("admin.batches.forbiddenTitle")}
            />
          ) : null}

          {phase.kind === "failed" ? (
            <StateView
              actions={
                <button
                  className="rounded-control border border-default bg-panel px-4 py-2 font-bold"
                  onClick={() => void load(awaiting)}
                  type="button"
                >
                  {t("common.refresh")}
                </button>
              }
              description={t("admin.batches.failed")}
              headingLevel={2}
              kind="error"
              title={t("admin.batches.failedTitle")}
            />
          ) : null}

          {phase.kind === "ready" && phase.rows.length === 0 ? (
            <StateView
              description={t("admin.batches.empty")}
              headingLevel={2}
              kind="empty"
              title={t("admin.batches.emptyTitle")}
            />
          ) : null}

          {phase.kind === "ready" && phase.rows.length > 0 ? (
            <ul className="grid gap-3">
              {phase.rows.map((row) => (
                <li className="admin-surface p-5" key={row.version_id ?? row.id}>
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <h2 className="text-lg font-black">
                      {row.batch_number}
                      {/* §13.2's first sentence. The version is never implied by the batch. */}
                      <span className="mx-2 text-muted">·</span>
                      <span data-testid="version-number">
                        {t("admin.batches.versionLabel")}{" "}
                        {row.version_number === null
                          ? t("common.unknown")
                          : toPersianDigits(String(row.version_number))}
                      </span>
                    </h2>
                    {row.version_id ? (
                      <Link
                        className="admin-press inline-flex min-h-9 items-center rounded-control bg-action px-4 font-bold text-inverse hover:bg-action-hover"
                        href={`/batches/${row.id}/versions/${row.version_id}`}
                      >
                        {t("admin.batches.open")}
                      </Link>
                    ) : null}
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 xl:grid-cols-5">
                    <Cell label={t("admin.batches.total")}>
                      <Amount className="text-lg" value={row.total_amount_irr} />
                    </Cell>
                    <Cell label={t("admin.batches.rowCount")}>
                      {toPersianDigits(String(row.row_count))}
                    </Cell>
                    <Cell label={t("admin.batches.bank")}>{row.bank ?? t("common.unknown")}</Cell>
                    <Cell label={t("admin.batches.sourceAccount")}>
                      {row.source_account === null ? (
                        t("common.unknown")
                      ) : (
                        <span className="font-mono" dir="ltr">
                          {row.source_account}
                        </span>
                      )}
                    </Cell>
                    <Cell label={t("admin.batches.mappingVersion")}>
                      {row.mapping_version === null
                        ? t("common.unknown")
                        : toPersianDigits(String(row.mapping_version))}
                    </Cell>
                    <Cell label={t("admin.batches.warningCount")}>
                      {/* A warning count above zero is worth a second look before opening; the
                          number says so, and the colour only supports it. */}
                      <span className={row.warning_count > 0 ? "text-warning" : undefined}>
                        {toPersianDigits(String(row.warning_count))}
                      </span>
                    </Cell>
                    <Cell label={t("admin.batches.preparedBy")}>
                      {row.prepared_by ?? t("common.unknown")}
                    </Cell>
                    <Cell label={t("admin.batches.finalizedBy")}>
                      {/* Null is a real answer: a draft has no finalizer. */}
                      {row.finalized_by ?? t("admin.batches.notFinalized")}
                    </Cell>
                    <Cell label={t("admin.batches.age")}>
                      {row.version_created_at !== null ? (
                        <Instant value={row.version_created_at} />
                      ) : (
                        t("common.unknown")
                      )}
                    </Cell>
                  </dl>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>
    </AdminShell>
  );
}

function Cell({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-bold">{children}</dd>
    </div>
  );
}
