"use client";

import { goldOrderStatusLabel, normalizeDigits, t, toPersianDigits } from "@gold/localization";
import { BidiText, StateView } from "@gold/ui";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { AdminShell } from "../../../components/admin-shell";
import { ConfirmDialog, SummaryRow } from "../../../components/ui/admin-dialog";
import { PageHeader } from "../../../components/ui/page-header";
import { PageSkeleton } from "../../../components/ui/table-skeleton";
import { closeOrder, recordDispatch, type DispatchInput } from "../../../src/dispatch";
import {
  createPricingVersion,
  readOrder,
  type GoldOrder,
  type PricingInput,
  type PricingVersion,
} from "../../../src/gold-orders";
import { Amount, Weight, typedRials } from "../../../components/ui/amount";

/**
 * The pricing workspace. §17.2 (`15_Agent_Implementation_Plan.md:1944`).
 *
 * M11 Screens, slice 5. M10 built the pricing command and nothing has ever priced an order.
 *
 * **`UI-GOLD-001`'s whole claim lives here: the workspace refuses to submit against a stale
 * order.** Two accountants pricing the same order is the ordinary case rather than an edge one —
 * the first creates version 1 and moves the order, so the second, holding the version they read a
 * minute ago, is refused. Without the precondition they would silently supersede a price a
 * colleague had already quoted to a trader.
 *
 * That precondition had no source until this slice: `GET /gold-sale-orders/{id}` returned
 * `record_version` in the body and no `ETag`, so this screen could only have computed one — and a
 * computed precondition compares a state nobody observed.
 *
 * **The expected amount is never calculated here.** The server derives it from the weight and the
 * unit price; a second calculation on this screen would agree today and disagree the first time
 * rounding changed, and the number a trader is quoted would depend on which of the two they read.
 *
 * **No amount is editable directly.** A price is a unit price and a weight; entering a total
 * would make the unit price a derived figure nobody stated, which is the wrong way round for a
 * record that has to be explainable.
 */

type Phase =
  | {
      readonly kind: "ready";
      readonly order: GoldOrder;
      readonly ifMatch: string;
      readonly priced: PricingVersion | null;
    }
  | { readonly kind: "loading" }
  | { readonly kind: "failed" };

/**
 * A command filled in and not yet confirmed: exactly what will be sent.
 *
 * Built when the form is submitted and sent unchanged from the confirmation, so the summary and
 * the request are one value. Enter in a field submits its form, and that now opens the summary
 * rather than pricing, dispatching or closing (doc 21 §5.1).
 */
type Pending =
  | Readonly<{ kind: "price"; input: PricingInput }>
  | Readonly<{ kind: "dispatch"; input: DispatchInput }>
  | Readonly<{ kind: "close"; closureNote: string | null }>;

/** Each command's name, which is also what its confirmation button says. */
const PENDING_TITLE = {
  price: "pricing.submit",
  dispatch: "dispatch.record",
  close: "dispatch.close",
} as const;

