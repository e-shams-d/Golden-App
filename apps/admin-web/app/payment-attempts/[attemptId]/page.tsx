"use client";

import { t, tehranWallClockToInstant, toPersianDigits } from "@gold/localization";
import { BidiText, Instant, StateView } from "@gold/ui";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { AdminShell } from "../../../components/admin-shell";
import { ConfirmDialog, SummaryRow } from "../../../components/ui/admin-dialog";
import { PageHeader } from "../../../components/ui/page-header";
import { PageSkeleton } from "../../../components/ui/table-skeleton";
import { CopyButton } from "../../../components/ui/copy-button";
import {
  confirmEvidenceLink,
  confirmFailed,
  confirmPaid,
  createRetry,
  listEvidenceLinks,
  markRetryRequired,
  readAttempt,
  replaceEvidenceLink,
  voidEvidenceLink,
  type ConfirmFailedInput,
  type ConfirmPaidInput,
  type CreateRetryInput,
  type EvidenceLink,
  type PaymentAttempt,
} from "../../../src/payment-results";
import { Amount, typedRials } from "../../../components/ui/amount";

/**
 * What the bank did with one attempt, and the four things the centre may record about it.
 * §16.4 (`15_Agent_Implementation_Plan.md:1859`), §16.5 (`:1870`), §16.6 (`:1880`).
 *
 * M11 Screens, slice 4. Every command here has existed since M9 and none has ever been issued from
 * a screen: results were confirmed by integration tests and by nothing else.
 *
 * **Reached from the queue, which is where this work actually arrives.** §19.2 gives the accountant
 * `sent-attempts-awaiting-result` and `failed-partial-retry-payments`, and slice 4 gave both a
 * `detail_path` so their rows link here. The destination is the *server's* answer — a mapping from
 * sixteen queue names to sixteen screens in the frontend would drift, and its failure mode is the
 * wrong screen for the right row.
 *
 * **`If-Match` is the ETag this page rendered, echoed.** `GET /payment-attempts/{id}` was added by
 * this slice precisely because nothing returned an attempt's version: all four commands require
 * the precondition and a screen could only have guessed one. A guessed precondition is present,
 * well-formed and meaningless.
 *
 * **After every command the page re-reads**, which is also how the next command gets a fresh
 * precondition. The optimistic alternative is shorter and wrong under failure: if the command is
 * refused, the screen has already reported that money was confirmed.
 *
 * **412 says what happened.** On this screen a stale precondition means another accountant
 * confirmed the same attempt while this one was reading — the exact event the header exists for —
 * and that is worth its own sentence rather than a generic refusal.
 */

type Phase =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly attempt: PaymentAttempt;
      readonly ifMatch: string;
      /** M0 slice C. Read with the attempt, because the confirmation form's shape depends on it. */
      readonly links: readonly EvidenceLink[];
    }
  | { readonly kind: "failed" };

/** Which form is open. Only one at a time: these are four different claims about one attempt. */
type Form = "none" | "paid" | "failed" | "retry-required" | "retry";

/**
 * A claim a person has filled in and not yet confirmed: exactly what will be sent.
 *
 * Built when the form is submitted and sent unchanged from the confirmation, so the summary that is
 * checked and the request the server receives are one value. Enter in a field submits its form, and
 * that now opens this summary rather than recording a bank result (doc 21 §5.1).
 */
type Pending =
  | Readonly<{ kind: "paid"; input: ConfirmPaidInput; citedSegmentId: string | null }>
  | Readonly<{ kind: "failed"; input: ConfirmFailedInput }>
  | Readonly<{ kind: "retry-required"; reason: string }>
  | Readonly<{ kind: "retry"; input: CreateRetryInput }>;

/** Each claim's name, which is also what its confirmation button says. */
const PENDING_TITLE = {
  paid: "attempt.confirmPaid",
  failed: "attempt.confirmFailed",
  "retry-required": "attempt.markRetryRequired",
  retry: "attempt.createRetry",
} as const;

