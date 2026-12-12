"use client";

import { stateForError } from "@gold/api-client";
import { t, toPersianDigits } from "@gold/localization";
import { StateView, kindForApplicationState } from "@gold/ui";
import { useCallback, useEffect, useState } from "react";

import { AdminShell } from "../../components/admin-shell";
import {
  AdminDialog,
  DialogActions,
  DialogSummary,
  SummaryRow,
} from "../../components/ui/admin-dialog";
import { CopyButton } from "../../components/ui/copy-button";
import { PageHeader } from "../../components/ui/page-header";
import { PasswordInput } from "../../components/ui/password-input";
import { SearchField, matchesQuery } from "../../components/ui/search-field";
import { TableSkeleton } from "../../components/ui/table-skeleton";
import {
  changeAdminUserState,
  createAdminUser,
  listAdminUsers,
  listRoles,
  readAdminUser,
  resetAdminUserPassword,
  type AdminUser,
  type Role,
} from "../../src/admin-users";

/**
 * Staff administration, which slice 8E built ten routes for and no way to reach.
 *
 * **Every write re-reads the account first.** The list is a snapshot, and between rendering
 * it and clicking a button another administrator may have acted. So each handler calls
 * `readAdminUser` and echoes the `ETag` that read returned — the `If-Match` is one request
 * old, never one page old. A 412 shows the stale-version state rather than retrying with a
 * fresher value, because a change the operator did not see the current state of is not
 * their change.
 *
 * **The state comes from `stateForError`**, the mapping slice 10C built and no screen used.
 * Eighteen application states, one table, and this is the first screen driven by it: a 403
 * is `permission-denied`, a 412 is `stale-version`, a 400 is `workflow-rejection`, and a
 * lost connection is `timeout-uncertain` rather than a failure — which matters here more
 * than anywhere, because a suspension whose outcome is unknown must not be retried blind.
 *
 * **Two refusals this screen surfaces rather than prevents.** The server refuses a
 * self-reset and refuses suspending the last account that can administer staff. Both are
 * business rules with reasons, and both arrive as a 400 whose message is written to be read
 * by an operator — so the message is rendered rather than replaced with a generic one.
 */

type Phase =
  | { readonly kind: "loading" }
  | { readonly kind: "ready" }
  | { readonly kind: "state"; readonly state: string; readonly detail?: string };

const NEW_ACCOUNT = {
  username: "",
  fullName: "",
  password: "",
  roleCode: "accountant",
};

function statusLabel(value: string): string {
  const known: Record<string, string> = {
    active: t("status.active"),
    suspended: t("status.suspended"),
    recovery_required: t("adminUsers.status.recoveryRequired"),
    deactivated: t("adminUsers.status.deactivated"),
  };
  return known[value] ?? value;
}

