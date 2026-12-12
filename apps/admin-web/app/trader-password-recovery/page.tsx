"use client";

import { stateForError } from "@gold/api-client";
import { t } from "@gold/localization";
import { BidiText, Instant, StateView, kindForApplicationState } from "@gold/ui";
import { useCallback, useEffect, useState } from "react";

import { AdminShell } from "../../components/admin-shell";
import {
  AdminDialog,
  DialogActions,
  DialogSummary,
  SummaryRow,
} from "../../components/ui/admin-dialog";
import { PageHeader } from "../../components/ui/page-header";
import { TableSkeleton } from "../../components/ui/table-skeleton";
import {
  dismissRecoveryRequest,
  generateTemporaryPassword,
  listRecoveryRequests,
  readRecoveryRequest,
  resetTraderPassword,
  type RecoveryRequest,
} from "../../src/trader-recovery";

/**
 * The trader password-recovery queue.
 *
 * **The control is the phone call, and this screen can only remind people of it.** A trader
 * who forgot their password asked from the trader app; the server answered them the same
 * whether or not the number was registered. What makes the reset safe is that staff call the
 * number shown here — the one on record — and speak to its owner before acting. So the reset
 * button says what the operator is attesting to, and asks once more before it acts.
 *
 * **The asking is the console's confirmation dialog**, the one staff resets and suspensions
 * use: it repeats who the person is, their business, the number on record and when they asked,
 * so the operator confirms against what the server holds, with focus on cancel so Enter alone
 * cannot reset anyone. It closes whatever the server answered; after a refusal the queue is
 * read again before anyone can ask for the same reset twice.
 *
 * **The temporary password is generated here and shown once.** The server returns nothing, by
 * design; the only place the value can be read is where it was chosen, and the operator reads
 * it out on the same call. It is cleared from the screen when anything else happens. There is
 * deliberately no copy button: the value is spoken on the call, not pasted into a message.
 *
 * **Every act re-reads the request first**, so the `If-Match` is one request old: two staff
 * members working the queue at once cannot both reset the same person and read out two
 * different passwords.
 *
 * **The buttons are not the control.** The server refuses a caller without `trader.suspend`;
 * an accountant can see the queue and is refused at the click.
 */

type Phase =
  | { readonly kind: "loading" }
  | { readonly kind: "ready" }
  | { readonly kind: "state"; readonly state: string };

type Notice =
  | { readonly kind: "reset"; readonly name: string; readonly password: string }
  | { readonly kind: "dismissed" };

function statusLabel(value: string): string {
  const known: Record<string, string> = {
    active: t("status.active"),
    suspended: t("status.suspended"),
    recovery_required: t("adminUsers.status.recoveryRequired"),
  };
  return known[value] ?? value;
}

const SECONDARY_BUTTON =
  "admin-press inline-flex min-h-9 items-center justify-center rounded-control border border-default bg-panel px-4 py-2 font-bold transition-colors hover:bg-subtle disabled:opacity-60";

export default function TraderPasswordRecoveryPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [requests, setRequests] = useState<readonly RecoveryRequest[]>([]);
  const [confirmingId, setConfirmingId] = useState<string | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<Notice | undefined>(undefined);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [reasonProblem, setReasonProblem] = useState<string | undefined>(undefined);

  const failed = (error: unknown): Phase => {
    const state = stateForError(error);
    return state === undefined ? { kind: "ready" } : { kind: "state", state };
  };

  const refresh = useCallback(async () => {
    try {
      setRequests(await listRecoveryRequests());
      setPhase({ kind: "ready" });
    } catch (error) {
      setPhase(failed(error));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listRecoveryRequests(controller.signal)
      .then((loaded) => {
        setRequests(loaded);
        setPhase({ kind: "ready" });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPhase(failed(error));
      });
    return () => controller.abort();
  }, []);

  async function reset(request: RecoveryRequest) {
    const temporary = generateTemporaryPassword();
    setBusyId(request.trader_user_id);
    setNotice(undefined);
    try {
      const { ifMatch } = await readRecoveryRequest(request.trader_user_id);
      await resetTraderPassword(
        request.trader_user_id,
        ifMatch,
        temporary,
        t("admin.traderRecovery.resetReason"),
      );
      setConfirmingId(undefined);
      setNotice({ kind: "reset", name: request.full_name, password: temporary });
      await refresh();
    } catch (error) {
      // Closed on a refusal too, so the dialog does not reopen over the refreshed queue: the
      // operator looks at what the server now holds before asking for this reset again.
      setConfirmingId(undefined);
      setPhase(failed(error));
    } finally {
      setBusyId(undefined);
    }
  }

  async function dismiss(request: RecoveryRequest) {
    const reason = (reasons[request.trader_user_id] ?? "").trim();
    if (!reason) {
      setReasonProblem(request.trader_user_id);
      return;
    }
    setReasonProblem(undefined);
    setBusyId(request.trader_user_id);
    setNotice(undefined);
    try {
      const { ifMatch } = await readRecoveryRequest(request.trader_user_id);
      await dismissRecoveryRequest(request.trader_user_id, ifMatch, reason);
      setNotice({ kind: "dismissed" });
      await refresh();
    } catch (error) {
      setPhase(failed(error));
    } finally {
      setBusyId(undefined);
    }
  }

  // Looked up in the list as the server last returned it, so a request someone else closed
  // in the meantime closes its dialog on the next refresh instead of confirming a stale row.
  const confirming = requests.find((request) => request.trader_user_id === confirmingId);

  return (
    <AdminShell>
      <PageHeader
        crumbs={[]}
        description={t("admin.traderRecovery.description")}
        title={t("admin.traderRecovery.title")}
      />

      {phase.kind === "loading" ? (
        <TableSkeleton columns={3} label={t("adminUi.loadingList")} />
      ) : null}

      {phase.kind === "state" ? (
        <div className="mt-6">
          <StateView
            actions={
              <button className={SECONDARY_BUTTON} onClick={() => void refresh()} type="button">
                {t("common.refresh")}
              </button>
            }
            description={t("admin.traderRecovery.genericFailure")}
            headingLevel={2}
            kind={kindForApplicationState(phase.state)}
            title={t("admin.traderRecovery.actionFailed")}
          />
        </div>
      ) : null}

      {phase.kind === "ready" ? (
        <>
          {notice?.kind === "reset" ? (
            <div
              className="mt-6 rounded-card border border-accent bg-accent-subtle p-4 leading-7"
              role="status"
            >
              <p>{t("admin.traderRecovery.resetDone").replace("{name}", notice.name)}</p>
              <p className="mt-2 text-2xl font-black tracking-wider">
                <BidiText>{notice.password}</BidiText>
              </p>
            </div>
          ) : null}
          {notice?.kind === "dismissed" ? (
            <p
              className="mt-6 rounded-card border border-accent bg-accent-subtle p-4 leading-7"
              role="status"
            >
              {t("admin.traderRecovery.dismissed")}
            </p>
          ) : null}

          <section aria-labelledby="recovery-heading" className="mt-6">
            <h2 className="text-xl font-black" id="recovery-heading">
              {t("admin.traderRecovery.listTitle")}
            </h2>

            {requests.length === 0 ? (
              <div className="mt-4">
                <StateView
                  description={t("admin.traderRecovery.emptyDescription")}
                  headingLevel={3}
                  kind="empty"
                  title={t("admin.traderRecovery.emptyTitle")}
                />
              </div>
            ) : (
              <ul className="mt-4 grid gap-3">
                {requests.map((request) => {
                  const id = request.trader_user_id;
                  const busy = busyId === id;
                  const reasonId = `dismiss-reason-${id}`;
                  return (
                    <li className="admin-surface p-5" key={id}>
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <p className="text-lg font-black">{request.full_name}</p>
                          <dl className="mt-2 grid gap-1 text-sm">
                            <div>
                              <dt className="inline text-muted">
                                {t("admin.traderRecovery.business")}:{" "}
                              </dt>
                              <dd className="inline">{request.trader_display_name}</dd>
                            </div>
                            <div>
                              <dt className="inline text-muted">
                                {t("admin.traderRecovery.phone")}:{" "}
                              </dt>
                              <dd className="inline font-bold">
                                <a className="underline" href={`tel:${request.phone_number}`}>
                                  <BidiText>{request.phone_number}</BidiText>
                                </a>
                              </dd>
                            </div>
                            <div>
                              <dt className="inline text-muted">
                                {t("admin.traderRecovery.requestedAt")}:{" "}
                              </dt>
                              <dd className="inline">
                                <Instant value={request.requested_at} />
                              </dd>
                            </div>
                          </dl>
                        </div>
                        <span className="rounded-full border border-current px-3 py-1 text-sm font-bold">
                          {statusLabel(request.status)}
                        </span>
                      </div>

                      <div className="mt-4">
                        <button
                          className={SECONDARY_BUTTON}
                          disabled={busy}
                          onClick={() => {
                            setNotice(undefined);
                            setConfirmingId(id);
                          }}
                          type="button"
                        >
                          {t("admin.traderRecovery.reset")}
                        </button>
                      </div>

                      <div className="mt-4 border-t border-default pt-4">
                        <label className="block text-sm font-bold" htmlFor={reasonId}>
                          {t("admin.traderRecovery.dismissReasonLabel")}
                        </label>
                        <p className="mt-1 text-sm text-muted" id={`${reasonId}-hint`}>
                          {t("admin.traderRecovery.dismissReasonHint")}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <input
                            aria-describedby={`${reasonId}-hint`}
                            aria-invalid={reasonProblem === id ? true : undefined}
                            className="min-w-0 flex-1 rounded-control border border-default bg-panel px-3 py-2"
                            disabled={busy}
                            id={reasonId}
                            onChange={(event) =>
                              setReasons((current) => ({ ...current, [id]: event.target.value }))
                            }
                            value={reasons[id] ?? ""}
                          />
                          <button
                            className={SECONDARY_BUTTON}
                            disabled={busy}
                            onClick={() => void dismiss(request)}
                            type="button"
                          >
                            {t("admin.traderRecovery.dismiss")}
                          </button>
                        </div>
                        {reasonProblem === id ? (
                          <p className="mt-2 text-sm font-bold text-danger" role="alert">
                            {t("admin.traderRecovery.reasonRequired")}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <AdminDialog
            busy={confirming !== undefined && busyId === confirming.trader_user_id}
            description={t("admin.traderRecovery.confirmReset")}
            onClose={() => setConfirmingId(undefined)}
            open={confirming !== undefined}
            testId="recovery-confirm"
            title={
              confirming === undefined
                ? ""
                : t("adminUi.resetTitle").replace("{name}", confirming.full_name)
            }
          >
            {confirming !== undefined ? (
              <>
                <DialogSummary>
                  <SummaryRow label={t("adminUi.account")}>{confirming.full_name}</SummaryRow>
                  <SummaryRow label={t("admin.traderRecovery.business")}>
                    {confirming.trader_display_name}
                  </SummaryRow>
                  <SummaryRow label={t("admin.traderRecovery.phone")}>
                    <BidiText>{confirming.phone_number}</BidiText>
                  </SummaryRow>
                  <SummaryRow label={t("admin.traderRecovery.requestedAt")}>
                    <Instant value={confirming.requested_at} />
                  </SummaryRow>
                </DialogSummary>
                <DialogActions
                  busy={busyId === confirming.trader_user_id}
                  busyLabel={t("adminUi.working")}
                  cancelLabel={t("admin.traderRecovery.cancel")}
                  confirmLabel={t("admin.traderRecovery.confirmResetAction")}
                  onCancel={() => setConfirmingId(undefined)}
                  onConfirm={() => void reset(confirming)}
                />
              </>
            ) : null}
          </AdminDialog>
        </>
      ) : null}
    </AdminShell>
  );
}
