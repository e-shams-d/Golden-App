"use client";

import {
  paymentRequestStatusLabel,
  t,
  toGroupedPersianDigits,
  toPersianDigits,
} from "@gold/localization";
import { BidiText, StateView } from "@gold/ui";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { AdminShell } from "../../../components/admin-shell";
import { ConfirmDialog, SummaryRow } from "../../../components/ui/admin-dialog";
import { Amount } from "../../../components/ui/amount";
import { CopyButton } from "../../../components/ui/copy-button";
import { IbanText } from "../../../components/ui/iban-text";
import { PageHeader } from "../../../components/ui/page-header";
import { PageSkeleton } from "../../../components/ui/table-skeleton";
import {
  listRevisions,
  markEligible,
  readRequest,
  requestCorrection,
  startReview,
  type DetailWithPrecondition,
  type Revision,
} from "../../../src/payment-requests";

/**
 * One request, its history, and the centre's three decisions.
 *
 * **Marking eligible is not manager approval.** `12_Security_RBAC_Audit.md:904` says so in one
 * sentence and the screen says it too, in Persian, next to the button — because the phrase
 * "تأیید برای پرداخت" invites exactly that misreading, and an accountant who believes they are
 * approving a payment is an accountant operating under the wrong idea of their own authority.
 * Slice 9 gates the property; this sentence is for the person.
 *
 * **Which buttons appear comes from `allowed_actions`.** The server derives it from the same
 * tables the commands guard with, so the screen never decides for itself that a transition is
 * legal. Advisory rather than a control — the command still refuses, and
 * `12_Security_RBAC_Audit.md:625-626` keeps the backend authoritative — but it means no button
 * here answers 400.
 *
 * **Every decision re-reads first.** The `If-Match` is one request old, never one page old:
 * between rendering and clicking, the trader may have filed a correction. `mark_eligible`
 * carries the revision id from the read that populated this screen, so a correction that
 * landed while the accountant was reading fails the command instead of quietly approving a
 * revision nobody looked at.
 *
 * Until the 2026-12-12 re-review the code did not do what that sentence says: it took the
 * revision id from the re-read, which is exactly the revision nobody looked at. It now sends the
 * one the confirmation showed, and says the request changed if the re-read has moved past it.
 */

/** The decision to mark eligible, as its confirmation shows it: the revision and the note. */
type EligibleCheck = Readonly<{ revision: Revision; reviewNote: string | null }>;

type Phase =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly detail: DetailWithPrecondition;
      readonly history: readonly Revision[];
      readonly currentRevisionId: string | null;
    }
  | { readonly kind: "forbidden" }
  | { readonly kind: "failed" };

const START_REVIEW = "payment_request.start_review";
const REQUEST_CORRECTION = "payment_request.request_correction";
const MARK_ELIGIBLE = "payment_request.mark_eligible";