export default function AdminUsersPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [accounts, setAccounts] = useState<readonly AdminUser[]>([]);
  const [roles, setRoles] = useState<readonly Role[]>([]);
  const [draft, setDraft] = useState(NEW_ACCOUNT);
  const [busyId, setBusyId] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  // The temporary password a reset just issued, kept only so it can be copied once. Cleared by
  // the next action, as the notice that shows it is.
  const [issued, setIssued] = useState<string | undefined>(undefined);
  // The suspension or reset waiting for its confirmation. Reactivation needs none: it restores
  // access rather than removing it, and it is one click to undo.
  const [pending, setPending] = useState<
    { readonly account: AdminUser; readonly action: "suspend" | "reset" } | undefined
  >(undefined);
  const [query, setQuery] = useState("");

  /** Every failure goes through the one mapping, with the server's message kept beside it. */
  const failed = (error: unknown): Phase => {
    const state = stateForError(error);
    // An abort is the caller's own navigation and is not a condition to render.
    if (state === undefined) return { kind: "ready" };
    const detail = (error as { message?: string }).message;
    return detail ? { kind: "state", state, detail } : { kind: "state", state };
  };

  const refresh = useCallback(async () => {
    try {
      const [loadedAccounts, loadedRoles] = await Promise.all([listAdminUsers(), listRoles()]);
      setAccounts(loadedAccounts);
      setRoles(loadedRoles);
      setPhase({ kind: "ready" });
    } catch (error) {
      setPhase(failed(error));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([listAdminUsers(controller.signal), listRoles(controller.signal)])
      .then(([loadedAccounts, loadedRoles]) => {
        setAccounts(loadedAccounts);
        setRoles(loadedRoles);
        setPhase({ kind: "ready" });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPhase(failed(error));
      });
    return () => controller.abort();
  }, []);

  async function submitNew(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(undefined);
    try {
      const created = await createAdminUser({
        username: draft.username.trim(),
        fullName: draft.fullName.trim(),
        password: draft.password,
        roleCodes: [draft.roleCode],
      });
      // Cleared immediately: the password lived in React state for one submit and must not
      // survive it on a shared machine.
      setDraft(NEW_ACCOUNT);
      setNotice(t("adminUsers.created").replace("{username}", created.username));
      await refresh();
    } catch (error) {
      setPhase(failed(error));
    }
  }

  async function changeState(account: AdminUser, action: "suspend" | "reactivate") {
    setBusyId(account.id);
    setNotice(undefined);
    setIssued(undefined);
    try {
      // Re-read, so the precondition is one request old rather than one page old.
      const { ifMatch } = await readAdminUser(account.id);
      const reason = action === "suspend" ? t("adminUsers.defaultSuspendReason") : undefined;
      await changeAdminUserState(account.id, action, ifMatch, reason);
      setNotice(t(action === "suspend" ? "adminUsers.suspended" : "adminUsers.reactivated"));
      await refresh();
    } catch (error) {
      setPhase(failed(error));
    } finally {
      setBusyId(undefined);
    }
  }

  async function resetPassword(account: AdminUser) {
    // Generated in the browser and shown once. The server returns nothing, which is the
    // obligation; somebody has to be able to read the value they are about to communicate,
    // and the only place it can be read is where it was chosen.
    const temporary = `Reset-${globalThis.crypto.randomUUID().slice(0, 12)}`;
    setBusyId(account.id);
    setNotice(undefined);
    setIssued(undefined);
    try {
      const { ifMatch } = await readAdminUser(account.id);
      await resetAdminUserPassword(
        account.id,
        ifMatch,
        temporary,
        t("adminUsers.defaultResetReason"),
      );
      setNotice(t("adminUsers.resetDone").replace("{password}", temporary));
      setIssued(temporary);
      await refresh();
    } catch (error) {
      setPhase(failed(error));
    } finally {
      setBusyId(undefined);
    }
  }

  /** Runs the confirmed action, then closes the dialog whatever the server answered. */
  async function confirmPending() {
    if (pending === undefined) return;
    if (pending.action === "suspend") await changeState(pending.account, "suspend");
    else await resetPassword(pending.account);
    setPending(undefined);
  }

  const shown = accounts.filter((account) =>
    matchesQuery(query, [account.full_name, account.username, ...account.role_codes]),
  );

  return (
    <AdminShell>
      <PageHeader crumbs={[]} description={t("adminUsers.description")} title={t("adminUsers.title")} />

      {phase.kind === "loading" ? (
        <TableSkeleton columns={5} label={t("adminUi.loadingList")} />
      ) : null}

      {phase.kind === "state" ? (
        <div className="mt-6">
          <StateView
            actions={
              <button
                className="admin-press rounded-control border border-default bg-panel px-4 py-3 font-bold"
                onClick={() => void refresh()}
                type="button"
              >
                {t("common.refresh")}
              </button>
            }
            // The server's own message when it wrote one for a person to read — the
            // last-administrator refusal and the self-reset refusal both do — and the
            // state's generic description otherwise.
            description={phase.detail ?? t("adminUsers.genericFailure")}
            headingLevel={2}
            kind={kindForApplicationState(phase.state)}
            title={t("adminUsers.actionFailed")}
          />
        </div>
      ) : null}

      {phase.kind === "ready" ? (
        <>
          {notice ? (
            <div
              className="mb-6 flex flex-wrap items-center gap-3 rounded-card border border-accent bg-accent-subtle p-4 leading-7"
              role="status"
            >
              <p className="min-w-0 flex-1">{notice}</p>
              {issued !== undefined ? (
                <CopyButton label={t("adminUsers.password")} value={issued} />
              ) : null}
            </div>
          ) : null}

          <section aria-labelledby="accounts-heading">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 className="text-xl font-black" id="accounts-heading">
                {t("adminUsers.listTitle")}
              </h2>
              <SearchField label={t("adminUi.search")} onChange={setQuery} value={query} />
            </div>

            {accounts.length === 0 ? (
              <div className="mt-4">
                <StateView
                  description={t("adminUsers.emptyDescription")}
                  headingLevel={3}
                  kind="empty"
                  title={t("adminUsers.emptyTitle")}
                />
              </div>
            ) : shown.length === 0 ? (
              <p className="admin-surface mt-4 p-6 text-muted" role="status">
                {t("adminUi.noMatches").replace("{query}", query)}
              </p>
            ) : (
              <div className="admin-table-wrap mt-4">
                <table className="admin-table">
                  <caption className="sr-only">
                    {t("adminUsers.listTitle")}
                    {" — "}
                    {t("adminUi.matches")
                      .replace("{shown}", toPersianDigits(shown.length))
                      .replace("{total}", toPersianDigits(accounts.length))}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{t("adminUi.account")}</th>
                      <th scope="col">{t("adminUi.username")}</th>
                      <th scope="col">{t("adminUi.roles")}</th>
                      <th scope="col">{t("trader.request.status")}</th>
                      <th scope="col">{t("admin.traders.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((account) => (
                      <tr key={account.id}>
                        <td className="font-bold">{account.full_name}</td>
                        <td>
                          <span className="font-mono" dir="ltr">
                            {account.username}
                          </span>
                        </td>
                        <td>
                          <span className="font-mono text-xs" dir="ltr">
                            {account.role_codes.join(", ")}
                          </span>
                        </td>
                        <td>
                          {/* The word carries the state; the border only frames it. */}
                          <span
                            className={`inline-block rounded-full border px-3 py-0.5 text-xs font-bold ${
                              account.status === "active"
                                ? "border-success text-success"
                                : "border-danger text-danger"
                            }`}
                          >
                            {statusLabel(account.status)}
                          </span>
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-2">
                            {account.status === "suspended" ? (
                              <button
                                className="admin-press inline-flex min-h-8 items-center rounded-control border border-default bg-panel px-3 text-sm font-bold hover:bg-subtle disabled:opacity-60"
                                disabled={busyId === account.id}
                                onClick={() => void changeState(account, "reactivate")}
                                type="button"
                              >
                                {t("adminUsers.reactivate")}
                              </button>
                            ) : (
                              <button
                                className="admin-press inline-flex min-h-8 items-center rounded-control border border-danger bg-panel px-3 text-sm font-bold text-danger hover:bg-danger-subtle disabled:opacity-60"
                                disabled={busyId === account.id}
                                onClick={() => setPending({ account, action: "suspend" })}
                                type="button"
                              >
                                {t("adminUsers.suspend")}
                              </button>
                            )}
                            <button
                              className="admin-press inline-flex min-h-8 items-center rounded-control border border-default bg-panel px-3 text-sm font-bold hover:bg-subtle disabled:opacity-60"
                              disabled={busyId === account.id}
                              onClick={() => setPending({ account, action: "reset" })}
                              type="button"
                            >
                              {t("adminUsers.resetPassword")}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* The confirmation before a suspension or a reset: who, which roles, and what happens
              to their sessions. Both end the person's sessions on the spot, and neither can be
              taken back by the next click the way a reactivation can. */}
          <AdminDialog
            busy={pending !== undefined && busyId === pending.account.id}
            description={
              pending?.action === "reset" ? t("adminUi.resetBody") : t("adminUi.suspendBody")
            }
            onClose={() => setPending(undefined)}
            open={pending !== undefined}
            testId="staff-confirm"
            title={
              pending === undefined
                ? ""
                : (pending.action === "reset" ? t("adminUi.resetTitle") : t("adminUi.suspendTitle")).replace(
                    "{name}",
                    pending.account.full_name,
                  )
            }
            tone={pending?.action === "suspend" ? "danger" : "default"}
          >
            {pending !== undefined ? (
              <>
                <DialogSummary>
                  <SummaryRow label={t("adminUi.account")}>{pending.account.full_name}</SummaryRow>
                  <SummaryRow label={t("adminUi.username")}>
                    <span className="font-mono" dir="ltr">
                      {pending.account.username}
                    </span>
                  </SummaryRow>
                  <SummaryRow label={t("adminUi.roles")}>
                    <span className="font-mono" dir="ltr">
                      {pending.account.role_codes.join(", ")}
                    </span>
                  </SummaryRow>
                  <SummaryRow label={t("trader.request.status")}>
                    {statusLabel(pending.account.status)}
                  </SummaryRow>
                </DialogSummary>
                <DialogActions
                  busy={busyId === pending.account.id}
                  busyLabel={t("adminUi.working")}
                  cancelLabel={t("common.cancel")}
                  confirmLabel={
                    pending.action === "reset" ? t("adminUi.resetConfirm") : t("adminUi.suspendConfirm")
                  }
                  onCancel={() => setPending(undefined)}
                  onConfirm={() => void confirmPending()}
                  tone={pending.action === "suspend" ? "danger" : "default"}
                />
              </>
            ) : null}
          </AdminDialog>

          <section aria-labelledby="create-heading" className="mt-8">
            <h2 className="text-xl font-black" id="create-heading">
              {t("adminUsers.createTitle")}
            </h2>
            <form
              className="admin-surface mt-4 grid max-w-xl gap-4 p-5"
              onSubmit={(event) => void submitNew(event)}
            >
              <label className="grid gap-2 font-bold">
                {t("adminUsers.username")}
                <input
                  autoComplete="off"
                  className="min-h-9 rounded-control border border-default bg-panel px-3 py-2 font-normal"
                  dir="ltr"
                  name="username"
                  onChange={(event) => setDraft({ ...draft, username: event.target.value })}
                  required
                  value={draft.username}
                />
              </label>
              <label className="grid gap-2 font-bold">
                {t("adminUsers.fullName")}
                <input
                  className="min-h-9 rounded-control border border-default bg-panel px-3 py-2 font-normal"
                  name="full_name"
                  onChange={(event) => setDraft({ ...draft, fullName: event.target.value })}
                  required
                  value={draft.fullName}
                />
              </label>
              <label className="grid gap-2 font-bold">
                {t("adminUsers.password")}
                <PasswordInput
                  autoComplete="new-password"
                  className="font-normal"
                  name="password"
                  onChange={(event) => setDraft({ ...draft, password: event.target.value })}
                  required
                  value={draft.password}
                />
              </label>
              <label className="grid gap-2 font-bold">
                {t("adminUsers.role")}
                <select
                  className="min-h-9 rounded-control border border-default bg-panel px-3 font-normal"
                  name="role_code"
                  onChange={(event) => setDraft({ ...draft, roleCode: event.target.value })}
                  value={draft.roleCode}
                >
                  {/* From the server's own role list, not a literal. A screen offering a role
                      the deployment does not have would fail at submit with a message about
                      a code the operator never typed. */}
                  {roles.map((role) => (
                    <option key={role.id} value={role.code}>
                      {role.code}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="admin-press inline-flex min-h-10 items-center justify-center rounded-control bg-action px-4 font-bold text-inverse hover:bg-action-hover"
                type="submit"
              >
                {t("adminUsers.create")}
              </button>
            </form>
          </section>
        </>
      ) : null}
    </AdminShell>
  );
}
