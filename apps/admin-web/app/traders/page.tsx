"use client";

import { t, toPersianDigits } from "@gold/localization";
import { StateView } from "@gold/ui";
import { useCallback, useEffect, useState } from "react";

import { AdminShell } from "../../components/admin-shell";
import { PageHeader } from "../../components/ui/page-header";
import { SearchField, matchesQuery } from "../../components/ui/search-field";
import { SegmentedControl } from "../../components/ui/segmented-control";
import { TableSkeleton } from "../../components/ui/table-skeleton";
import { approveTrader, listTraders, readTrader, rejectTrader, type Trader } from "../../src/traders";

/**
 * The screen that turns approval from a database task into an operator's.
 *
 * **Every decision re-reads the business first.** The list is a snapshot, and between
 * rendering it and clicking a button another operator may have acted. So the handler
 * calls `readTrader` and sends back the `ETag` that read returned — the `If-Match` is
 * always one request old, never one page old. When it is stale the backend answers 412
 * and this shows the version-conflict state rather than retrying with a newer value,
 * because a decision the operator did not see the current state of is not their decision.
 *
 * **The buttons are not the control.** `12_Security_RBAC_Audit.md:625-626` makes the
 * backend authoritative; hiding a button for a caller without `trader.approve` would be
 * a convenience, and the 403 is what actually refuses them. This screen therefore shows
 * the refusal rather than pretending the action was never available.
 */

type Phase =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly traders: readonly Trader[] }
  | { readonly kind: "forbidden" }
  | { readonly kind: "failed" };

const PENDING = "pending_approval";

/** Persian for a stored status, or the raw value if something new appears. */
function statusLabel(value: string): string {
  const known: Record<string, string> = {
    pending_approval: t("status.pending_approval"),
    approved: t("status.approved"),
    rejected: t("status.rejected"),
    active: t("status.active"),
    inactive: t("status.inactive"),
    suspended: t("status.suspended"),
  };
  return known[value] ?? value;
}