export default function AdminAttemptPage() {
  const parameters = useParams<{ attemptId: string }>();
  const attemptId = typeof parameters.attemptId === "string" ? parameters.attemptId : "";

  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form>("none");
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Paid.
  const [tracking, setTracking] = useState("");
  const [resultAt, setResultAt] = useState("");
  const [unavailableReason, setUnavailableReason] = useState("");
  // Failed.
  const [failureCode, setFailureCode] = useState("");
  const [failureReason, setFailureReason] = useState("");
  // Retry, either kind.
  const [reason, setReason] = useState("");
  const [revisionId, setRevisionId] = useState("");
  const [amount, setAmount] = useState("");

  // M0 slice C. What could prove this attempt.
  const [segmentId, setSegmentId] = useState("");

  const load = useCallback(
    async (signal?: AbortSignal): Promise<Phase> => {
      const { attempt, ifMatch } = await readAttempt(attemptId, signal);
      // Read with the attempt and carried on the same state, rather than set separately inside the
      // effect. The confirmation form below offers a link *or* a reason and its shape depends on
      // whether one exists, so the two must arrive together — and a second `setState` in the
      // effect is what `react-hooks/set-state-in-effect` refuses, for the cascading render it
      // causes.
      const links = await listEvidenceLinks(attemptId, signal);
      return { kind: "ready", attempt, ifMatch, links };
    },
    [attemptId],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((next) => setPhase(next))
      .catch(() => {
        if (!controller.signal.aborted) setPhase({ kind: "failed" });
      });
    return () => controller.abort();
  }, [load]);

  // Derived from the phase rather than held separately, so there is one source for "what proves
  // this attempt" and no second state to fall out of step with the attempt it describes.
  const links = phase.kind === "ready" ? phase.links : [];
  /** The link a confirmation would cite. One active primary link per attempt is a database rule. */
  const activeLink = links.find((link) => link.status === "active") ?? null;

  const act = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setNotice(null);
    try {
      await run();
      setForm("none");
      setPhase(await load());
    } catch (error) {
      const status = (error as { status?: number }).status;
      setNotice(
        status === 412
          ? t("attempt.stale")
          : status === 403
            ? t("common.forbiddenAction")
            : t("attempt.refused"),
      );
      try {
        setPhase(await load());
      } catch {
        setPhase({ kind: "failed" });
      }
    } finally {
      setBusy(false);
      // The summary closes only now, after the server has answered and the page has re-read the
      // attempt: either way, what it described is no longer what the page shows.
      setPending(null);
    }
  };

  /** Send the confirmed claim, unchanged, against the version this page rendered. */
  const confirmPending = () => {
    if (pending === null || phase.kind !== "ready") return;
    const { ifMatch } = phase;
    const claim = pending;
    void act(() => {
      switch (claim.kind) {
        case "paid":
          return confirmPaid(attemptId, ifMatch, claim.input);
        case "failed":
          return confirmFailed(attemptId, ifMatch, claim.input);
        case "retry-required":
          return markRetryRequired(attemptId, ifMatch, claim.reason);
        case "retry":
          return createRetry(attemptId, ifMatch, claim.input);
      }
    });
  };

  return (
    <AdminShell>
      <section aria-labelledby="attempt-heading" className="space-y-4">
        {/* An attempt belongs to one payment request; once it has been read the trail leads back
            to that request, which is where an accountant came from. */}
        <PageHeader
          crumbs={[
            { href: "/requests", label: t("admin.nav.requests") },
            ...(phase.kind === "ready"
              ? [
                  {
                    href: `/requests/${phase.attempt.payment_request_id}`,
                    label: t("admin.request.title"),
                  },
                ]
              : []),
          ]}
          title={t("attempt.title")}
          titleId="attempt-heading"
        />

        {phase.kind === "loading" ? <PageSkeleton label={t("state.loading.title")} /> : null}

        {phase.kind === "failed" ? (
          <StateView
            description={t("attempt.failed")}
            headingLevel={2}
            kind="error"
            title={t("attempt.failedTitle")}
          />
        ) : null}

        {phase.kind === "ready" ? (
          <>
            <dl className="admin-surface grid gap-4 p-5 sm:grid-cols-2">
              <div>
                <dt className="text-sm font-medium">{t("attempt.number")}</dt>
                <dd>{toPersianDigits(String(phase.attempt.attempt_number))}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium">{t("attempt.status")}</dt>
                <dd>
                  <BidiText>{phase.attempt.status}</BidiText>
                </dd>
              </div>
              <div>
                {/* The amount the attempt already carries, shown and never sent back. §17
                    `:1131`'s "amount is exact" is honoured by the request bodies having no
                    amount field at all — a client figure could disagree with the row. */}
                <dt className="text-sm font-medium">{t("attempt.amount")}</dt>
                <dd>
                  <Amount className="font-bold" unit="IRR" value={phase.attempt.amount_irr} />
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium">{t("attempt.requestStatus")}</dt>
                <dd>
                  <BidiText>{phase.attempt.request_status}</BidiText>
                </dd>
              </div>
              {phase.attempt.bank_tracking_number !== null ? (
                <div>
                  <dt className="text-sm font-medium">{t("attempt.tracking")}</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <BidiText>{phase.attempt.bank_tracking_number}</BidiText>
                    <CopyButton
                      label={t("attempt.tracking")}
                      value={phase.attempt.bank_tracking_number}
                    />
                  </dd>
                </div>
              ) : null}
              {phase.attempt.failure_code !== null ? (
                <div>
                  <dt className="text-sm font-medium">{t("attempt.failureCode")}</dt>
                  <dd>
                    <BidiText>{phase.attempt.failure_code}</BidiText>
                  </dd>
                </div>
              ) : null}
            </dl>

            {notice !== null ? (
              <p aria-live="assertive" className="rounded-card border border-default p-3 text-sm" role="alert">
                {notice}
              </p>
            ) : null}

            {/*
              **The controls are offered on the attempt's own status, and that is a deliberate
              exception to this application's usual rule.** Every other screen here reads
              `allowed_actions`; there is no such projection for attempts, and adding one would
              mean a second list beside four commands' guards for a surface with one caller.

              What makes it acceptable is that the server refuses regardless — §20.1, the frontend
              is not the control — and that the states are the commands' own:
              `06_Workflows_and_State_Machines.md:682-683` draws the arrows, and `sent` is the only
              status from which a result may be recorded. Recorded here rather than left as a
              difference somebody has to notice.
            */}
            {phase.attempt.confirmed_at === null ? (
              <div className="flex flex-wrap gap-2">
                <button
                  className="rounded-control border border-default px-3 py-1"
                  disabled={busy}
                  onClick={() => setForm(form === "paid" ? "none" : "paid")}
                  type="button"
                >
                  {t("attempt.confirmPaid")}
                </button>
                <button
                  className="rounded-control border border-default px-3 py-1"
                  disabled={busy}
                  onClick={() => setForm(form === "failed" ? "none" : "failed")}
                  type="button"
                >
                  {t("attempt.confirmFailed")}
                </button>
                <button
                  className="rounded-control border border-default px-3 py-1"
                  disabled={busy}
                  onClick={() => setForm(form === "retry-required" ? "none" : "retry-required")}
                  type="button"
                >
                  {t("attempt.markRetryRequired")}
                </button>
              </div>
            ) : null}

            {phase.attempt.status === "retry_required" ? (
              <div>
                <button
                  className="rounded-control border border-default px-3 py-1"
                  disabled={busy}
                  onClick={() => setForm(form === "retry" ? "none" : "retry")}
                  type="button"
                >
                  {t("attempt.createRetry")}
                </button>
              </div>
            ) : null}

            {form === "paid" ? (
              <form
                className="space-y-3 rounded-card border border-default p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  // The bank's clock is Tehran's, whatever zone this browser is in. Sent as
                  // typed, the bank's 10:30 was stored as 14:00 — F-39.
                  const bankResultAt = tehranWallClockToInstant(resultAt);
                  if (bankResultAt === null) {
                    setNotice(t("attempt.resultAtNotAnInstant"));
                    return;
                  }
                  setNotice(null);
                  setPending({
                    kind: "paid",
                    citedSegmentId: activeLink?.receipt_segment_id ?? null,
                    input: {
                      bankTrackingNumber: tracking,
                      bankResultAt,
                      // **One or the other, never neither**, which is what `evidence_policy_
                      // satisfied` means. Until M0 slice C this screen could only ever send the
                      // explanation — not by choice, but because nothing listed an attempt's
                      // evidence links and the form had nothing to cite. Every payment confirmed
                      // through this screen therefore recorded an excuse.
                      //
                      // Now it cites the link when one exists and asks for the reason only when
                      // none does. The two are exclusive here rather than merely optional: sending
                      // both would record a document *and* an apology for its absence.
                      primaryEvidenceLinkId: activeLink?.id ?? null,
                      evidenceUnavailableReason:
                        activeLink === null ? unavailableReason : null,
                    },
                  });
                }}
              >
                <p className="text-sm">{t("attempt.paidNeedsBankFacts")}</p>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("attempt.tracking")}</span>
                  <input
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    onChange={(event) => setTracking(event.target.value)}
                    required
                    value={tracking}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("attempt.resultAt")}</span>
                  <input
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    onChange={(event) => setResultAt(event.target.value)}
                    required
                    type="datetime-local"
                    value={resultAt}
                  />
                </label>
                {activeLink === null ? (
                  <label className="flex flex-col gap-1 text-sm">
                    <span className="font-medium">{t("attempt.evidenceUnavailable")}</span>
                    <input
                      className="rounded-control border border-default px-2 py-1"
                      data-testid="attempt-evidence-unavailable"
                      disabled={busy}
                      onChange={(event) => setUnavailableReason(event.target.value)}
                      required
                      value={unavailableReason}
                    />
                    <span className="text-muted">
                      {t("attempt.evidenceUnavailableHint")}
                    </span>
                  </label>
                ) : (
                  <p className="text-sm" data-testid="attempt-evidence-cited">
                    {t("attempt.evidenceWillBeCited")}{" "}
                    <BidiText>
                      <span className="break-all font-mono text-xs">
                        {activeLink.receipt_segment_id}
                      </span>
                    </BidiText>
                  </p>
                )}
                <button className="rounded-control border border-default px-3 py-1" disabled={busy} type="submit">
                  {t("attempt.submit")}
                </button>
              </form>
            ) : null}

            {form === "failed" ? (
              <form
                className="space-y-3 rounded-card border border-default p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  setNotice(null);
                  setPending({ kind: "failed", input: { failureCode, failureReason } });
                }}
              >
                {/* `failure_code` is a free field, not a dropdown. The contract types it as a
                    plain string and no catalogue names a set — the same reason
                    `app/commands/trader_result.py` refused to enumerate a dispute reason. A list
                    invented on this screen becomes the closed list nobody approved. */}
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("attempt.failureCode")}</span>
                  <input
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    onChange={(event) => setFailureCode(event.target.value)}
                    required
                    value={failureCode}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("attempt.failureReason")}</span>
                  <textarea
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    onChange={(event) => setFailureReason(event.target.value)}
                    required
                    rows={3}
                    value={failureReason}
                  />
                </label>
                <button className="rounded-control border border-default px-3 py-1" disabled={busy} type="submit">
                  {t("attempt.submit")}
                </button>
              </form>
            ) : null}

            {form === "retry-required" ? (
              <form
                className="space-y-3 rounded-card border border-default p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  setNotice(null);
                  setPending({ kind: "retry-required", reason });
                }}
              >
                <p className="text-sm">{t("attempt.retryRequiredCreatesNothing")}</p>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("attempt.reason")}</span>
                  <textarea
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    onChange={(event) => setReason(event.target.value)}
                    required
                    rows={3}
                    value={reason}
                  />
                </label>
                <button className="rounded-control border border-default px-3 py-1" disabled={busy} type="submit">
                  {t("attempt.submit")}
                </button>
              </form>
            ) : null}

            {form === "retry" ? (
              <form
                className="space-y-3 rounded-card border border-default p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  // Folded and held to whole digits by `typedRials`: a Persian keyboard is
                  // ordinary here, and `Number` on Persian digits is `NaN`, which
                  // `JSON.stringify` writes as `null`. The wire form is ASCII by decision —
                  // see `test_payment_amount_wire.py` — so folding belongs on this side.
                  const amountIrr = typedRials(amount);
                  if (amountIrr === null) {
                    setNotice(t("adminUi.amountDigitsOnly"));
                    return;
                  }
                  setNotice(null);
                  setPending({
                    kind: "retry",
                    input: { paymentRequestRevisionId: revisionId, amountIrr, reason },
                  });
                }}
              >
                {/* The one command here that takes an amount, and it is not a contradiction: a
                    retry is a *new* attempt whose amount is a decision — the unresolved
                    remainder — rather than a restatement of what the bank already holds. */}
                <p className="text-sm">{t("attempt.retryAmountIsADecision")}</p>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("attempt.revisionId")}</span>
                  <input
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    onChange={(event) => setRevisionId(event.target.value)}
                    required
                    value={revisionId}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("attempt.retryAmount")}</span>
                  <input
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    inputMode="numeric"
                    onChange={(event) => setAmount(event.target.value)}
                    required
                    value={amount}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("attempt.reason")}</span>
                  <textarea
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    onChange={(event) => setReason(event.target.value)}
                    required
                    rows={3}
                    value={reason}
                  />
                </label>
                <button className="rounded-control border border-default px-3 py-1" disabled={busy} type="submit">
                  {t("attempt.submit")}
                </button>
              </form>
            ) : null}

            {/*
              The owner's summary-first rule for money commands (2026-12-12). Every claim on this
              page states what the bank did, and the bank's own record is what the accountant
              checks it against, so the summary leads with the attempt the server holds and then
              shows the claim as it will be sent: the tracking number to compare digit by digit,
              and the bank's time read back as a Jalali date in Tehran, which a Gregorian
              date-time field makes easy to get wrong.
            */}
            <ConfirmDialog
              busy={busy}
              confirmLabel={pending === null ? "" : t(PENDING_TITLE[pending.kind])}
              description={
                pending === null
                  ? null
                  : pending.kind === "retry-required"
                    ? t("attempt.retryRequiredCreatesNothing")
                    : pending.kind === "retry"
                      ? t("attempt.retryAmountIsADecision")
                      : t("adminUi.compareWithBank")
              }
              onCancel={() => setPending(null)}
              onConfirm={confirmPending}
              open={pending !== null}
              testId="attempt-confirm"
              title={pending === null ? "" : t(PENDING_TITLE[pending.kind])}
            >
              {pending === null ? null : (
                <>
                  <SummaryRow label={t("attempt.number")}>
                    {toPersianDigits(String(phase.attempt.attempt_number))}
                  </SummaryRow>
                  <SummaryRow label={t("attempt.amount")}>
                    <Amount unit="IRR" value={phase.attempt.amount_irr} />
                  </SummaryRow>
                  {pending.kind === "paid" ? (
                    <>
                      <SummaryRow emphasis label={t("attempt.tracking")}>
                        <BidiText>{pending.input.bankTrackingNumber}</BidiText>
                      </SummaryRow>
                      <SummaryRow label={t("attempt.resultAt")}>
                        <Instant value={pending.input.bankResultAt} />
                      </SummaryRow>
                      {pending.citedSegmentId === null ? (
                        <SummaryRow label={t("attempt.evidenceUnavailable")} wide>
                          <span className="whitespace-pre-line font-normal">
                            {pending.input.evidenceUnavailableReason}
                          </span>
                        </SummaryRow>
                      ) : (
                        <SummaryRow label={t("attempt.evidenceHeading")} wide>
                          <BidiText className="break-all text-xs">
                            {pending.citedSegmentId}
                          </BidiText>
                        </SummaryRow>
                      )}
                    </>
                  ) : null}
                  {pending.kind === "failed" ? (
                    <>
                      <SummaryRow emphasis label={t("attempt.failureCode")}>
                        <BidiText>{pending.input.failureCode}</BidiText>
                      </SummaryRow>
                      <SummaryRow label={t("attempt.failureReason")} wide>
                        <span className="whitespace-pre-line font-normal">
                          {pending.input.failureReason}
                        </span>
                      </SummaryRow>
                    </>
                  ) : null}
                  {pending.kind === "retry-required" ? (
                    <>
                      <SummaryRow label={t("attempt.status")}>
                        <BidiText>{phase.attempt.status}</BidiText>
                      </SummaryRow>
                      <SummaryRow label={t("attempt.reason")} wide>
                        <span className="whitespace-pre-line font-normal">{pending.reason}</span>
                      </SummaryRow>
                    </>
                  ) : null}
                  {pending.kind === "retry" ? (
                    <>
                      <SummaryRow emphasis label={t("attempt.retryAmount")}>
                        <Amount unit="IRR" value={pending.input.amountIrr} />
                      </SummaryRow>
                      <SummaryRow label={t("attempt.revisionId")} wide>
                        <BidiText className="break-all text-xs">
                          {pending.input.paymentRequestRevisionId}
                        </BidiText>
                      </SummaryRow>
                      <SummaryRow label={t("attempt.reason")} wide>
                        <span className="whitespace-pre-line font-normal">
                          {pending.input.reason}
                        </span>
                      </SummaryRow>
                    </>
                  ) : null}
                </>
              )}
            </ConfirmDialog>

            {/*
              M0 slice C. The evidence panel, and the reason the confirmation form above changed
              shape. Before it, `POST /evidence-links` had existed since M9 with no caller and no
              read to feed it, so a confirmation could only ever record why evidence was
              unavailable.

              **Replaced and revoked links stay listed.** §12.6 `:1306` — a replacement never
              deletes the old relationship — and somebody looking at an attempt whose evidence was
              corrected needs to see that it was, not one row that quietly changed.
            */}
            <section aria-labelledby="attempt-evidence-heading" className="space-y-3">
              <h2 className="text-lg font-semibold" id="attempt-evidence-heading">
                {t("attempt.evidenceHeading")}
              </h2>

              {links.length === 0 ? (
                <StateView
                  description={t("attempt.noEvidence")}
                  headingLevel={3}
                  kind="empty"
                  title={t("attempt.noEvidenceTitle")}
                />
              ) : (
                <ul className="space-y-2" data-testid="attempt-evidence-list">
                  {links.map((link) => (
                    <li className="rounded-card border border-default p-3 text-sm" data-status={link.status} key={link.id}>
                      <BidiText>
                        <span className="break-all font-mono text-xs">
                          {link.receipt_segment_id}
                        </span>
                      </BidiText>
                      <span className="ms-3">
                        <BidiText>{link.status}</BidiText>
                      </span>
                      {link.replacement_reason === null ? null : (
                        // A sentence somebody wrote, so plain text: in `BidiText`'s monospace
                        // left-to-right box a Persian reason came apart and read backwards.
                        <span className="ms-3 text-muted">{link.replacement_reason}</span>
                      )}
                      {link.status === "active" ? (
                        <span className="ms-3 flex flex-wrap gap-2 pt-2">
                          <button
                            className="rounded-control border border-default px-2 py-1 disabled:opacity-50"
                            data-testid="attempt-evidence-replace"
                            disabled={busy || segmentId.trim() === "" || reason.trim() === ""}
                            onClick={() =>
                              void act(() =>
                                replaceEvidenceLink(link.id, {
                                  newReceiptSegmentId: segmentId.trim(),
                                  replacementReason: reason,
                                }),
                              )
                            }
                            type="button"
                          >
                            {t("attempt.evidenceReplace")}
                          </button>
                          <button
                            className="rounded-control border border-default px-2 py-1 disabled:opacity-50"
                            data-testid="attempt-evidence-void"
                            disabled={busy || reason.trim() === ""}
                            onClick={() => void act(() => voidEvidenceLink(link.id, reason))}
                            type="button"
                          >
                            {t("attempt.evidenceVoid")}
                          </button>
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}

              <div className="space-y-3 rounded-card border border-default p-4">
                <p className="text-sm text-muted">{t("attempt.evidenceHint")}</p>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("attempt.evidenceSegment")}</span>
                  {/* An id typed or pasted, and that is the honest shape today. Choosing a crop
                      visually needs the segment browser the frontend plan gives slice E: the
                      bundle's segment list exists (M0 slice A2 added it) and the screen that
                      renders crops for selection does not. A picker built over a list the person
                      cannot see would be worse than a field they can paste into from the bundle
                      workspace, which is where segment ids are visible today. */}
                  <input
                    className="rounded-control border border-default px-2 py-1 font-mono"
                    data-testid="attempt-evidence-segment"
                    disabled={busy}
                    onChange={(event) => setSegmentId(event.target.value)}
                    value={segmentId}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("attempt.reason")}</span>
                  <input
                    className="rounded-control border border-default px-2 py-1"
                    data-testid="attempt-evidence-reason"
                    disabled={busy}
                    onChange={(event) => setReason(event.target.value)}
                    value={reason}
                  />
                </label>
                <button
                  className="rounded-control border border-default px-3 py-1 disabled:opacity-50"
                  data-testid="attempt-evidence-confirm"
                  disabled={busy || segmentId.trim() === "" || activeLink !== null}
                  onClick={() =>
                    void act(() =>
                      confirmEvidenceLink({
                        paymentAttemptId: attemptId,
                        receiptSegmentId: segmentId.trim(),
                      }),
                    )
                  }
                  type="button"
                >
                  {t("attempt.evidenceConfirm")}
                </button>
                {activeLink === null ? null : (
                  <p className="text-sm text-muted">
                    {t("attempt.evidenceAlreadyLinked")}
                  </p>
                )}
              </div>
            </section>
          </>
        ) : null}
      </section>
    </AdminShell>
  );
}