export default function AdminRequestPage() {
  const parameters = useParams<{ requestId: string }>();
  const requestId = parameters.requestId;

  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | undefined>(undefined);

  const [reasonCode, setReasonCode] = useState("");
  const [messageToTrader, setMessageToTrader] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [eligibleCheck, setEligibleCheck] = useState<EligibleCheck | null>(null);

  const phaseForError = (error: unknown): Phase =>
    (error as { status?: number }).status === 403 ? { kind: "forbidden" } : { kind: "failed" };

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const detail = await readRequest(requestId, signal);
      const history = await listRevisions(requestId, signal);
      return {
        kind: "ready" as const,
        detail,
        history: history.items,
        currentRevisionId: history.current_revision_id,
      };
    },
    [requestId],
  );

  const refresh = useCallback(async () => {
    try {
      setPhase(await load());
    } catch (error) {
      setPhase(phaseForError(error));
    }
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then(setPhase)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPhase(phaseForError(error));
      });
    return () => controller.abort();
  }, [load]);

  const decide = useCallback(
    async (what: "review" | "correction" | "eligible", check?: EligibleCheck) => {
      setNotice(undefined);

      if (what === "correction" && (!reasonCode.trim() || !messageToTrader.trim())) {
        setNotice(t("admin.request.correctionNeedsBoth"));
        return;
      }

      setBusy(true);
      try {
        // Re-read for the precondition. One request old, not one page old.
        const fresh = await readRequest(requestId);
        if (what === "review") {
          await startReview(requestId, fresh.ifMatch);
        } else if (what === "correction") {
          await requestCorrection(requestId, fresh.ifMatch, {
            reasonCode: reasonCode.trim(),
            messageToTrader: messageToTrader.trim(),
            internalNote: internalNote.trim() || null,
          });
          setReasonCode("");
          setMessageToTrader("");
          setInternalNote("");
        } else {
          // The revision the confirmation showed, never the re-read's: if a correction landed in
          // between, that is a revision nobody has looked at, and approving it is the mistake
          // this guard exists for.
          if (check === undefined) {
            setNotice(t("admin.request.actionFailed"));
            return;
          }
          if (fresh.detail.request.current_revision_id !== check.revision.id) {
            setNotice(t("admin.request.stale"));
            await refresh();
            return;
          }
          await markEligible(requestId, fresh.ifMatch, {
            expectedRevisionId: check.revision.id,
            reviewNote: check.reviewNote,
          });
          setReviewNote("");
        }
        await refresh();
      } catch (error) {
        const status = (error as { status?: number }).status;
        setNotice(
          status === 412
            ? t("admin.request.stale")
            : status === 403
              ? t("common.forbiddenAction")
              : t("admin.request.actionFailed"),
        );
        if (status === 412) await refresh();
      } finally {
        setBusy(false);
        // Closed only after the server has answered and the request has been re-read.
        setEligibleCheck(null);
      }
    },
    [internalNote, messageToTrader, reasonCode, refresh, requestId],
  );

  // The header comes first in every state, so the way back to the list is there while the
  // request loads and when it cannot be shown.
  const header = (
    <PageHeader
      crumbs={[{ href: "/requests", label: t("admin.nav.requests") }]}
      title={t("admin.request.title")}
    />
  );

  if (phase.kind === "loading") {
    return (
      <AdminShell>
        {header}
        <PageSkeleton label={t("admin.request.loading")} />
      </AdminShell>
    );
  }

  if (phase.kind === "forbidden") {
    return (
      <AdminShell>
        {header}
        <StateView
          headingLevel={2}
          description={t("admin.requests.forbidden")}
          kind="forbidden"
          title={t("admin.requests.forbiddenTitle")}
        />
      </AdminShell>
    );
  }

  if (phase.kind === "failed") {
    return (
      <AdminShell>
        {header}
        <StateView
          headingLevel={2}
          description={t("admin.request.failed")}
          kind="error"
          title={t("admin.request.failedTitle")}
        />
      </AdminShell>
    );
  }

  const { request, allowed_actions: allowed } = phase.detail.detail;

  return (
    <AdminShell>
      <PageHeader
        crumbs={[{ href: "/requests", label: t("admin.nav.requests") }]}
        meta={
          <>
            <BidiText className="font-bold">{request.request_number}</BidiText>
            <CopyButton label={t("adminUi.requestNumber")} value={request.request_number} />
            <span className="text-muted">·</span>
            <span className="text-muted">{t("trader.request.status")}:</span>
            <span className="font-bold">{paymentRequestStatusLabel(request.status)}</span>
          </>
        }
        title={t("admin.request.title")}
      />
      <section className="admin-surface p-6">

        {/*
          M11 Screens slice 4. The way to the publication screen.

          **Not gated on a status, and deliberately.** That screen shows the publication *history*
          as well as the preview and publish controls, so it has something to say from the moment a
          result exists — and its own emptiness is honest ("nothing has been published yet") where
          a hidden link would leave an accountant with no way to look. The controls inside it are
          the ones the server refuses; §20.1, the frontend is not the control.

          There is no `allowed_actions` entry to gate on either: that projection covers the
          request's own commands, and publishing is a command about the *result*.
        */}
        <p className="mt-4">
          <Link
            className="rounded-control border border-accent bg-accent-subtle px-4 py-2 font-bold"
            href={`/requests/${requestId}/publication`}
          >
            {t("publication.viewPublication")}
          </Link>
        </p>

        {request.review_note ? (
          <p className="mt-4 rounded-card border border-default p-4 leading-7">
            <span className="font-bold">{t("admin.request.reviewNote")}: </span>
            {request.review_note}
          </p>
        ) : null}

        {notice ? (
          <p
            className="mt-4 rounded-card border border-accent bg-accent-subtle p-4 leading-7"
            role="alert"
          >
            {notice}
          </p>
        ) : null}

        <section className="mt-6">
          <h2 className="text-xl font-black">{t("admin.request.history")}</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {phase.history.map((revision) => (
              <li
                className={`rounded-card border p-4 ${
                  revision.id === phase.currentRevisionId
                    ? "border-accent"
                    : "border-default"
                }`}
                key={revision.id}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-bold">
                    {t("trader.request.revision")} {toPersianDigits(revision.revision_number)}
                  </span>
                  {revision.id === phase.currentRevisionId ? (
                    <span className="rounded-full bg-accent px-3 py-1 text-sm text-inverse">
                      {t("trader.request.current")}
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-bold">{revision.beneficiary_name_snapshot}</span>
                  <IbanText value={revision.beneficiary_iban_snapshot} />
                  <CopyButton label={t("adminUi.iban")} value={revision.beneficiary_iban_snapshot} />
                </p>
                {/* Right-to-left, and so the arrow points left. Inside `dir="ltr"` each unit
                    landed on its number's right ("تومان ۱۲۰"); in this direction the entered
                    amount sits first, at the right, and `←` leads the eye on to the canonical
                    one. `→` would now point backwards: arrows are not mirrored by bidi. */}
                <p className="mt-1">
                  {revision.entered_amount
                    ? `${toGroupedPersianDigits(revision.entered_amount.value)} ${
                        revision.entered_amount.unit === "TOMAN"
                          ? t("money.unit.TOMAN")
                          : t("money.unit.IRR")
                      } ← ${toGroupedPersianDigits(revision.amount_irr)} ${t("money.unit.IRR")}`
                    : `${toGroupedPersianDigits(revision.amount_irr)} ${t("money.unit.IRR")}`}
                </p>
                {revision.description ? (
                  <p className="mt-1 text-muted">{revision.description}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        {allowed.includes(START_REVIEW) ? (
          <div className="mt-6">
            <button
              className="rounded-control bg-accent px-6 py-3 font-bold text-inverse disabled:opacity-60"
              disabled={busy}
              onClick={() => void decide("review")}
              type="button"
            >
              {busy ? t("admin.request.working") : t("admin.request.startReview")}
            </button>
          </div>
        ) : null}

        {allowed.includes(REQUEST_CORRECTION) ? (
          <section className="mt-8 rounded-card border border-default p-5">
            <h2 className="text-xl font-black">{t("admin.request.requestCorrection")}</h2>
            <form
              className="mt-4 flex max-w-2xl flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void decide("correction");
              }}
            >
              <label className="flex flex-col gap-2">
                <span className="font-bold">{t("admin.request.reasonCode")}</span>
                <input
                  className="rounded-control border border-default px-3 py-2"
                  onChange={(event) => setReasonCode(event.target.value)}
                  required
                  type="text"
                  value={reasonCode}
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className="font-bold">{t("admin.request.messageToTrader")}</span>
                {/* What the trader's screen renders. Required, because a return with no
                    message is a request whose owner cannot tell what to change. */}
                <textarea
                  className="rounded-control border border-default px-3 py-2"
                  onChange={(event) => setMessageToTrader(event.target.value)}
                  required
                  rows={3}
                  value={messageToTrader}
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className="font-bold">{t("admin.request.internalNote")}</span>
                {/* Audit-only. It is never rendered to the trader and never returned by any
                    read, which is what "trader responses omit internal-only data" means. */}
                <textarea
                  className="rounded-control border border-default px-3 py-2"
                  onChange={(event) => setInternalNote(event.target.value)}
                  rows={2}
                  value={internalNote}
                />
              </label>
              <div>
                <button
                  className="rounded-control border border-default px-6 py-3 font-bold disabled:opacity-60"
                  disabled={busy}
                  type="submit"
                >
                  {busy ? t("admin.request.working") : t("admin.request.requestCorrection")}
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {allowed.includes(MARK_ELIGIBLE) ? (
          <section className="mt-8 rounded-card border border-default p-5">
            <h2 className="text-xl font-black">{t("admin.request.markEligible")}</h2>
            <p className="mt-2 font-bold leading-8">{t("admin.request.notManagerApproval")}</p>
            <form
              className="mt-4 flex max-w-2xl flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                // The summary first. Enter in the note submits this form, and a decision that
                // sends a request towards payment is not one Enter should make (doc 21 §5.1).
                const current = phase.history.find(
                  (revision) => revision.id === phase.currentRevisionId,
                );
                if (current === undefined) {
                  setNotice(t("admin.request.actionFailed"));
                  return;
                }
                setNotice(undefined);
                setEligibleCheck({ revision: current, reviewNote: reviewNote.trim() || null });
              }}
            >
              <label className="flex flex-col gap-2">
                <span className="font-bold">{t("admin.request.reviewNote")}</span>
                <textarea
                  className="rounded-control border border-default px-3 py-2"
                  onChange={(event) => setReviewNote(event.target.value)}
                  rows={2}
                  value={reviewNote}
                />
              </label>
              <div>
                <button
                  className="rounded-control bg-accent px-6 py-3 font-bold text-inverse disabled:opacity-60"
                  disabled={busy}
                  type="submit"
                >
                  {busy ? t("admin.request.working") : t("admin.request.markEligible")}
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {/*
          The owner's summary-first rule for money commands (2026-12-12). Who is paid, to which
          Sheba and how much, from the revision this decision approves, with the sentence that
          this is not the manager's approval said again where the button is pressed.
        */}
        <ConfirmDialog
          busy={busy}
          confirmLabel={t("admin.request.markEligible")}
          description={t("admin.request.notManagerApproval")}
          onCancel={() => setEligibleCheck(null)}
          onConfirm={() => {
            if (eligibleCheck !== null) void decide("eligible", eligibleCheck);
          }}
          open={eligibleCheck !== null}
          testId="eligible-confirm"
          title={t("admin.request.markEligible")}
        >
          {eligibleCheck === null ? null : (
            <>
              <SummaryRow label={t("adminUi.requestNumber")}>
                <BidiText>{request.request_number}</BidiText>
              </SummaryRow>
              <SummaryRow label={t("trader.request.revision")}>
                {toPersianDigits(eligibleCheck.revision.revision_number)}
              </SummaryRow>
              <SummaryRow label={t("adminUi.beneficiary")}>
                {eligibleCheck.revision.beneficiary_name_snapshot}
              </SummaryRow>
              <SummaryRow label={t("adminUi.iban")} wide>
                <IbanText value={eligibleCheck.revision.beneficiary_iban_snapshot} />
              </SummaryRow>
              <SummaryRow emphasis label={t("adminUi.amount")}>
                <Amount unit="IRR" value={eligibleCheck.revision.amount_irr} />
              </SummaryRow>
              <SummaryRow label={t("adminUi.reviewNote")} wide>
                <span className="whitespace-pre-line font-normal">
                  {eligibleCheck.reviewNote ?? t("adminUi.notGiven")}
                </span>
              </SummaryRow>
            </>
          )}
        </ConfirmDialog>
      </section>
    </AdminShell>
  );
}
