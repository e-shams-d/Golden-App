"use client";

import { paymentRequestStatusLabel, t, toGroupedPersianDigits, toPersianDigits } from "@gold/localization";
import { BidiText, Instant, StateView } from "@gold/ui";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { BackLink } from "../../../../components/back-link";
import { CopyButton } from "../../../../components/copy-button";
import { ConfirmSheet } from "../../../../components/review-sheet";
import { ShareCardButton } from "../../../../components/share-card-button";
import { TraderShell } from "../../../../components/trader-shell";
import { readRequest, type RequestDetail } from "../../../../src/payment-requests";
import {
  acknowledgeResult,
  disputeResult,
  readPublication,
  shareFilePath,
  type TraderPublication,
} from "../../../../src/publications";

/**
 * What happened to a payment, and the two things its trader may say about it.
 * §9.9, §9.10 (`15_Agent_Implementation_Plan.md:1273`), §9.11 (`:1277`).
 *
 * M11 Screens, slice 3. M9 published results and built the share file; no trader has seen any of
 * it. A **failed** payment does not arrive here at all — M9 decided it reaches its trader as a
 * notification, which is why slice 1 built that screen first.
 *
 * **The buttons come from `allowed_actions`, and until this slice there were none to come.**
 * `allowed_actions` projects the commands' own guards so a screen shows what the server said
 * rather than guessing; it did not project acknowledge or dispute, so this screen would have had
 * to derive them from `status`, `acknowledged_at` and `disputed_at`. That is the second list
 * beside the guards the projection exists to prevent, and it fails in the direction that matters:
 * offering a button the server refuses. Slice 3 added the projection rather than the derivation.
 *
 * **`If-Match` is the request's `ETag`, echoed.** Not the publication's, and not computed from
 * `record_version`: the version that can go stale is the request row a correction touches, so the
 * precondition is whatever the request read returned.
 *
 * **A dispute reverses nothing**, and the screen says so before the button rather than after. Doc
 * 05: "A dispute creates a visible manual review task and does not automatically reverse bank
 * facts." A control that reads like an undo is worse than no control.
 *
 * **No version history, because the trader has no route to one.** §20.3 gives the trader their
 * active publication only. `publication_version` above 1 is what tells them a correction happened,
 * and that is stated plainly instead of a list this app cannot fetch.
 */

const ACKNOWLEDGE = "payment_publication.acknowledge_own";
const DISPUTE = "payment_publication.dispute_own";

/**
 * The reason codes this screen offers, and **deliberately only two.**
 *
 * The first draft of this list had four invented codes — `amount_mismatch`, `not_received`,
 * `wrong_beneficiary`, `other` — and it contradicted a decision the backend had already made and
 * written down. `app/commands/trader_result.py`: *"`reason_code` is required and not enumerated.
 * Doc 05 shows one value, `beneficiary_did_not_receive`, and no catalogue names a set. A closed
 * list invented here would refuse a trader whose complaint does not fit one of the options
 * somebody guessed — and this is the only surface in the system whose user is a customer rather
 * than staff, so the cost of that is a phone call instead of a record."*
 *
 * A dropdown is exactly how that harm arrives: the server accepts anything, and the screen becomes
 * the closed list M9 refused to write. So the options are the one value doc 05 documents and a
 * general one, the general one is the default, and **the description is where the complaint
 * actually lives** — required, free text, in the person's own words.
 *
 * The list M0 owes is already recorded against M9. When it exists this becomes it.
 */
const REASONS = [
  { code: "other", label: "other" },
  { code: "beneficiary_did_not_receive", label: "notReceived" },
] as const;

type Phase =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly publication: TraderPublication;
      readonly detail: RequestDetail;
      readonly ifMatch: string;
    }
  | { readonly kind: "absent" }
  | { readonly kind: "failed" };

type PublishedAttempt = Readonly<{
  attemptNumber: string;
  status: string;
  amountIrr: string;
  bankName: string | null;
  trackingNumber: string | null;
}>;

function payloadString(payload: Readonly<Record<string, unknown>>, key: string): string | null {
  const value = payload[key];
  return typeof value === "string" ? value : null;
}

