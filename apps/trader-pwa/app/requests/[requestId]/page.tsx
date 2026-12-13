"use client";

import {
  compactIban,
  normalizeDigits,
  paymentRequestStatusLabel,
  t,
  toGroupedPersianDigits,
  toPersianDigits,
} from "@gold/localization";
import { BidiText, StateView } from "@gold/ui";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { IbanText } from "../../../components/iban-text";
import { SegmentedChoice } from "../../../components/segmented-choice";
import { BackLink } from "../../../components/back-link";
import { CopyButton } from "../../../components/copy-button";
import { ConfirmSheet } from "../../../components/review-sheet";
import { TraderShell } from "../../../components/trader-shell";
import {
  createRevision,
  listRevisions,
  readRequest,
  submitRequest,
  type AmountUnit,
  type DetailWithPrecondition,
  type Revision,
} from "../../../src/payment-requests";
import { amountForDisplay, correctionNotice, markCurrent } from "../../../src/request-view";

/**
 * One request as its owner sees it: what the centre said, what every revision held, and what
 * they may do next.
 *
 * **The reviewer's note is the first thing on the screen when it exists.** `UI-REQ-001` is
 * blunt about why: a request returned without the reason visible is a request the trader
 * resubmits unchanged. The note reaches this screen because slice 8 found it had nowhere to
 * live — `return_for_correction` recorded it in the audit trail only, which no trader reads,
 * so document 04's `review_note` column stayed empty and the correction screen had nothing
 * to show.
 *
 * **The buttons come from `allowed_actions`.** The server computes them from the same tables
 * the commands guard with, so this screen offers what the server said rather than deciding
 * for itself which transition is legal. It is advisory and not a control: the command still
 * refuses, and `12_Security_RBAC_Audit.md:625-626` keeps it that way. What it buys is a
 * screen that does not offer a button which answers 400.
 *
 * **Every command re-reads first.** The `If-Match` is one request old, never one page old —
 * `admin-web/app/traders/page.tsx` states the reasoning at length and it holds here.
 */

type Phase =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly detail: DetailWithPrecondition;
      readonly history: readonly Revision[];
      readonly currentRevisionId: string | null;
    }
  | { readonly kind: "failed" };

const CREATE_REVISION = "payment_request.create_revision";
const SUBMIT = "payment_request.submit";
// M11 Screens slice 3. Reported by `allowed_actions` from `result_published` onwards, and until
// that slice the projection did not carry them at all.
const ACKNOWLEDGE_RESULT = "payment_publication.acknowledge_own";
const DISPUTE_RESULT = "payment_publication.dispute_own";

