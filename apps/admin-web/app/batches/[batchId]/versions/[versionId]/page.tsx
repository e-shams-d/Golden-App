"use client";

import { errorMessage, t, toPersianDigits } from "@gold/localization";
import { StateView } from "@gold/ui";
import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";

import { AdminShell } from "../../../../../components/admin-shell";
import { type DecisionKind, DecisionDialog } from "../../../../../components/decision-dialog";
import { DialogSummary, SummaryRow } from "../../../../../components/ui/admin-dialog";
import { Amount } from "../../../../../components/ui/amount";
import { CopyButton } from "../../../../../components/ui/copy-button";
import { PageSkeleton } from "../../../../../components/ui/table-skeleton";
import { IbanText } from "../../../../../components/ui/iban-text";
import { PageHeader } from "../../../../../components/ui/page-header";
import { adminAuthAdapter } from "../../../../../src/auth";
import {
  APPROVE_PURPOSE,
  type ApprovalView,
  approveVersion,
  fingerprint,
  isStale,
  readApprovalView,
  REJECT_PURPOSE,
  rejectVersion,
  STEP_UP_RESOURCE_TYPE,
  tomanFromIrr,
} from "../../../../../src/batches";

/**
 * What a manager decides on. §13.3 of the screen specification, field by field.
 *
 * **Nineteen mandatory fields, and the two that are easiest to leave out are the two that
 * matter.** "Finalizer identity" and "separation-of-duty status" are what tell a manager whether
 * this decision is theirs to take — and the second is the one a screen would naturally omit,
 * because the server refuses anyway. It refuses *after* somebody has read the whole file and
 * pressed a button, which is the wrong moment to learn it.
 *
 * **The separation status is not computed here.** It arrives decided, per actor, with the reason
 * naming which rule refuses. A client-side comparison would be a second opinion about a rule the
 * database enforces, and the two would eventually disagree.
 *
 * **The content hash is rendered as a fingerprint and carried whole.** §13.3 asks for a
 * "fingerprint", and twelve hex characters is what a person can compare by eye; the full digest
 * is what slice 2's approve command will quote back. S-2 records the choice.
 *
 * **Toman is derived here and nowhere else.** §13.3 asks for "total IRR and Toman equivalent";
 * `MONEY_TIME_CONTRACT.md:17` makes IRR integer strings the wire format, so the equivalent is a
 * rendering. S-1.
 */

type Phase =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly view: ApprovalView }
  | { readonly kind: "forbidden" }
  | { readonly kind: "missing" }
  | { readonly kind: "failed" };

