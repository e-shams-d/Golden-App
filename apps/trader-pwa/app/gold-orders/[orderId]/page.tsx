"use client";

import {
  goldOrderStatusLabel,
  goldWeightUnitLabel,
  normalizeDigits,
  t,
  toGroupedPersianDigits,
  toPersianDigits,
} from "@gold/localization";
import { BidiText, StateView } from "@gold/ui";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { BackLink } from "../../../components/back-link";
import { CopyButton } from "../../../components/copy-button";
import { ConfirmSheet } from "../../../components/review-sheet";
import { TraderShell } from "../../../components/trader-shell";
import { readOrder, submitOrder, type GoldOrder } from "../../../src/gold-orders";
import { acknowledgeDispatch, listDispatches, type Dispatch } from "../../../src/dispatch";
import { submitReceipt } from "../../../src/incoming-receipts";

/**
 * One gold order as its owner sees it, and the one command they may issue.
 * §9.12, §17.1 (`15_Agent_Implementation_Plan.md:1931`).
 *
 * M11 Screens, slice 5.
 *
 * **`If-Match` is the ETag this page rendered, echoed.** `GET /gold-sale-orders/{id}` did not
 * issue one until this slice — it returned `record_version` in the body and no header — so submit
 * had no server-given precondition to compare against.
 *
 * **The submit control is offered on the order's own status**, not on `allowed_actions`: that
 * projection covers payment requests and there is no gold equivalent. Recorded rather than left
 * as a difference somebody has to notice — and the server refuses regardless, §20.1.
 *
 * A second trader gets 404 rather than 403 on someone else's order, which
 * `test_gold_sale_orders.py` has asserted since M10; this screen renders that as "not found"
 * because it cannot tell the two apart and should not try.
 */

type Phase =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly order: GoldOrder;
      readonly ifMatch: string;
      readonly dispatches: readonly Dispatch[];
    }
  | { readonly kind: "failed" };

type Feedback = Readonly<{
  kind: "success" | "error";
  message: string;
}>;

function FeedbackMessage({ feedback }: Readonly<{ feedback: Feedback }>) {
  const isError = feedback.kind === "error";
  return (
    <p
      aria-live={isError ? "assertive" : "polite"}
      className={`mt-4 rounded-card border p-4 text-sm leading-7 ${
        isError
          ? "border-danger bg-danger-subtle text-danger"
          : "border-success bg-raised text-success"
      }`}
      role={isError ? "alert" : "status"}
    >
      {feedback.message}
    </p>
  );
}

/** The one status from which a trader may hand the order over. `06_Workflows` §8.1. */
const SUBMITTABLE = "draft";