export default function TraderRequestPage() {
  const parameters = useParams<{ requestId: string }>();
  const requestId = parameters.requestId;

  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | undefined>(undefined);
  // The revision shown in the confirmation sheet; `null` while the sheet is closed.
  const [confirming, setConfirming] = useState<Revision | null>(null);
  // Said after the server accepted the submit, never before it (§28 rule 30). Focused, because
  // the button that opened the sheet is gone by then and the focus would otherwise fall to the
  // top of the page with nothing said. Only once the sheet has closed: while it is open the page
  // behind it is inert and refuses focus, and closing it hands focus back to its opener. The
  // sheet's own effect runs first (a child's effects run before its parent's), so this lands last.
  const [sent, setSent] = useState(false);
  const sentNotice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (sent && confirming === null) sentNotice.current?.focus();
  }, [sent, confirming]);

  const [value, setValue] = useState("");
  const [unit, setUnit] = useState<AmountUnit>("TOMAN");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");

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
      const next = await load();
      setPhase(next);
      // The form starts from what is currently on the request, so a correction is an edit of
      // the real content rather than a blank slate the trader has to retype.
      const revision = next.detail.detail.current_revision;
      if (revision) {
        setValue(revision.entered_amount?.value ?? revision.amount_irr);
        setUnit((revision.entered_amount?.unit as AmountUnit | undefined) ?? "IRR");
        setDescription(revision.description ?? "");
      }
    } catch {
      setPhase({ kind: "failed" });
    }
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((next) => {
        setPhase(next);
        const revision = next.detail.detail.current_revision;
        if (revision) {
          setValue(revision.entered_amount?.value ?? revision.amount_irr);
          setUnit((revision.entered_amount?.unit as AmountUnit | undefined) ?? "IRR");
          setDescription(revision.description ?? "");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setPhase({ kind: "failed" });
      });
    return () => controller.abort();
  }, [load]);

  const act = useCallback(
    async (what: "submit" | "correct", shownRevisionId?: string) => {
      setNotice(undefined);
      setSent(false);
      setBusy(true);
      try {
        // Re-read for the precondition: one request old, not one page old.
        const fresh = await readRequest(requestId);
        if (what === "submit") {
          // The trader confirmed the revision the sheet showed. If the request has moved to
          // another one since (a second device, a correction in another tab), sending would
          // submit something they never looked at, so stop and show the new state instead.
          if (fresh.detail.request.current_revision_id !== shownRevisionId) {
            setNotice(t("trader.request.stale"));
            await refresh();
            return;
          }
          await submitRequest(requestId, fresh.ifMatch);
          setSent(true);
        } else {
          const digits = normalizeDigits(value).trim();
          if (!digits) {
            setNotice(t("trader.newRequest.amountRequired"));
            return;
          }
          if (!/^\d+$/u.test(digits)) {
            setNotice(t("money.digitsOnly"));
            return;
          }
          await createRevision(requestId, fresh.ifMatch, {
            beneficiaryId: fresh.detail.request.beneficiary_id,
            value: digits,
            unit,
            description: description.trim() || null,
            revisionReason: reason.trim() || null,
          });
        }
        await refresh();
      } catch (error) {
        const status = (error as { status?: number }).status;
        setNotice(
          status === 412
            ? t("trader.request.stale")
            : status === 403
              ? t("common.forbiddenAction")
              : t("trader.request.actionFailed"),
        );
        if (status === 412) await refresh();
      } finally {
        setBusy(false);
        setConfirming(null);
      }
    },
    [description, reason, refresh, requestId, unit, value],
  );

  if (phase.kind === "loading") {
    return (
      <TraderShell>
        <StateView
          headingLevel={1}
          description={t("trader.request.loading")}
          kind="loading"
          title={t("trader.request.loading")}
        />
      </TraderShell>
    );
  }

  if (phase.kind === "failed") {
    return (
      <TraderShell>
        <StateView
          headingLevel={1}
          description={t("trader.request.failed")}
          kind="error"
          title={t("trader.request.failedTitle")}
        />
      </TraderShell>
    );
  }

  const { request, allowed_actions: allowed } = phase.detail.detail;
  const mayCorrect = allowed.includes(CREATE_REVISION);
  // Submit only when there is a revision to show in the confirmation; a request with none
  // has nothing the trader could have looked at.
  const currentRevision = phase.detail.detail.current_revision;
  const maySubmit = allowed.includes(SUBMIT) && currentRevision !== null;
  const notice_from_centre = correctionNotice(request);
  const rows = markCurrent(phase.history, phase.currentRevisionId);

  return (
    <TraderShell>
      <section className="trader-page">
        <BackLink href="/requests" label={t("trader.request.backToList")} />
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-3xl font-black">{t("trader.request.title")}</h1>
          <span className="inline-flex items-center gap-1 font-mono font-bold">
            <BidiText>{request.request_number}</BidiText>
            <CopyButton label={t("result.requestNumber")} value={request.request_number} />
          </span>
        </div>

        <p className="mt-3">
          <span className="text-muted">{t("trader.request.status")}: </span>
          <span className="font-bold">{paymentRequestStatusLabel(request.status)}</span>
        </p>

        {/*
          M11 Screens slice 3. The way to the published result.

          Offered from `allowed_actions` like every other control on this page, rather than from a
          status string — the two response commands are what the server reports when a result is
          published and unanswered, which is exactly when that screen has something to do.
        */}
        {allowed.includes(ACKNOWLEDGE_RESULT) || allowed.includes(DISPUTE_RESULT) ? (
          <p className="mt-4">
            <Link
              className="inline-flex min-h-11 items-center rounded-control border border-accent bg-accent-subtle px-4 py-2 font-bold"
              href={`/requests/${requestId}/result`}
            >
              {t("result.viewResult")}
            </Link>
          </p>
        ) : null}

        {notice_from_centre ? (
          <section className="mt-5 rounded-card border border-accent bg-accent-subtle p-5">
            <h2 className="text-xl font-black">{t("trader.requests.reviewNote")}</h2>
            <p className="mt-2 leading-8">{notice_from_centre}</p>
          </section>
        ) : null}

        {notice ? (
          <p
            className="mt-4 rounded-card border border-accent bg-accent-subtle p-4 leading-7"
            role="alert"
          >
            {notice}
          </p>
        ) : null}

        {sent ? (
          <p
            className="mt-4 rounded-card border border-success bg-panel p-4 font-bold leading-7 text-success"
            ref={sentNotice}
            role="status"
            tabIndex={-1}
          >
            {t("trader.request.sent")}
          </p>
        ) : null}

        <section className="mt-6">
          <h2 className="text-xl font-black">{t("trader.request.history")}</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {rows.map(({ revision, isCurrent }) => {
              const amount = amountForDisplay(revision);
              return (
                <li
                  className={`rounded-card border p-4 ${
                    isCurrent ? "border-accent" : "border-default"
                  }`}
                  key={revision.id}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-bold">
                      {t("trader.request.revision")} {toPersianDigits(revision.revision_number)}
                    </span>
                    {isCurrent ? (
                      <span className="rounded-full bg-accent px-3 py-1 text-sm text-inverse">
                        {t("trader.request.current")}
                      </span>
                    ) : null}
                  </div>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-sm text-muted">
                        {t("trader.requests.beneficiary")}
                      </dt>
                      <dd className="mt-1 break-words font-bold">
                        {revision.beneficiary_name_snapshot}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm text-muted">
                        {t("trader.requests.amount")}
                      </dt>
                      {/* No `dir="ltr"` here, unlike the IBAN below: a number and its Persian
                          unit inside a left-to-right box read backwards ("تومان ۱۲۰"). */}
                      <dd className="mt-1 font-bold">
                        {toGroupedPersianDigits(amount.value)}{" "}
                        {amount.unit === "TOMAN" ? t("money.unit.TOMAN") : t("money.unit.IRR")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm text-muted">
                        {t("trader.request.destinationIban")}
                      </dt>
                      <dd className="mt-1 flex items-center gap-1 text-sm">
                        <IbanText value={revision.beneficiary_iban_snapshot} />
                        <CopyButton
                          label={t("trader.request.destinationIban")}
                          value={compactIban(revision.beneficiary_iban_snapshot)}
                        />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm text-muted">
                        {t("trader.request.canonicalAmount")}
                      </dt>
                      <dd className="mt-1 font-bold" dir="ltr">
                        {toGroupedPersianDigits(revision.amount_irr)}
                      </dd>
                    </div>
                  </dl>
                  {revision.description ? (
                    <p className="mt-1 text-muted">{revision.description}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        {mayCorrect ? (
          <section className="mt-8 rounded-card border border-default p-5">
            <h2 className="text-xl font-black">{t("trader.request.correctTitle")}</h2>
            <p className="mt-2 leading-8 text-muted">
              {t("trader.request.correctBody")}
            </p>
            <form
              className="mt-4 flex max-w-2xl flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void act("correct");
              }}
            >
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <label className="flex min-w-0 flex-col gap-2">
                  <span className="font-bold">{t("trader.newRequest.amount")}</span>
                  <input
                    className="w-full rounded-control border border-default bg-panel px-4 py-3"
                    dir="ltr"
                    disabled={busy}
                    inputMode="numeric"
                    onChange={(event) => setValue(event.target.value)}
                    type="text"
                    value={value}
                  />
                </label>
                <SegmentedChoice
                  disabled={busy}
                  legend={t("trader.newRequest.unit")}
                  name="correction-unit"
                  onChange={setUnit}
                  options={[
                    { value: "TOMAN", label: t("money.unit.TOMAN") },
                    { value: "IRR", label: t("money.unit.IRR") },
                  ]}
                  value={unit}
                />
              </div>
              <label className="flex flex-col gap-2">
                <span className="font-bold">{t("trader.newRequest.note")}</span>
                <textarea
                  className="w-full rounded-control border border-default bg-panel px-4 py-3"
                  disabled={busy}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={2}
                  value={description}
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className="font-bold">{t("trader.request.reason")}</span>
                <input
                  className="w-full rounded-control border border-default bg-panel px-4 py-3"
                  disabled={busy}
                  onChange={(event) => setReason(event.target.value)}
                  type="text"
                  value={reason}
                />
              </label>
              <div>
                <button
                  aria-busy={busy}
                  className="inline-flex min-h-12 w-full items-center justify-center rounded-control border border-default px-6 py-3 font-bold disabled:opacity-60 sm:w-fit"
                  disabled={busy}
                  type="submit"
                >
                  {busy ? t("admin.request.working") : t("trader.request.saveRevision")}
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {maySubmit ? (
          <div className="mt-6">
            <button
              aria-busy={busy}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-control bg-accent px-6 py-3 font-bold text-inverse disabled:opacity-60 sm:w-fit"
              disabled={busy}
              onClick={() => setConfirming(currentRevision)}
              type="button"
            >
              {t("trader.request.submit")}
            </button>
          </div>
        ) : null}

        {/* The confirmation the owner chose on 2026-12-12 (doc 21 §4.4, §5.1): what is about
            to go to the centre, read from the revision the server holds, before it goes. */}
        <ConfirmSheet
          busy={busy}
          busyLabel={t("admin.request.working")}
          confirmLabel={t("trader.request.confirmSend")}
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            if (confirming !== null) void act("submit", confirming.id);
          }}
          open={confirming !== null}
          title={t("trader.request.confirmTitle")}
        >
          {confirming !== null ? (
            <>
              <p className="text-sm leading-7 text-muted">{t("trader.request.confirmBody")}</p>
              <dl className="mt-4 flex flex-col gap-3 rounded-card border border-default bg-subtle p-4">
                <div>
                  <dt className="text-sm text-muted">{t("trader.requests.beneficiary")}</dt>
                  <dd className="mt-1 break-words font-bold">
                    {confirming.beneficiary_name_snapshot}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">{t("trader.request.destinationIban")}</dt>
                  <dd className="mt-1 text-sm">
                    <IbanText value={confirming.beneficiary_iban_snapshot} />
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">{t("trader.requests.amount")}</dt>
                  <dd className="mt-1 text-xl font-black">
                    {toGroupedPersianDigits(amountForDisplay(confirming).value)}{" "}
                    {amountForDisplay(confirming).unit === "TOMAN"
                      ? t("money.unit.TOMAN")
                      : t("money.unit.IRR")}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">{t("trader.request.canonicalAmount")}</dt>
                  <dd className="mt-1 font-bold">
                    {toGroupedPersianDigits(confirming.amount_irr)}
                  </dd>
                </div>
              </dl>
            </>
          ) : null}
        </ConfirmSheet>

        {!mayCorrect && !maySubmit ? (
          <p className="mt-6 leading-8 text-muted">
            {t("trader.request.nothingAllowed")}
          </p>
        ) : null}
      </section>
    </TraderShell>
  );
}