function publishedAttempts(payload: Readonly<Record<string, unknown>>): readonly PublishedAttempt[] {
  const value = payload.attempts;
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate) => {
    if (candidate === null || typeof candidate !== "object") return [];
    const row = candidate as Readonly<Record<string, unknown>>;
    const status = typeof row.status === "string" ? row.status : null;
    const amountIrr = typeof row.amount_irr === "string" ? row.amount_irr : null;
    const attemptNumber =
      typeof row.attempt_number === "string" || typeof row.attempt_number === "number"
        ? String(row.attempt_number)
        : null;
    if (status === null || amountIrr === null || attemptNumber === null) return [];
    return [
      {
        attemptNumber,
        status,
        amountIrr,
        bankName: typeof row.bank_name === "string" ? row.bank_name : null,
        trackingNumber:
          typeof row.bank_tracking_number === "string" ? row.bank_tracking_number : null,
      },
    ];
  });
}

function ResultSummary({ payload }: Readonly<{ payload: Readonly<Record<string, unknown>> }>) {
  const requestNumber = payloadString(payload, "request_number");
  const beneficiaryName = payloadString(payload, "beneficiary_name");
  const beneficiaryIban = payloadString(payload, "beneficiary_iban_masked");
  const amountIrr = payloadString(payload, "amount_irr");
  const paidTotalIrr = payloadString(payload, "paid_total_irr");
  const attempts = publishedAttempts(payload);

  return (
    <section aria-labelledby="payment-summary-heading" className="mt-6">
      <h2 className="text-xl font-black" id="payment-summary-heading">
        {t("result.paymentSummary")}
      </h2>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {requestNumber !== null ? (
          <div className="rounded-card bg-raised p-4">
            <dt className="text-sm text-muted">{t("result.requestNumber")}</dt>
            <dd className="mt-1 flex items-center gap-1 font-black">
              <BidiText>{requestNumber}</BidiText>
              <CopyButton label={t("result.requestNumber")} value={requestNumber} />
            </dd>
          </div>
        ) : null}
        {beneficiaryName !== null ? (
          <div className="rounded-card bg-raised p-4">
            <dt className="text-sm text-muted">{t("result.beneficiary")}</dt>
            <dd className="mt-1 break-words font-black">{beneficiaryName}</dd>
          </div>
        ) : null}
        {beneficiaryIban !== null ? (
          <div className="rounded-card bg-raised p-4">
            <dt className="text-sm text-muted">{t("result.destinationIban")}</dt>
            <dd className="mt-1 break-all font-mono font-bold" dir="ltr">{beneficiaryIban}</dd>
          </div>
        ) : null}
        {amountIrr !== null ? (
          <div className="rounded-card bg-raised p-4">
            <dt className="text-sm text-muted">{t("result.requestedAmount")}</dt>
            <dd className="mt-1 font-black" dir="ltr">{toGroupedPersianDigits(amountIrr)}</dd>
          </div>
        ) : null}
        {paidTotalIrr !== null ? (
          <div className="rounded-card border border-success bg-raised p-4 sm:col-span-2">
            <dt className="text-sm text-muted">{t("result.paidAmount")}</dt>
            <dd className="mt-1 text-xl font-black text-success" dir="ltr">
              {toGroupedPersianDigits(paidTotalIrr)}
            </dd>
          </div>
        ) : null}
      </dl>

      {attempts.length > 0 ? (
        <div className="mt-6">
          <h3 className="font-black">{t("result.transferAttempts")}</h3>
          <ul className="mt-3 space-y-3">
            {attempts.map((attempt) => (
              <li
                className="rounded-card border border-default bg-raised p-4"
                key={`${attempt.attemptNumber}-${attempt.status}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black">
                    {t("attempt.number")} {toPersianDigits(attempt.attemptNumber)}
                  </span>
                  <span className="rounded-full bg-accent-subtle px-3 py-1 text-xs font-bold">
                    {attempt.status === "paid" ? t("result.attemptPaid") : t("result.attemptFailed")}
                  </span>
                </div>
                {/* Right-to-left, like the sentence it is: inside `dir="ltr"` the unit lands on
                    the number's right and the amount reads "ریال ۱۲۰". The published attempts are
                    only ever `paid` or `failed` (`REPORTABLE_ATTEMPT_STATUSES`), which is why the
                    badge above has two words and no third. */}
                <p className="mt-3 font-bold">
                  {toGroupedPersianDigits(attempt.amountIrr)} {t("money.unit.IRR")}
                </p>
                {attempt.bankName !== null ? (
                  <p className="mt-2 text-sm text-muted">
                    {t("result.bank")}: {attempt.bankName}
                  </p>
                ) : null}
                {attempt.trackingNumber !== null ? (
                  <p className="mt-1 flex flex-wrap items-center gap-x-1 break-all text-sm text-muted">
                    {t("result.trackingNumber")}: <BidiText>{attempt.trackingNumber}</BidiText>
                    <CopyButton label={t("result.trackingNumber")} value={attempt.trackingNumber} />
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** What the trader is agreeing to, read from the publication itself: which request, and
 * what the centre says was paid. */
function AcknowledgeSummary({ payload }: Readonly<{ payload: Readonly<Record<string, unknown>> }>) {
  const requestNumber = payloadString(payload, "request_number");
  const paidTotalIrr = payloadString(payload, "paid_total_irr");
  if (requestNumber === null && paidTotalIrr === null) return null;
  return (
    <dl className="mt-4 flex flex-col gap-3 rounded-card border border-default bg-subtle p-4">
      {requestNumber !== null ? (
        <div>
          <dt className="text-sm text-muted">{t("result.requestNumber")}</dt>
          <dd className="mt-1 font-black">
            <BidiText>{requestNumber}</BidiText>
          </dd>
        </div>
      ) : null}
      {paidTotalIrr !== null ? (
        <div>
          <dt className="text-sm text-muted">{t("result.paidAmount")}</dt>
          <dd className="mt-1 text-xl font-black">{toGroupedPersianDigits(paidTotalIrr)}</dd>
        </div>
      ) : null}
    </dl>
  );
}

export default function TraderResultPage() {
  const parameters = useParams<{ requestId: string }>();
  const requestId = typeof parameters.requestId === "string" ? parameters.requestId : "";

  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [showDispute, setShowDispute] = useState(false);
  const [reasonCode, setReasonCode] = useState<string>(REASONS[0].code);
  const [description, setDescription] = useState("");
  const [refused, setRefused] = useState<string | null>(null);
  // Agreeing with a result is final: the request leaves `result_published` and a dispute is no
  // longer accepted (`trader_result.RESPONDABLE_FROM`). So it gets the same last look as the
  // other commands the owner put behind a sheet on 2026-12-12, instead of one tap.
  const [confirmingAcknowledge, setConfirmingAcknowledge] = useState(false);
  // Opened below the buttons, often under the fold on a phone: the first field is focused so
  // the form scrolls into view and a screen reader lands in it.
  const disputeReason = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (showDispute) disputeReason.current?.focus();
  }, [showDispute]);
  // After the server took an answer, the buttons are gone (they come from `allowed_actions`), so
  // focus moves to the line that says what was recorded instead of falling to the top of the
  // page. Once the sheet has closed: until then the page behind it is inert.
  const [answered, setAnswered] = useState(false);
  const outcome = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (answered && !confirmingAcknowledge) outcome.current?.focus();
  }, [answered, confirmingAcknowledge]);

  const load = useCallback(
    async (signal?: AbortSignal): Promise<Phase> => {
      // The request read first, because it carries the `ETag` every command here needs and the
      // `allowed_actions` that decide which buttons exist. Without it a publication could be
      // rendered with no honest way to act on it.
      const { detail, ifMatch } = await readRequest(requestId, signal);
      try {
        const publication = await readPublication(requestId, signal);
        return { kind: "ready", publication, detail, ifMatch };
      } catch (error) {
        // A request with no published result answers 404, and so does another trader's request.
        // Both are "there is nothing here for you", which is the only thing this screen can
        // honestly say — distinguishing them would confirm somebody else's request exists.
        if ((error as { status?: number }).status === 404) return { kind: "absent" };
        // Connectivity, authentication, and server failures are not evidence that no result
        // exists. Let the outer load handler render the truthful retryable error state.
        throw error;
      }
    },
    [requestId],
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

  /**
   * After either command, re-read rather than patching the row in place.
   *
   * The optimistic version is shorter and wrong under failure: if the command is refused the
   * screen has already told the person their dispute was filed. One extra round trip cannot lie —
   * and it is also what brings back a fresh `ETag`, which the next command needs.
   */
  const refresh = async () => {
    try {
      setPhase(await load());
    } catch {
      setPhase({ kind: "failed" });
    }
  };

  const act = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setRefused(null);
    setAnswered(false);
    try {
      await run();
      setShowDispute(false);
      setDescription("");
      await refresh();
      setAnswered(true);
    } catch (error) {
      // **412 gets its own message, because on this screen it means something specific.** A stale
      // precondition here is not "somebody edited a form under you" — it is that the centre
      // corrected the result while this person was reading it, which is the exact event the
      // request's version exists to catch. Telling them "the result changed, here is the new one"
      // is the difference between a refusal they understand and one that looks like a fault.
      const status = (error as { status?: number }).status;
      setRefused(
        status === 412
          ? t("result.stale")
          : status === 403
            ? t("common.forbiddenAction")
            : t("result.refused"),
      );
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const actions = phase.kind === "ready" ? phase.detail.allowed_actions : [];
  const mayAcknowledge = actions.includes(ACKNOWLEDGE);
  const mayDispute = actions.includes(DISPUTE);

  return (
    <TraderShell>
      <section
        aria-labelledby="result-heading"
        className="trader-page"
      >
        <BackLink href={`/requests/${requestId}`} label={t("result.backToRequest")} />
        <h1 className="text-3xl font-black" id="result-heading">
          {t("result.title")}
        </h1>

        {phase.kind === "loading" ? (
          <StateView
            description={t("state.loading.description")}
            headingLevel={2}
            kind="loading"
            title={t("state.loading.title")}
          />
        ) : null}

        {phase.kind === "absent" ? (
          <StateView
            description={t("result.absentDescription")}
            headingLevel={2}
            kind="empty"
            title={t("result.absentTitle")}
          />
        ) : null}

        {phase.kind === "failed" ? (
          <StateView
            description={t("result.failed")}
            headingLevel={2}
            kind="error"
            title={t("result.failedTitle")}
          />
        ) : null}

        {phase.kind === "ready" ? (
          <>
            <ResultSummary payload={phase.publication.summary_payload} />

            <details className="mt-6 rounded-card border border-default bg-raised p-4">
              <summary className="min-h-11 cursor-pointer font-bold">
                {t("result.technicalDetails")}
              </summary>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-sm font-medium">{t("result.publishedAt")}</dt>
                <dd>
                  <Instant value={phase.publication.published_at} />
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium">{t("result.version")}</dt>
                <dd>{phase.publication.publication_version}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium">{t("result.requestStatus")}</dt>
                <dd>{paymentRequestStatusLabel(phase.publication.request_status)}</dd>
              </div>
              <div>
                {/* The content hash, shown rather than hidden. It is what makes a downloaded card
                    checkable against what the platform says it published — the one field on this
                    screen a person can take somewhere else and verify. */}
                <dt className="text-sm font-medium">{t("result.contentHash")}</dt>
                <dd className="break-all text-xs">
                  <BidiText>{phase.publication.content_hash}</BidiText>
                </dd>
              </div>
            </dl>
            </details>

            {/*
              A version above 1 means the centre corrected a result this trader may already have
              seen. Said in words because there is no history route to show instead: §20.3 gives
              the trader their active publication only.
            */}
            {phase.publication.publication_version > 1 ? (
              <p className="mt-4 rounded-card border border-accent bg-accent-subtle p-4 text-sm leading-7">{t("result.corrected")}</p>
            ) : null}

            {phase.publication.acknowledged_at !== null ? (
              <p
                aria-live="polite"
                className="mt-4 rounded-card border border-success p-4 text-sm leading-7"
                ref={outcome}
                tabIndex={-1}
              >
                {t("result.acknowledgedAlready")}{" "}
                <Instant value={phase.publication.acknowledged_at} />
              </p>
            ) : null}
            {phase.publication.disputed_at !== null ? (
              <p
                aria-live="polite"
                className="mt-4 rounded-card border border-warning p-4 text-sm leading-7"
                ref={outcome}
                tabIndex={-1}
              >
                {t("result.disputedAlready")}{" "}
                <Instant value={phase.publication.disputed_at} />
              </p>
            ) : null}

            <p className="mt-5 flex flex-wrap items-center gap-3">
              {/* Share first where the phone can: forwarding the card to a messenger is what a
                  trader does with it, and saving it to find it again in Files is the long way. */}
              <ShareCardButton path={shareFilePath(phase.publication.id)} />
              {/* A link, not a fetch: the file is a stream and the browser saves one better than
                  this screen would. */}
              <a
                className="inline-flex min-h-11 items-center rounded-control border border-accent-strong px-4 py-2 text-sm font-bold text-accent"
                href={shareFilePath(phase.publication.id)}
              >
                {t("result.downloadCard")}
              </a>
            </p>

            {refused !== null ? (
              <p className="mt-4 rounded-card border border-danger bg-danger-subtle p-4 text-sm leading-7 text-danger" role="alert">
                {refused}
              </p>
            ) : null}

            {/*
              Absent, not disabled. A disabled button says "you could do this, but not now", which
              is false: there is nothing a trader can do to make an already-answered result
              answerable again. `UI-PUB-001` asks for exactly this distinction.
            */}
            {mayAcknowledge || mayDispute ? (
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                {mayAcknowledge ? (
                  <button
                    className="inline-flex min-h-12 items-center justify-center rounded-control bg-accent px-5 py-3 font-bold text-inverse disabled:opacity-60"
                    disabled={busy}
                    onClick={() => setConfirmingAcknowledge(true)}
                    type="button"
                  >
                    {t("result.acknowledge")}
                  </button>
                ) : null}
                {mayDispute ? (
                  <button
                    className="inline-flex min-h-12 items-center justify-center rounded-control border border-danger px-5 py-3 font-bold text-danger disabled:opacity-60"
                    disabled={busy}
                    onClick={() => setShowDispute(true)}
                    type="button"
                  >
                    {t("result.dispute")}
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* Rendered whether or not the button is: a successful acknowledge removes the button
                while the sheet is still open, and the sheet then closes through its own effect
                (handing focus back properly) instead of being torn out of the page open. */}
            <ConfirmSheet
              busy={busy}
              busyLabel={t("admin.request.working")}
              confirmLabel={t("result.acknowledge")}
              onCancel={() => setConfirmingAcknowledge(false)}
              onConfirm={() => {
                void act(() => acknowledgeResult(requestId, phase.ifMatch)).finally(() =>
                  setConfirmingAcknowledge(false),
                );
              }}
              open={confirmingAcknowledge}
              title={t("result.acknowledgeConfirmTitle")}
            >
              <p className="text-sm leading-7 text-muted">{t("result.acknowledgeConfirmBody")}</p>
              <AcknowledgeSummary payload={phase.publication.summary_payload} />
            </ConfirmSheet>

            {showDispute ? (
              <form
                className="mt-5 space-y-4 rounded-card border border-danger bg-danger-subtle p-4 sm:p-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  void act(() =>
                    disputeResult(
                      requestId,
                      { reason_code: reasonCode, description },
                      phase.ifMatch,
                    ),
                  );
                }}
              >
                {/* Before the fields, not after the button. What a dispute does — and does not
                    do — is the thing a person needs to know before writing one. */}
                  <p className="text-sm leading-7">{t("result.disputeReversesNothing")}</p>

                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("result.disputeReason")}</span>
                  <select
                    className="w-full rounded-control border border-default bg-panel px-4 py-3 text-base"
                    disabled={busy}
                    ref={disputeReason}
                    onChange={(event) => setReasonCode(event.target.value)}
                    value={reasonCode}
                  >
                    {REASONS.map((reason) => (
                      <option key={reason.code} value={reason.code}>
                        {t(`result.reason.${reason.label}`)}
                      </option>
                    ))}
                  </select>
                </label>

                {/* `htmlFor`, not a wrapping label: wrapped, the hint became part of the
                    field's name and was then read again as its description. */}
                <div className="flex flex-col gap-1 text-sm">
                  <label className="font-medium" htmlFor="dispute-description">
                    {t("result.disputeDescription")}
                  </label>
                  {/* The hint says the list does not bind them, because with only a general
                      option and one specific one a person could reasonably assume it does. */}
                  <span className="text-xs opacity-80" id="dispute-description-hint">
                    {t("result.disputeDescriptionHint")}
                  </span>
                  <textarea
                    aria-describedby="dispute-description-hint"
                    className="w-full rounded-control border border-default bg-panel px-4 py-3 text-base"
                    disabled={busy}
                    id="dispute-description"
                    onChange={(event) => setDescription(event.target.value)}
                    required
                    rows={4}
                    value={description}
                  />
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button className="inline-flex min-h-12 items-center justify-center rounded-control bg-danger px-5 py-3 font-bold text-inverse disabled:opacity-60" disabled={busy} type="submit">
                    {t("result.submitDispute")}
                  </button>
                  <button
                    className="inline-flex min-h-12 items-center justify-center rounded-control border border-default bg-panel px-5 py-3 font-bold disabled:opacity-60"
                    disabled={busy}
                    onClick={() => setShowDispute(false)}
                    type="button"
                  >
                    {t("result.cancelDispute")}
                  </button>
                </div>
              </form>
            ) : null}
          </>
        ) : null}
      </section>
    </TraderShell>
  );
}