export default function TraderGoldOrderPage() {
  const parameters = useParams<{ orderId: string }>();
  const orderId = typeof parameters.orderId === "string" ? parameters.orderId : "";

  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Feedback | null>(null);
  // Which command's confirmation sheet is open (owner's decision, 2026-12-12).
  const [confirming, setConfirming] = useState<"submit" | "acknowledge" | null>(null);
  // The payment claim gets its own sheet: its summary is the form's values, not the order's.
  const [confirmingClaim, setConfirmingClaim] = useState(false);

  // M11 Screens slice 6. The payment claim.
  const [claimAmount, setClaimAmount] = useState("");
  const [tracking, setTracking] = useState("");
  const [sourceBank, setSourceBank] = useState("");
  const [claimNotice, setClaimNotice] = useState<Feedback | null>(null);

  // M11 Screens slice 7. Confirming the gold arrived.
  const [acknowledgeNotice, setAcknowledgeNotice] = useState<Feedback | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal): Promise<Phase> => {
      const { order, ifMatch } = await readOrder(orderId, signal);
      // The dispatch list rather than a field on the order: there is no `current` dispatch
      // in this system, and the acknowledge route needs a specific id.
      const dispatches = await listDispatches(orderId, signal);
      return { kind: "ready", order, ifMatch, dispatches };
    },
    [orderId],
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

  const hand_over = async (ifMatch: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await submitOrder(orderId, ifMatch);
    } catch (error) {
      // 412 here means the centre moved the order while this person was reading — the exact event
      // the precondition exists for, and worth its own sentence.
      const status = (error as { status?: number }).status;
      setNotice({
        kind: "error",
        message:
          status === 412
            ? t("gold.stale")
            : status === 403
              ? t("common.forbiddenAction")
              : t("gold.refused"),
      });
      try {
        setPhase(await load());
      } catch {
        setPhase({ kind: "failed" });
      }
      setBusy(false);
      return;
    }

    setNotice({ kind: "success", message: t("gold.submitted") });
    try {
      setPhase(await load());
    } catch {
      // Submission already committed. A read failure must not be presented as refusal.
      setPhase({ kind: "failed" });
    } finally {
      setBusy(false);
    }
  };

  /**
   * File the payment claim.
   *
   * The order is re-read afterwards rather than the claim being shown from the response: a claim
   * moves the order's status, and the version this page holds is the one the submit button needs.
   */
  const claim = async () => {
    setBusy(true);
    setClaimNotice(null);
    try {
      await submitReceipt(orderId, {
        // Rials have no minor unit, so a number loses nothing here — the opposite of the weight
        // above, and the difference is real rather than an inconsistency.
        // `normalizeDigits` first: a Persian keyboard is the default on an Iranian phone,
        // and `Number` on Persian digits is `NaN`, which `JSON.stringify` writes as
        // `null`. The server's wire form is ASCII by decision — see
        // `test_payment_amount_wire.py` — so folding is this screen's job, as it
        // already is in `requests/new/page.tsx`.
        amountIrr: Number(normalizeDigits(claimAmount).trim()),
        trackingNumber: tracking.trim() || null,
        sourceBankName: sourceBank.trim() || null,
      });
      setClaimAmount("");
      setTracking("");
      setSourceBank("");
      setClaimNotice({ kind: "success", message: t("receipt.submitted") });
    } catch {
      setClaimNotice({ kind: "error", message: t("receipt.failed") });
      setBusy(false);
      return;
    }

    try {
      setPhase(await load());
    } catch {
      // The claim exists even if its refreshed order cannot be read yet.
      setPhase({ kind: "failed" });
    } finally {
      setBusy(false);
    }
  };

  /**
   * Say the gold arrived.
   *
   * **The order's `ETag`, echoed** — not the dispatch's. §8.2 moves both rows and the order is the
   * aggregate, which the route's own note states; `readOrder` is what issues it, so this screen
   * needed no read of its own. The precondition gate slice 5 built confirmed that before the
   * screen was written, which is the first time it has paid rather than caught.
   */
  const acknowledge = async (ifMatch: string) => {
    if (phase.kind !== "ready") return;
    const pending = phase.dispatches.find((row) => row.status === "dispatched");
    if (pending === undefined) return;
    setBusy(true);
    setAcknowledgeNotice(null);
    try {
      await acknowledgeDispatch(orderId, pending.id, ifMatch);
      setAcknowledgeNotice({ kind: "success", message: t("dispatch.acknowledged") });
    } catch (error) {
      const status = (error as { status?: number }).status;
      setAcknowledgeNotice({
        kind: "error",
        message:
          status === 412
            ? t("gold.stale")
            : status === 403
              ? t("common.forbiddenAction")
              : t("dispatch.refused"),
      });
      try {
        setPhase(await load());
      } catch {
        setPhase({ kind: "failed" });
      }
      setBusy(false);
      return;
    }

    try {
      setPhase(await load());
    } catch {
      // A committed acknowledgement stays successful even if the follow-up read fails.
      setPhase({ kind: "failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <TraderShell>
      <section
        aria-labelledby="order-heading"
        className="trader-page"
      >
        <BackLink href="/gold-orders" label={t("gold.backToList")} />
        <h1 className="text-3xl font-black" id="order-heading">
          {t("gold.detailTitle")}
        </h1>

        {/* Fallback placement when the follow-up read fails. In the ready state each message is
            kept beside the action that produced it so a mobile user does not have to scroll up. */}
        {phase.kind !== "ready" && notice !== null ? (
          <FeedbackMessage feedback={notice} />
        ) : null}
        {phase.kind !== "ready" && acknowledgeNotice !== null ? (
          <FeedbackMessage feedback={acknowledgeNotice} />
        ) : null}
        {phase.kind !== "ready" && claimNotice !== null ? (
          <FeedbackMessage feedback={claimNotice} />
        ) : null}

        {phase.kind === "loading" ? (
          <StateView
            description={t("state.loading.description")}
            headingLevel={2}
            kind="loading"
            title={t("state.loading.title")}
          />
        ) : null}

        {phase.kind === "failed" ? (
          <StateView
            description={t("gold.detailFailed")}
            headingLevel={2}
            kind="error"
            title={t("gold.detailFailedTitle")}
          />
        ) : null}

        {phase.kind === "ready" ? (
          <>
            <dl className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-card bg-raised p-4">
                <dt className="text-sm text-muted">{t("gold.orderNumber")}</dt>
                <dd className="mt-1 flex items-center gap-1 font-black">
                  <BidiText>{phase.order.order_number}</BidiText>
                  <CopyButton label={t("gold.orderNumber")} value={phase.order.order_number} />
                </dd>
              </div>
              <div className="rounded-card bg-accent-subtle p-4">
                <dt className="text-sm text-muted">{t("gold.status")}</dt>
                <dd className="mt-1 font-black">{goldOrderStatusLabel(phase.order.status)}</dd>
              </div>
              <div className="rounded-card bg-raised p-4">
                <dt className="text-sm text-muted">{t("gold.type")}</dt>
                <dd className="mt-1 font-black">
                  <BidiText>{phase.order.gold_type}</BidiText>
                </dd>
              </div>
              <div className="rounded-card bg-raised p-4">
                <dt className="text-sm text-muted">{t("gold.weight")}</dt>
                {/* These boxes stay right-to-left. A number and its Persian unit inside
                    `dir="ltr"` read backwards ("گرم ۱۲"), and the amounts below are already
                    isolated by `BidiText`, so the box direction only moved them to the left edge. */}
                <dd className="mt-1 font-black">
                  {toGroupedPersianDigits(phase.order.gold_weight)} {goldWeightUnitLabel(phase.order.weight_unit)}
                </dd>
              </div>
              <div className="rounded-card bg-raised p-4">
                <dt className="text-sm text-muted">{t("gold.purity")}</dt>
                <dd className="mt-1 font-black">{toPersianDigits(phase.order.gold_purity)}</dd>
              </div>
              <div className="rounded-card bg-raised p-4">
                <dt className="text-sm text-muted">{t("gold.expectedAmount")}</dt>
                <dd className="mt-1 font-black">
                  {phase.order.expected_amount_irr === null ? (
                    <span>{t("gold.notPricedYet")}</span>
                  ) : (
                    <BidiText>{toGroupedPersianDigits(phase.order.expected_amount_irr)}</BidiText>
                  )}
                </dd>
              </div>
              {phase.order.final_amount_irr !== null ? (
                <div className="rounded-card border border-success bg-raised p-4">
                  <dt className="text-sm text-muted">{t("gold.finalAmount")}</dt>
                  <dd className="mt-1 font-black text-success">
                    <BidiText>{toGroupedPersianDigits(phase.order.final_amount_irr)}</BidiText>
                  </dd>
                </div>
              ) : null}
            </dl>

            {notice !== null ? <FeedbackMessage feedback={notice} /> : null}

            {/* Absent, not disabled, once the order has been handed over: there is nothing a
                trader can do to make a submitted order submittable again. */}
            {phase.order.status === SUBMITTABLE ? (
              <div className="mt-6 rounded-card border border-accent bg-accent-subtle p-4">
                <p className="text-sm leading-7">{t("gold.submitExplains")}</p>
                <button
                  className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-control bg-accent px-5 py-3 font-bold text-inverse disabled:opacity-60 sm:w-fit"
                  disabled={busy}
                  onClick={() => setConfirming("submit")}
                  type="button"
                >
                  {t("gold.submit")}
                </button>
              </div>
            ) : null}

            {acknowledgeNotice !== null ? (
              <FeedbackMessage feedback={acknowledgeNotice} />
            ) : null}

            {/*
              M11 Screens slice 7. Confirming the gold arrived.

              **Offered on the order's status**, because there is no `allowed_actions` for gold and
              a projection built for one screen would be the second list beside the command's guard
              that slice 3 refused to write. §8.2 draws `dispatched --> received_by_trader`, so
              `dispatched` is the one state from which this is a real act.

              The dispatch id is the order's current one; a trader with no dispatch has nothing to
              acknowledge, and the section is absent rather than disabled.
            */}
            {phase.dispatches.some((row) => row.status === "dispatched") ? (
              <section aria-labelledby="acknowledge-heading" className="mt-6 rounded-card border border-accent bg-accent-subtle p-4 sm:p-5">
                <h2 className="text-xl font-black" id="acknowledge-heading">
                  {t("dispatch.acknowledgeTitle")}
                </h2>
                {/* Before the button. Once acknowledged the order moves on, and a person should
                    know that raising a problem happens *before* they press it. */}
                <p className="mt-2 text-sm leading-7">{t("dispatch.acknowledgeExplains")}</p>
                <button
                  className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-control bg-action px-5 py-3 font-bold text-inverse disabled:opacity-60 sm:w-fit"
                  disabled={busy}
                  onClick={() => setConfirming("acknowledge")}
                  type="button"
                >
                  {t("dispatch.acknowledge")}
                </button>
              </section>
            ) : null}

            {/* One sheet for both commands. The summary is the order this page holds, and the
                command sends that order's `ETag`, so a change in between is refused (412)
                rather than applied to something the trader did not see. */}
            <ConfirmSheet
              busy={busy}
              busyLabel={t("admin.request.working")}
              confirmLabel={
                confirming === "acknowledge" ? t("dispatch.acknowledge") : t("gold.confirmSend")
              }
              onCancel={() => setConfirming(null)}
              onConfirm={() => {
                const command =
                  confirming === "acknowledge"
                    ? acknowledge(phase.ifMatch)
                    : hand_over(phase.ifMatch);
                void command.finally(() => setConfirming(null));
              }}
              open={confirming !== null}
              title={
                confirming === "acknowledge"
                  ? t("dispatch.acknowledgeTitle")
                  : t("gold.confirmTitle")
              }
            >
              <p className="text-sm leading-7 text-muted">
                {confirming === "acknowledge"
                  ? t("dispatch.acknowledgeExplains")
                  : t("gold.submitExplains")}
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-3 rounded-card border border-default bg-subtle p-4">
                <div className="col-span-2">
                  <dt className="text-sm text-muted">{t("gold.orderNumber")}</dt>
                  <dd className="mt-1 whitespace-nowrap font-black">
                    <BidiText>{phase.order.order_number}</BidiText>
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">{t("gold.weight")}</dt>
                  <dd className="mt-1 text-lg font-black">
                    {toGroupedPersianDigits(phase.order.gold_weight)}{" "}
                    {goldWeightUnitLabel(phase.order.weight_unit)}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted">{t("gold.purity")}</dt>
                  <dd className="mt-1 text-lg font-black">
                    {toPersianDigits(phase.order.gold_purity)}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-sm text-muted">{t("gold.type")}</dt>
                  <dd className="mt-1 font-bold">
                    <BidiText>{phase.order.gold_type}</BidiText>
                  </dd>
                </div>
              </dl>
            </ConfirmSheet>

            {/*
              M11 Screens slice 6. Telling the centre you have paid.

              **Offered once the order has been priced**, because until then there is no amount to
              have paid: `expected_amount_irr` is `null` while the centre has not quoted one, and a
              claim against a price nobody has set is a number the accountant cannot match against
              anything.

              This is a *claim*, not a fact — the centre finds the bank row that proves it. The
              form says so before the fields rather than after the button.
            */}
            {phase.order.expected_amount_irr !== null ? (
              <form
                aria-labelledby="claim-heading"
                className="mt-6 rounded-card border border-default bg-raised p-4 sm:p-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  // The browser's `required` has already refused an empty amount. Anything but
                  // digits is refused here, before the sheet: `Number("98,000")` is `NaN`, which
                  // went on the wire as `null` and came back as an unexplained failure, after the
                  // sheet had shown the trader a number. The sheet then shows what was typed,
                  // grouped, beside the centre's price, before it goes.
                  if (!/^\d+$/u.test(normalizeDigits(claimAmount).trim())) {
                    setClaimNotice({ kind: "error", message: t("money.digitsOnly") });
                    return;
                  }
                  setClaimNotice(null);
                  setConfirmingClaim(true);
                }}
              >
                <h2 className="text-xl font-black" id="claim-heading">
                  {t("receipt.claimTitle")}
                </h2>
                <p className="mt-2 text-sm leading-7 text-muted">{t("receipt.claimExplains")}</p>

                <label className="mt-4 flex flex-col gap-2">
                  <span className="font-bold">{t("receipt.amount")}</span>
                  <input
                    className="w-full rounded-control border border-default bg-panel px-4 py-3"
                    dir="ltr"
                    disabled={busy}
                    inputMode="numeric"
                    onChange={(event) => setClaimAmount(event.target.value)}
                    required
                    value={claimAmount}
                  />
                </label>

                {/* Everything below is optional, and the hint says so: a person who has just
                    transferred money should not be blocked from telling the centre because they
                    cannot find the tracking number on their bank's receipt. */}
                <p className="mt-4 text-sm text-muted" id="claim-optional-hint">
                  {t("receipt.optionalHelps")}
                </p>

                <label className="mt-4 flex flex-col gap-2">
                  <span className="font-bold">{t("receipt.tracking")}</span>
                  <input
                    aria-describedby="claim-optional-hint"
                    className="w-full rounded-control border border-default bg-panel px-4 py-3"
                    dir="ltr"
                    disabled={busy}
                    onChange={(event) => setTracking(event.target.value)}
                    value={tracking}
                  />
                </label>

                <label className="mt-4 flex flex-col gap-2">
                  <span className="font-bold">{t("receipt.sourceBank")}</span>
                  <input
                    aria-describedby="claim-optional-hint"
                    className="w-full rounded-control border border-default bg-panel px-4 py-3"
                    disabled={busy}
                    onChange={(event) => setSourceBank(event.target.value)}
                    value={sourceBank}
                  />
                </label>

                {claimNotice !== null ? <FeedbackMessage feedback={claimNotice} /> : null}

                <button className="mt-4 inline-flex min-h-12 w-full items-center justify-center rounded-control bg-accent px-5 py-3 font-bold text-inverse disabled:opacity-60 sm:w-fit" disabled={busy} type="submit">
                  {t("receipt.submit")}
                </button>
              </form>
            ) : null}

            {/* The owner asked for this sheet on 2026-12-12, after the three order commands. A
                claim is checked by the centre against the bank statement, but a mistyped amount
                still sends the accountant looking for a transfer that does not exist. */}
            {phase.order.expected_amount_irr !== null ? (
              <ConfirmSheet
                busy={busy}
                busyLabel={t("admin.request.working")}
                confirmLabel={t("receipt.claimConfirmSend")}
                onCancel={() => setConfirmingClaim(false)}
                onConfirm={() => {
                  void claim().finally(() => setConfirmingClaim(false));
                }}
                open={confirmingClaim}
                title={t("receipt.claimConfirmTitle")}
              >
                <p className="text-sm leading-7 text-muted">{t("receipt.claimExplains")}</p>
                <dl className="mt-4 flex flex-col gap-3 rounded-card border border-default bg-subtle p-4">
                  <div>
                    <dt className="text-sm text-muted">{t("receipt.amount")}</dt>
                    <dd className="mt-1 text-xl font-black">
                      <BidiText>
                        {toGroupedPersianDigits(normalizeDigits(claimAmount).trim())}
                      </BidiText>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted">{t("gold.expectedAmount")}</dt>
                    <dd className="mt-1 font-bold">
                      <BidiText>
                        {toGroupedPersianDigits(phase.order.expected_amount_irr)}
                      </BidiText>
                    </dd>
                  </div>
                  {tracking.trim() ? (
                    <div>
                      <dt className="text-sm text-muted">{t("receipt.tracking")}</dt>
                      <dd className="mt-1 font-bold">
                        <BidiText>{tracking.trim()}</BidiText>
                      </dd>
                    </div>
                  ) : null}
                  {sourceBank.trim() ? (
                    <div>
                      <dt className="text-sm text-muted">{t("receipt.sourceBank")}</dt>
                      <dd className="mt-1 font-bold">{sourceBank.trim()}</dd>
                    </div>
                  ) : null}
                </dl>
              </ConfirmSheet>
            ) : null}
          </>
        ) : null}
      </section>
    </TraderShell>
  );
}