export default function ApprovalDetailPage({
  params,
}: {
  params: Promise<{ batchId: string; versionId: string }>;
}) {
  const { batchId, versionId } = use(params);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });

  const phaseForError = (error: unknown): Phase => {
    const status = (error as { status?: number }).status;
    if (status === 403) return { kind: "forbidden" };
    if (status === 404) return { kind: "missing" };
    return { kind: "failed" };
  };

  const load = useCallback(
    (signal?: AbortSignal) =>
      readApprovalView(batchId, versionId, signal)
        .then((view) => setPhase({ kind: "ready", view }))
        .catch((error: unknown) => {
          if (!signal?.aborted) setPhase(phaseForError(error));
        }),
    [batchId, versionId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return (
    <AdminShell>
      <section>
        <PageHeader
          crumbs={[{ href: "/batches", label: t("admin.nav.batches") }]}
          title={t("admin.approval.title")}
        />

        {phase.kind === "loading" ? (
          <PageSkeleton label={t("admin.approval.loading")} />
        ) : null}

        {phase.kind === "forbidden" ? (
          <StateView
            description={t("admin.approval.forbidden")}
            headingLevel={2}
            kind="forbidden"
            title={t("admin.approval.forbiddenTitle")}
          />
        ) : null}

        {phase.kind === "missing" ? (
          <StateView
            description={t("admin.approval.missing")}
            headingLevel={2}
            kind="empty"
            title={t("admin.approval.missingTitle")}
          />
        ) : null}

        {phase.kind === "failed" ? (
          <StateView
            actions={
              <button
                className="rounded-control border border-default bg-panel px-4 py-2 font-bold"
                onClick={() => void load()}
                type="button"
              >
                {t("common.refresh")}
              </button>
            }
            description={t("admin.approval.failed")}
            headingLevel={2}
            kind="error"
            title={t("admin.approval.failedTitle")}
          />
        ) : null}

        {phase.kind === "ready" ? (
          <>
            {/*
              §13.4. The version this page was rendered from is no longer the batch's current one,
              which means somebody replaced it while the manager was reading. Five behaviours, and
              the page does all five: the command is blocked (the decision section is not
              rendered at all), the banner is prominent, the current version is linked, the page
              below stays readable as history, and — the one that needs saying — an open dialog is
              not transferred. It cannot be: `Decide` is not rendered in this branch, so a dialog
              inside it unmounts rather than re-targeting.
            */}
            {isStale(versionId, phase.view) ? (
              <div
                className="mt-4 rounded-card border-2 border-danger bg-danger-subtle p-4"
                data-testid="stale-banner"
                role="alert"
              >
                <p className="text-lg font-black">{t("admin.decide.staleTitle")}</p>
                <p className="mt-2 leading-8">{t("admin.decide.staleBody")}</p>
                <Link
                  className="mt-3 inline-block rounded-control border border-danger px-3 py-1 font-bold"
                  data-testid="stale-current-link"
                  href={`/batches/${phase.view.batch.id}/versions/${phase.view.version.id}`}
                >
                  {t("admin.decide.staleLink")}
                </Link>
              </div>
            ) : (
              <Decide
                batchId={phase.view.batch.id}
                onDecided={() => void load()}
                view={phase.view}
              />
            )}
            <Detail view={phase.view} />
          </>
        ) : null}
      </section>
    </AdminShell>
  );
}

/**
 * The decision, and the step-up it needs. §13.5 and §13.6.
 *
 * **The hash is captured when the dialog opens.** `openFor` stores it alongside the version id,
 * and `DecisionDialog` never receives either — the request is built here from what was captured,
 * so there is no path by which a re-read value could be sent. `UI-APPROVE-001`.
 *
 * **Nothing is shown as decided until the server says so.** `onDecided` is called after the
 * response and reloads the view; there is no local "approved" state to be wrong. `UI-APPROVE-002`.
 *
 * **Not rendered at all when the caller may not decide.** The separation status arrives from the
 * server, and a screen that offered the button anyway would be inviting a refusal rather than
 * explaining one.
 */
function Decide({
  batchId,
  onDecided,
  view,
}: {
  readonly batchId: string;
  readonly onDecided: () => void;
  readonly view: ApprovalView;
}) {
  const [open, setOpen] = useState<DecisionKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Captured at open time, from the view this component was rendered with. Read once so a later
  // re-render cannot change what a dialog already open would submit.
  const [captured, setCaptured] = useState<{ hash: string; versionId: string } | null>(null);

  if (view.prior_decision) {
    return (
      <p className="mt-4 rounded-card border border-default bg-subtle p-4">
        {t("admin.decide.recorded")}
      </p>
    );
  }

  if (!view.separation_of_duty.may_decide) return null;

  const openFor = (kind: DecisionKind) => {
    setCaptured({ hash: view.version.content_hash, versionId: view.version.id });
    setError(null);
    setOpen(kind);
  };

  const submit = ({ password, reason }: { password: string; reason: string }) => {
    if (!captured || open === null) return;
    setBusy(true);
    setError(null);

    const purpose = open === "approve" ? APPROVE_PURPOSE : REJECT_PURPOSE;
    const idempotencyKey = crypto.randomUUID();

    // The step-up is obtained for *this* action and *this* version, then **spent immediately**.
    //
    // The adapter is called directly rather than through `createAuthClient`, which is what this
    // app already does everywhere else — and here it is also the right shape: a recent-auth
    // context is single-use, so holding one in a cache to reuse would be holding something the
    // server will refuse the second time. `getRecentAuth`'s resource binding still matters for
    // any caller that does cache, which is why slice 2 fixed it.
    void adminAuthAdapter
      .reauthenticate({
        actionClass: purpose,
        challengeResponse: password,
        resourceType: STEP_UP_RESOURCE_TYPE,
        resourceId: captured.versionId,
      })
      .then((context) =>
        open === "approve"
          ? approveVersion({
              batchId,
              versionId: captured.versionId,
              expectedContentHash: captured.hash,
              recentAuthReference: context.reference,
              idempotencyKey,
            })
          : rejectVersion({
              batchId,
              versionId: captured.versionId,
              expectedContentHash: captured.hash,
              recentAuthReference: context.reference,
              idempotencyKey,
              reasonCode: "manager_rejected",
              reason,
            }),
      )
      .then(() => {
        // Only now. The server has recorded it; the reload is what makes the screen say so.
        setOpen(null);
        setCaptured(null);
        onDecided();
      })
      .catch((caught: unknown) => {
        const failure = (
          caught as { body?: { error?: { code?: string; message?: string } } }
        ).body?.error;
        setError(
          failure === undefined
            ? t("admin.decide.failed")
            : errorMessage(failure.code, failure.message),
        );
      })
      .finally(() => setBusy(false));
  };

  // The two buttons stay on the page while the dialog is open, so closing it returns focus to
  // the one that opened it; the modal makes them inert in the meantime.
  const buttons = (
    <div className="flex flex-wrap gap-3">
      <button
        className="admin-press inline-flex min-h-10 items-center rounded-control bg-accent px-5 font-bold text-inverse"
        data-testid="open-approve"
        onClick={() => openFor("approve")}
        type="button"
      >
        {t("admin.decide.approve")}
      </button>
      <button
        className="admin-press inline-flex min-h-10 items-center rounded-control border border-danger bg-panel px-5 font-bold text-danger hover:bg-danger-subtle"
        data-testid="open-reject"
        onClick={() => openFor("reject")}
        type="button"
      >
        {t("admin.decide.reject")}
      </button>
    </div>
  );

  // One tree whether or not the dialog is open: if opening it re-created the buttons, the one
  // that opened it would be gone by the time the dialog closed, and focus would fall to the page.
  let dialog: React.ReactNode = null;
  if (open !== null) {
    dialog = (
      <DecisionDialog
        busy={busy}
        error={error}
        kind={open}
        onCancel={() => {
          setOpen(null);
          setCaptured(null);
        }}
        onSubmit={submit}
        summary={<DecisionSummary view={view} />}
      />
    );
  }

  return (
    <div>
      {buttons}
      {dialog}
    </div>
  );
}

/**
 * What the manager is about to approve or reject, from the view the page rendered: the same
 * numbers as the detail below, gathered where the decision is made. The fingerprint is the
 * shortened content hash, so a manager comparing it with the preview file sees the same string.
 */
function DecisionSummary({ view }: { view: ApprovalView }) {
  return (
    <DialogSummary testId="decision-summary">
      <SummaryRow label={t("admin.approval.batchReference")}>
        <span dir="ltr">{view.batch.batch_number}</span> ·{" "}
        {t("admin.approval.exactVersion")} {toPersianDigits(String(view.version.version_number))}
      </SummaryRow>
      <SummaryRow label={t("admin.approval.rowCount")}>
        {toPersianDigits(String(view.version.row_count))}
      </SummaryRow>
      <SummaryRow emphasis label={t("admin.approval.totalIrr")}>
        <Amount value={view.version.total_amount_irr} />
      </SummaryRow>
      <SummaryRow label={t("admin.approval.totalToman")}>
        <Amount value={tomanFromIrr(view.version.total_amount_irr)} />
      </SummaryRow>
      <SummaryRow label={t("admin.approval.bank")}>
        {view.bank ?? t("common.unknown")} ·{" "}
        <span className="font-mono" dir="ltr">
          {view.source_account ?? t("common.unknown")}
        </span>
      </SummaryRow>
      <SummaryRow label={t("admin.approval.fingerprint")}>
        <code dir="ltr">{fingerprint(view.version.content_hash)}</code>
      </SummaryRow>
    </DialogSummary>
  );
}

function Detail({ view }: { view: ApprovalView }) {
  const warnings = view.version.validation_summary.warnings ?? [];

  return (
    <>
      {/* The separation status first, because it decides whether the rest is actionable. */}
      <div
        className={`mt-4 rounded-card border p-4 ${
          view.separation_of_duty.may_decide
            ? "border-default bg-subtle"
            : "border-danger bg-danger-subtle"
        }`}
        data-testid="separation-of-duty"
        role="status"
      >
        <p className="font-bold">
          {view.separation_of_duty.may_decide
            ? t("admin.approval.mayDecide")
            : t("admin.approval.mayNotDecide")}
        </p>
        {view.separation_of_duty.reason ? (
          <p className="mt-1 text-muted">{view.separation_of_duty.reason}</p>
        ) : null}
      </div>

      {view.prior_decision ? (
        <div
          className="mt-4 rounded-card border border-default bg-subtle p-4"
          data-testid="prior-decision"
        >
          <p className="font-bold">
            {t("admin.approval.priorDecision")}: {view.prior_decision.decision}
          </p>
          {view.prior_decision.reason ? (
            <p className="mt-1 text-muted">{view.prior_decision.reason}</p>
          ) : null}
        </div>
      ) : null}

      <dl className="admin-surface mt-6 grid grid-cols-2 gap-x-6 gap-y-4 p-5 sm:grid-cols-3 xl:grid-cols-4">
        <Cell label={t("admin.approval.batchReference")}>
          <span className="inline-flex items-center gap-2">
            <span dir="ltr">{view.batch.batch_number}</span>
            <CopyButton label={t("admin.approval.batchReference")} value={view.batch.batch_number} />
          </span>
        </Cell>
        <Cell label={t("admin.approval.exactVersion")}>
          {toPersianDigits(String(view.version.version_number))}
        </Cell>
        <Cell label={t("admin.approval.immutableStatus")}>{view.version.status}</Cell>
        <Cell label={t("admin.approval.totalIrr")}>
          <Amount className="text-lg" value={view.version.total_amount_irr} />
        </Cell>
        <Cell label={t("admin.approval.totalToman")}>
          <Amount value={tomanFromIrr(view.version.total_amount_irr)} />
        </Cell>
        <Cell label={t("admin.approval.requestCount")}>
          {toPersianDigits(String(view.request_count))}
        </Cell>
        <Cell label={t("admin.approval.rowCount")}>
          {toPersianDigits(String(view.version.row_count))}
        </Cell>
        <Cell label={t("admin.approval.traderCount")}>
          {toPersianDigits(String(view.trader_count))}
        </Cell>
        <Cell label={t("admin.approval.beneficiaryCount")}>
          {toPersianDigits(String(view.beneficiary_count))}
        </Cell>
        <Cell label={t("admin.approval.bank")}>{view.bank ?? t("common.unknown")}</Cell>
        <Cell label={t("admin.approval.bankProfileVersion")}>
          {view.bank_profile_version_number === null
            ? t("common.unknown")
            : toPersianDigits(String(view.bank_profile_version_number))}
        </Cell>
        <Cell label={t("admin.approval.mappingVersion")}>
          {view.mapping_version === null
            ? t("common.unknown")
            : toPersianDigits(String(view.mapping_version))}
        </Cell>
        <Cell label={t("admin.approval.sourceAccount")}>
          {view.source_account === null ? (
            t("common.unknown")
          ) : (
            <span className="font-mono" dir="ltr">
              {view.source_account}
            </span>
          )}
        </Cell>
        <Cell label={t("admin.approval.preparedBy")}>
          {view.prepared_by ?? t("common.unknown")}
        </Cell>
        <Cell label={t("admin.approval.finalizedBy")}>
          {view.finalized_by ?? t("admin.batches.notFinalized")}
        </Cell>
        <Cell label={t("admin.approval.fingerprint")}>
          <code data-testid="content-hash-fingerprint" title={view.version.content_hash}>
            {fingerprint(view.version.content_hash)}
          </code>
        </Cell>
      </dl>

      <h2 className="mt-8 text-xl font-black">{t("admin.approval.warnings")}</h2>
      {warnings.length === 0 ? (
        <p className="mt-2 text-muted">{t("admin.approval.noWarnings")}</p>
      ) : (
        <ul className="mt-2 list-disc ps-6" data-testid="warnings">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <h2 className="mt-8 text-xl font-black">{t("admin.approval.rows")}</h2>
      {/* The rows in file order, as a table: an accountant checks a name against an IBAN against
          an amount, and three columns line them up where a dash-joined sentence did not. The IBAN
          is grouped in fours and copyable as stored; the amount is grouped and right-aligned by
          the table's tabular digits. */}
      <div className="admin-table-wrap mt-3">
        <table className="admin-table" data-testid="ordered-rows">
          <caption className="sr-only">{t("admin.approval.rows")}</caption>
          <thead>
            <tr>
              <th className="w-14" scope="col">{t("adminUi.rowNumber")}</th>
              <th scope="col">{t("adminUi.beneficiary")}</th>
              <th scope="col">{t("adminUi.iban")}</th>
              <th scope="col">{t("adminUi.amount")}</th>
            </tr>
          </thead>
          <tbody>
            {view.items.map((item) => (
              <tr key={item.id}>
                <td className="admin-num text-muted">{toPersianDigits(String(item.row_order))}</td>
                <td className="font-bold">{item.beneficiary_name}</td>
                <td>
                  <span className="inline-flex items-center gap-2">
                    <IbanText value={item.beneficiary_iban} />
                    <CopyButton label={t("adminUi.iban")} value={item.beneficiary_iban} />
                  </span>
                </td>
                <td className="admin-num font-bold">
                  <Amount value={item.amount_irr} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mt-8 text-xl font-black">{t("admin.approval.preview")}</h2>
      {view.preview_export_id ? (
        <Link
          className="mt-2 inline-block rounded-control border border-default px-3 py-1 font-bold"
          data-testid="preview-export-link"
          href={`/bank-exports/${view.preview_export_id}`}
        >
          {t("admin.approval.previewAvailable")}
        </Link>
      ) : (
        <p className="mt-2 text-muted">{t("admin.approval.noPreview")}</p>
      )}
    </>
  );
}

function Cell({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 break-words font-bold">{children}</dd>
    </div>
  );
}