export default function AdminGoldOrderPage() {
  const parameters = useParams<{ orderId: string }>();
  const orderId = typeof parameters.orderId === "string" ? parameters.orderId : "";

  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [unitPrice, setUnitPrice] = useState("");
  const [note, setNote] = useState("");

  // M11 Screens slice 7. Dispatch and closure.
  const [dispatchType, setDispatchType] = useState("");
  const [dispatchWeight, setDispatchWeight] = useState("");
  const [recipient, setRecipient] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [closureNote, setClosureNote] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal): Promise<Phase> => {
      const { order, ifMatch } = await readOrder(orderId, signal);
      // The pricing version itself is not separately readable — the order names the current one
      // and M10 built no route that returns it. What the screen can show honestly is that a price
      // exists and what the order says it is; the version's own fields arrive with the command's
      // response, so the panel below fills in after a pricing.
      return { kind: "ready", order, ifMatch, priced: null };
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

  /**
   * Run one command and re-read, reporting a refusal as a refusal of *this attempt*.
   *
   * M11 Screens slice 7. The pricing handler below predates it and keeps its own body because it
   * also has to hold the created version for the panel; dispatch and closure have no such state,
   * so they share this.
   *
   * **412 is named separately** — on this screen it means a colleague moved the order while this
   * person was reading, which is the event the precondition exists for.
   */
  const act = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setNotice(null);
    try {
      await run();
      setPhase(await load());
    } catch (error) {
      const status = (error as { status?: number }).status;
      setNotice(
        status === 412
          ? t("pricing.stale")
          : status === 403
            ? t("common.forbiddenAction")
            : t("dispatch.refused"),
      );
      try {
        setPhase(await load());
      } catch {
        setPhase({ kind: "failed" });
      }
    } finally {
      setBusy(false);
      // Closed only after the server has answered and the order has been re-read.
      setPending(null);
    }
  };

  const price = async (ifMatch: string, input: PricingInput) => {
    setBusy(true);
    setNotice(null);
    try {
      const created = await createPricingVersion(orderId, ifMatch, input);
      const refreshed = await load();
      setUnitPrice("");
      setNote("");
      setPhase(
        refreshed.kind === "ready" ? { ...refreshed, priced: created } : refreshed,
      );
    } catch (error) {
      // 412 means a colleague priced this order while this person was reading it — the event the
      // precondition exists for, and the one worth naming.
      const status = (error as { status?: number }).status;
      setNotice(
        status === 412
          ? t("pricing.stale")
          : status === 403
            ? t("common.forbiddenAction")
            : t("pricing.refused"),
      );
      try {
        setPhase(await load());
      } catch {
        setPhase({ kind: "failed" });
      }
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  /** Send the confirmed command, unchanged, against the version this page rendered. */
  const confirmPending = () => {
    if (pending === null || phase.kind !== "ready") return;
    const { ifMatch } = phase;
    const command = pending;
    if (command.kind === "price") {
      void price(ifMatch, command.input);
      return;
    }
    void act(async () => {
      if (command.kind === "dispatch") {
        await recordDispatch(orderId, ifMatch, command.input);
        setDispatchWeight("");
        setRecipient("");
        setOverrideReason("");
      } else {
        await closeOrder(orderId, ifMatch, command.closureNote);
        setClosureNote("");
      }
    });
  };

  return (
    <AdminShell>
      <section aria-labelledby="pricing-heading" className="space-y-4">
        <PageHeader
          crumbs={[{ href: "/gold-orders", label: t("gold.nav") }]}
          title={t("pricing.title")}
          titleId="pricing-heading"
        />

        {phase.kind === "loading" ? <PageSkeleton label={t("state.loading.title")} /> : null}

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
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-sm font-medium">{t("gold.orderNumber")}</dt>
                <dd>
                  <BidiText>{phase.order.order_number}</BidiText>
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium">{t("gold.status")}</dt>
                {/* The reviewed label (`goldOrderStatusLabel`, held to the backend's enum by
                    `tests/backend/test_status_labels_agree.py`), as the request pages use theirs.
                    Only the vocabularies with no reviewed words stay raw codes. */}
                <dd>{goldOrderStatusLabel(phase.order.status)}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium">{t("gold.weight")}</dt>
                <dd>
                  <Weight unit={phase.order.weight_unit} value={phase.order.gold_weight} />
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium">{t("gold.purity")}</dt>
                <dd>
                  <BidiText>{phase.order.gold_purity}</BidiText>
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium">{t("pricing.expectedAmount")}</dt>
                <dd>
                  {phase.order.expected_amount_irr === null ? (
                    <span>{t("pricing.none")}</span>
                  ) : (
                    <Amount unit="IRR" value={phase.order.expected_amount_irr} />
                  )}
                </dd>
              </div>
            </dl>

            {notice !== null ? (
              <p aria-live="assertive" className="rounded-card border border-default p-3 text-sm" role="alert">
                {notice}
              </p>
            ) : null}

            {/* What the command just created, when it did. Shown from the command's own response
                rather than re-read: there is no route that returns a pricing version, so
                inventing a panel that pretended to read one would be a screen claiming a source
                it does not have. */}
            {phase.priced !== null ? (
              <section aria-labelledby="priced-heading" className="rounded-card border border-default p-4">
                <h2 className="font-semibold" id="priced-heading">
                  {t("pricing.currentTitle")}
                </h2>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <dt className="text-sm font-medium">{t("pricing.version")}</dt>
                    <dd>{toPersianDigits(phase.priced.version_number)}</dd>
                  </div>
                  <div>
                    <dt className="text-sm font-medium">{t("pricing.method")}</dt>
                    <dd>
                      <BidiText>{phase.priced.pricing_method}</BidiText>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-medium">{t("pricing.unitPrice")}</dt>
                    <dd>
                      <Amount unit="IRR" value={phase.priced.unit_price_irr} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-medium">{t("pricing.expectedAmount")}</dt>
                    <dd>
                      <Amount unit="IRR" value={phase.priced.expected_amount_irr} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-medium">{t("pricing.contentHash")}</dt>
                    <dd className="break-all text-xs">
                      <BidiText>{phase.priced.content_hash}</BidiText>
                    </dd>
                  </div>
                </dl>
              </section>
            ) : null}

            <form
              aria-labelledby="new-pricing-heading"
              className="space-y-3 rounded-card border border-default p-4"
              onSubmit={(event) => {
                event.preventDefault();
                // `typedRials` here and not on the weight: a unit price in rials is a whole
                // number the contract types as an integer, where a weight is a decimal the
                // string protects. A unit price is money somebody types, and it is not called an
                // amount — which is why the keyword sweep missed it and the gate did not.
                // `Number` of a Persian numeral is `NaN`, written as `null` by `JSON.stringify`,
                // so `typedRials` folds the digits first.
                const unitPriceIrr = typedRials(unitPrice);
                if (unitPriceIrr === null) {
                  setNotice(t("adminUi.amountDigitsOnly"));
                  return;
                }
                setNotice(null);
                setPending({
                  kind: "price",
                  input: { unitPriceIrr, pricingNote: note.trim() || null },
                });
              }}
            >
              <h2 className="font-semibold" id="new-pricing-heading">
                {t("pricing.newTitle")}
              </h2>
              <p className="text-sm">{t("pricing.explains")}</p>

              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{t("pricing.unitPrice")}</span>
                <input
                  className="rounded-control border border-default px-2 py-1"
                  disabled={busy}
                  inputMode="numeric"
                  onChange={(event) => setUnitPrice(event.target.value)}
                  required
                  value={unitPrice}
                />
              </label>

              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{t("pricing.note")}</span>
                <textarea
                  className="rounded-control border border-default px-2 py-1"
                  disabled={busy}
                  onChange={(event) => setNote(event.target.value)}
                  rows={3}
                  value={note}
                />
              </label>

              <button className="rounded-control border border-default px-3 py-1 font-bold" disabled={busy} type="submit">
                {t("pricing.submit")}
              </button>
            </form>

            {/*
              M11 Screens slice 7. Dispatch and closure, on the order's own page.

              **Three roles reach this screen and each may do a different thing here**: the
              accountant prices and closes, the warehouse dispatches, the manager and auditor read.
              `permission_catalog.yaml` gives `gold_sale.read` to all of them, so one page per
              order is the honest shape — a separate warehouse screen would be a second page about
              the same row, and the queues would have to choose between them.

              Every control is offered and the server refuses; §20.1. What the screen must not do
              is *pretend* to know which of them will be refused, because that would be a second
              copy of the catalogue.
            */}
            <section aria-labelledby="dispatch-heading" className="space-y-3 rounded-card border border-default p-4">
              <h2 className="font-semibold" id="dispatch-heading">
                {t("dispatch.title")}
              </h2>

              {/*
                The pair the guard is about, shown together and before the form.

                Dispatching gold for an order that is not fully paid is what the override
                overrides, so the two numbers are the decision — and a screen showing the weight
                without them would ask somebody to authorise something they cannot see.
              */}
              <dl className="grid gap-3 sm:grid-cols-2">
                <div>
                  <dt className="text-sm font-medium">{t("dispatch.confirmedTotal")}</dt>
                  <dd>
                    <Amount unit="IRR" value={phase.order.final_amount_irr ?? 0} />
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-medium">{t("dispatch.expectedAmount")}</dt>
                  <dd>
                    {phase.order.expected_amount_irr === null ? (
                      <span>{t("gold.notPricedYet")}</span>
                    ) : (
                      <Amount unit="IRR" value={phase.order.expected_amount_irr} />
                    )}
                  </dd>
                </div>
              </dl>

              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  setNotice(null);
                  setPending({
                    kind: "dispatch",
                    input: {
                      dispatchType: dispatchType,
                      // Folded: a Persian keyboard types «۱۲٫۵», and the trader's form folds its
                      // weight the same way. Still a string, never a number.
                      goldWeight: normalizeDigits(dispatchWeight).trim() || null,
                      weightUnit: phase.order.weight_unit,
                      recipientName: recipient.trim() || null,
                      // Absent means "do not override". An empty string would be a reason
                      // nobody wrote, recorded as though somebody had.
                      guardOverrideReason: overrideReason.trim() || null,
                    },
                  });
                }}
              >
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("dispatch.type")}</span>
                  <input
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    onChange={(event) => setDispatchType(event.target.value)}
                    required
                    value={dispatchType}
                  />
                </label>

                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("dispatch.weight")}</span>
                  <input
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    inputMode="decimal"
                    onChange={(event) => setDispatchWeight(event.target.value)}
                    value={dispatchWeight}
                  />
                </label>

                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("dispatch.recipient")}</span>
                  <input
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    onChange={(event) => setRecipient(event.target.value)}
                    value={recipient}
                  />
                </label>

                {/*
                  The override, and it is the last field rather than one among many.

                  Filling it changes what the system allows: the server refuses a dispatch against
                  an unpaid order without it, and records `guard_override_at` with the reason when
                  it is present. So the explanation sits above the field rather than below the
                  button — somebody should read what they are authorising before they write it.
                */}
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium">{t("dispatch.override")}</span>
                  <span className="text-xs opacity-80" id="override-hint">
                    {t("dispatch.overrideExplains")}
                  </span>
                  <textarea
                    aria-describedby="override-hint"
                    className="rounded-control border border-default px-2 py-1"
                    disabled={busy}
                    onChange={(event) => setOverrideReason(event.target.value)}
                    rows={2}
                    value={overrideReason}
                  />
                </label>

                <button className="rounded-control border border-default px-3 py-1 font-bold" disabled={busy} type="submit">
                  {t("dispatch.record")}
                </button>
              </form>
            </section>

            <section aria-labelledby="close-heading" className="space-y-3 rounded-card border border-default p-4">
              <h2 className="font-semibold" id="close-heading">
                {t("dispatch.closeTitle")}
              </h2>
              {/* A different grant from dispatching — `gold_sale.review` rather than
                  `gold_sale.dispatch` — so the person who handed the gold over is not necessarily
                  the person who declares the business finished. */}
              <p className="text-sm">{t("dispatch.closeExplains")}</p>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{t("dispatch.closureNote")}</span>
                <textarea
                  className="rounded-control border border-default px-2 py-1"
                  disabled={busy}
                  onChange={(event) => setClosureNote(event.target.value)}
                  rows={2}
                  value={closureNote}
                />
              </label>
              <button
                className="rounded-control border border-default px-3 py-1"
                disabled={busy}
                onClick={() => {
                  setNotice(null);
                  setPending({ kind: "close", closureNote: closureNote.trim() || null });
                }}
                type="button"
              >
                {t("dispatch.close")}
              </button>
            </section>

            {/*
              The owner's summary-first rule for money commands (2026-12-12). Every summary here
              leads with the order and the two amounts the payment guard compares, the pair the
              dispatch section already shows above its form. The unit price is shown as typed
              and the expected amount as the server last computed it: the new figure is the
              server's to derive, so nothing here multiplies.

              **An override turns the dialog into a warning.** Filling the override reason is
              the one field that changes what the server permits, so with a reason present the
              summary says so in a sentence and the confirm button takes the danger colour.
            */}
            <ConfirmDialog
              busy={busy}
              confirmLabel={pending === null ? "" : t(PENDING_TITLE[pending.kind])}
              description={
                pending === null
                  ? null
                  : pending.kind === "price"
                    ? t("pricing.explains")
                    : pending.kind === "dispatch" && pending.input.guardOverrideReason
                      ? t("adminUi.overrideWarning")
                      : t("adminUi.checkBeforeRecording")
              }
              onCancel={() => setPending(null)}
              onConfirm={confirmPending}
              open={pending !== null}
              testId="gold-order-confirm"
              title={pending === null ? "" : t(PENDING_TITLE[pending.kind])}
              tone={
                pending?.kind === "dispatch" && pending.input.guardOverrideReason
                  ? "danger"
                  : "default"
              }
            >
              {pending === null ? null : (
                <>
                  <SummaryRow label={t("gold.orderNumber")}>
                    <BidiText>{phase.order.order_number}</BidiText>
                  </SummaryRow>
                  <SummaryRow label={t("gold.status")}>
                    {goldOrderStatusLabel(phase.order.status)}
                  </SummaryRow>
                  {pending.kind === "price" ? (
                    <>
                      <SummaryRow label={t("gold.weight")}>
                        <Weight unit={phase.order.weight_unit} value={phase.order.gold_weight} />
                      </SummaryRow>
                      <SummaryRow label={t("gold.purity")}>
                        <BidiText>{phase.order.gold_purity}</BidiText>
                      </SummaryRow>
                      <SummaryRow emphasis label={t("pricing.unitPrice")}>
                        <Amount unit="IRR" value={pending.input.unitPriceIrr} />
                      </SummaryRow>
                      <SummaryRow label={t("pricing.expectedAmount")}>
                        {phase.order.expected_amount_irr === null ? (
                          <span className="font-normal">{t("gold.notPricedYet")}</span>
                        ) : (
                          <Amount unit="IRR" value={phase.order.expected_amount_irr} />
                        )}
                      </SummaryRow>
                      <SummaryRow label={t("adminUi.note")} wide>
                        <span className="whitespace-pre-line font-normal">
                          {pending.input.pricingNote ?? t("adminUi.notGiven")}
                        </span>
                      </SummaryRow>
                    </>
                  ) : (
                    <>
                      <SummaryRow label={t("dispatch.confirmedTotal")}>
                        <Amount unit="IRR" value={phase.order.final_amount_irr ?? 0} />
                      </SummaryRow>
                      <SummaryRow label={t("dispatch.expectedAmount")}>
                        {phase.order.expected_amount_irr === null ? (
                          <span className="font-normal">{t("gold.notPricedYet")}</span>
                        ) : (
                          <Amount unit="IRR" value={phase.order.expected_amount_irr} />
                        )}
                      </SummaryRow>
                    </>
                  )}
                  {pending.kind === "dispatch" ? (
                    <>
                      <SummaryRow emphasis label={t("dispatch.type")}>
                        {pending.input.dispatchType}
                      </SummaryRow>
                      <SummaryRow emphasis label={t("adminUi.dispatchWeight")}>
                        {pending.input.goldWeight ? (
                          <Weight unit={phase.order.weight_unit} value={pending.input.goldWeight} />
                        ) : (
                          <span className="font-normal">{t("adminUi.notGiven")}</span>
                        )}
                      </SummaryRow>
                      <SummaryRow label={t("adminUi.recipient")}>
                        {pending.input.recipientName ?? (
                          <span className="font-normal">{t("adminUi.notGiven")}</span>
                        )}
                      </SummaryRow>
                      {pending.input.guardOverrideReason ? (
                        <SummaryRow label={t("adminUi.overrideReason")} wide>
                          <span className="whitespace-pre-line text-danger">
                            {pending.input.guardOverrideReason}
                          </span>
                        </SummaryRow>
                      ) : null}
                    </>
                  ) : null}
                  {pending.kind === "close" ? (
                    <SummaryRow label={t("adminUi.closureNote")} wide>
                      <span className="whitespace-pre-line font-normal">
                        {pending.closureNote ?? t("adminUi.notGiven")}
                      </span>
                    </SummaryRow>
                  ) : null}
                </>
              )}
            </ConfirmDialog>
          </>
        ) : null}
      </section>
    </AdminShell>
  );
}