export default function AdminTradersPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  // Which row has been asked to confirm. One at a time: opening a second confirmation
  // closes the first, so there is never a screen with two armed approvals on it.
  const [confirmingId, setConfirmingId] = useState<string | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  // Narrowing what is already on screen: the list is returned whole, so a filter here is exact
  // and costs no request. Everything by default, so a decision just made stays in view with its
  // new status; "waiting" is one click away and carries its count.
  const [show, setShow] = useState<"pending" | "all">("all");
  const [query, setQuery] = useState("");

  // A 403 is a different screen from a 500: one says "not for you", the other says "try
  // again". Rendering the same panel for both would send an operator to fix a network
  // they cannot fix.
  const phaseForError = (error: unknown): Phase =>
    (error as { status?: number }).status === 403 ? { kind: "forbidden" } : { kind: "failed" };

  const refresh = useCallback(async () => {
    try {
      setPhase({ kind: "ready", traders: await listTraders() });
    } catch (error) {
      setPhase(phaseForError(error));
    }
  }, []);

  // The initial load subscribes to the fetch and updates state from its callback, rather
  // than awaiting inside the effect body: `react-hooks/set-state-in-effect` refuses the
  // second shape, and it is right to — an effect that sets state synchronously can
  // cascade renders. The abort on unmount is the other half: without it, navigating away
  // mid-request sets state on a component that is gone.
  useEffect(() => {
    const controller = new AbortController();
    listTraders(controller.signal)
      .then((traders) => setPhase({ kind: "ready", traders }))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPhase(phaseForError(error));
      });
    return () => controller.abort();
  }, []);

  const decide = useCallback(
    async (trader: Trader, action: "approve" | "reject") => {
      setNotice(undefined);
      const reason = (reasons[trader.id] ?? "").trim();
      if (action === "reject" && !reason) {
        setNotice(t("admin.traders.reasonRequired"));
        return;
      }

      setBusyId(trader.id);
      setConfirmingId(undefined);
      try {
        // Re-read for the precondition. See the note above: one request old, not one
        // page old.
        const current = await readTrader(trader.id);
        if (action === "approve") {
          await approveTrader(trader.id, current.ifMatch);
        } else {
          await rejectTrader(trader.id, current.ifMatch, reason);
        }
        await refresh();
      } catch (error) {
        const status = (error as { status?: number }).status;
        setNotice(
          status === 412
            ? t("admin.traders.stale")
            : status === 403
              ? t("common.forbiddenAction")
              : t("admin.traders.decisionFailed"),
        );
        // A stale precondition means somebody else moved; showing them the new truth is
        // more useful than leaving the old rows on screen.
        if (status === 412) await refresh();
      } finally {
        setBusyId(undefined);
      }
    },
    [reasons, refresh],
  );

  const visible =
    phase.kind === "ready"
      ? phase.traders.filter(
          (trader) =>
            (show === "all" || trader.approval_status === PENDING) &&
            matchesQuery(query, [trader.display_name, trader.legal_name, trader.primary_phone]),
        )
      : [];

  return (
    <AdminShell>
      <PageHeader crumbs={[]} description={t("admin.traders.description")} title={t("admin.traders.title")} />
      <section>
        {notice ? (
          <p
            className="mb-4 rounded-card border border-accent bg-accent-subtle p-4 leading-7"
            role="alert"
          >
            {notice}
          </p>
        ) : null}

        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <SegmentedControl
            hideLegend
            legend={t("admin.traders.status")}
            name="trader-filter"
            onChange={setShow}
            options={[
              { value: "all", label: t("admin.requests.filterAll") },
              {
                value: "pending",
                label: t("status.pending_approval"),
                ...(phase.kind === "ready"
                  ? {
                      count: toPersianDigits(
                        phase.traders.filter((trader) => trader.approval_status === PENDING).length,
                      ),
                    }
                  : {}),
              },
            ]}
            value={show}
          />
          <SearchField label={t("adminUi.search")} onChange={setQuery} value={query} />
        </div>

        <div>
          {phase.kind === "loading" ? (
            <TableSkeleton columns={4} label={t("admin.traders.loading")} />
          ) : null}

          {phase.kind === "forbidden" ? (
            <StateView
              headingLevel={2}
              description={t("admin.traders.forbidden")}
              kind="forbidden"
              title={t("admin.traders.forbiddenTitle")}
            />
          ) : null}

          {phase.kind === "failed" ? (
            <StateView
              headingLevel={2}
              actions={
                <button
                  className="rounded-control border border-default bg-panel px-4 py-2 font-bold"
                  onClick={() => void refresh()}
                  type="button"
                >
                  {t("admin.traders.refresh")}
                </button>
              }
              description={t("admin.traders.failed")}
              kind="error"
              title={t("admin.traders.failedTitle")}
            />
          ) : null}

          {phase.kind === "ready" && phase.traders.length === 0 ? (
            <StateView
              headingLevel={2}
              description={t("admin.traders.empty")}
              kind="empty"
              title={t("admin.traders.emptyTitle")}
            />
          ) : null}

          {phase.kind === "ready" && phase.traders.length > 0 && visible.length === 0 ? (
            <p className="admin-surface p-6 text-muted" role="status">
              {query.trim() === ""
                ? t("admin.traders.empty")
                : t("adminUi.noMatches").replace("{query}", query)}
            </p>
          ) : null}

          {phase.kind === "ready" && visible.length > 0 ? (
            <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="sr-only">{t("admin.traders.title")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("admin.traders.name")}</th>
                  <th scope="col">{t("admin.traders.phone")}</th>
                  <th scope="col">{t("admin.traders.status")}</th>
                  <th scope="col">{t("admin.traders.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((trader) => (
                  <tr key={trader.id}>
                    <td className="font-bold">{trader.display_name}</td>
                    {/* The phone is a Latin-digit identifier inside a right-to-left
                        page, so it is isolated: without `dir="ltr"` the leading `+`
                        renders at the wrong end and the number reads as a different
                        one. */}
                    <td>
                      <span className="font-mono" dir="ltr">
                        {trader.primary_phone}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`inline-block rounded-full border px-3 py-0.5 text-xs font-bold ${
                          trader.approval_status === PENDING
                            ? "border-warning text-warning"
                            : trader.approval_status === "approved"
                              ? "border-success text-success"
                              : "border-default text-muted"
                        }`}
                      >
                        {statusLabel(trader.approval_status)}
                      </span>
                    </td>
                    <td>
                      {trader.approval_status === PENDING ? (
                        <div className="flex flex-wrap items-center gap-2">
                          {/* Two clicks, and the second one names the business. Approval is
                              audited, it is what lets this business create payment requests,
                              and the lifecycle has no way back from `approved` — so a stray
                              click is unrecoverable. Rejecting on this same row already asks
                              for a typed reason; this is the matching friction on the half
                              that had none.

                              The name is in the question because a table row is identified by
                              position, which is exactly what a misplaced click gets wrong. */}
                          {confirmingId === trader.id ? (
                            <span
                              className="flex flex-wrap items-center gap-2 rounded-control border-2 border-accent-strong bg-panel px-3 py-2"
                              data-testid="trader-approve-confirm"
                            >
                              <span>
                                {t("admin.traders.approveConfirm")} <b>{trader.display_name}</b>
                              </span>
                              <button
                                className="admin-press inline-flex min-h-8 items-center rounded-control bg-accent px-3 text-sm font-bold text-inverse disabled:opacity-60"
                                data-testid="trader-approve-yes"
                                disabled={busyId === trader.id}
                                onClick={() => void decide(trader, "approve")}
                                type="button"
                              >
                                {busyId === trader.id
                                  ? t("admin.traders.working")
                                  : t("admin.traders.approveYes")}
                              </button>
                              <button
                                className="admin-press inline-flex min-h-8 items-center rounded-control border border-default bg-panel px-3 text-sm"
                                disabled={busyId === trader.id}
                                onClick={() => setConfirmingId(undefined)}
                                type="button"
                              >
                                {t("common.cancel")}
                              </button>
                            </span>
                          ) : (
                            <button
                              className="admin-press inline-flex min-h-8 items-center rounded-control bg-accent px-3 text-sm font-bold text-inverse disabled:opacity-60"
                              disabled={busyId === trader.id}
                              onClick={() => setConfirmingId(trader.id)}
                              type="button"
                            >
                              {busyId === trader.id
                                ? t("admin.traders.working")
                                : t("admin.traders.approve")}
                            </button>
                          )}
                          <label className="flex items-center gap-2">
                            <span className="sr-only">{t("admin.traders.reasonLabel")}</span>
                            <input
                              className="min-h-8 rounded-control border border-default bg-panel px-3 text-sm"
                              onChange={(event) =>
                                setReasons((current) => ({
                                  ...current,
                                  [trader.id]: event.target.value,
                                }))
                              }
                              placeholder={t("admin.traders.reasonLabel")}
                              type="text"
                              value={reasons[trader.id] ?? ""}
                            />
                          </label>
                          <button
                            className="admin-press inline-flex min-h-8 items-center rounded-control border border-danger bg-panel px-3 text-sm font-bold text-danger hover:bg-danger-subtle disabled:opacity-60"
                            disabled={busyId === trader.id}
                            onClick={() => void decide(trader, "reject")}
                            type="button"
                          >
                            {t("admin.traders.reject")}
                          </button>
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          ) : null}
        </div>
      </section>
    </AdminShell>
  );
}
