"use client";

import {
  goldOrderStatusLabel,
  goldWeightUnitLabel,
  normalizeDigits,
  t,
  toGroupedPersianDigits,
} from "@gold/localization";
import { BidiText, StateView } from "@gold/ui";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { SegmentedChoice } from "../../components/segmented-choice";
import { ListSkeleton } from "../../components/list-skeleton";
import { CreateDisclosure } from "../../components/create-disclosure";
import { TraderShell } from "../../components/trader-shell";
import { createOrder, listOrders, type GoldOrder } from "../../src/gold-orders";

/**
 * The trader's gold orders, and the form that files a new one.
 * §9.12 (`15_Agent_Implementation_Plan.md:1287`), §17.1 (`:1931`).
 *
 * M11 Screens, slice 5. M10 built this aggregate and no trader has ever created an order.
 *
 * **The list and the form on one screen**, rather than a separate `/new` route as payment requests
 * have. The difference is the form: a payment request needs a beneficiary chosen from a list and a
 * revision history to sit beside, where a gold order is four fields and no prior state. A second
 * route would be a page whose only content is a form somebody already has room for.
 *
 * **No amount anywhere on this screen.** The trader states what gold they want; the centre decides
 * what it costs. `expected_amount_irr` is rendered on the detail screen once a price exists, and
 * the absence here is the honest shape of §17.2: pricing is not the trader's to enter.
 */

type Phase =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly orders: readonly GoldOrder[] }
  | { readonly kind: "failed" };

type Feedback = Readonly<{
  kind: "success" | "warning" | "error";
  message: string;
}>;

// **`MITHQAL`, not `KILOGRAM`.** `db/models/gold_sale.py:106` approves `GRAM` and
// `MITHQAL` and nothing else, and the comment above it records why: mithqal is the
// traditional Iranian measure gold is quoted in, and an early draft of that list invented
// `KILOGRAM` and left mithqal out. The backend found that and corrected it. This list kept
// the draft, so the form offered a unit the server refuses — and omitted the one most of
// this market actually trades in, which is the half that cost a trader an order rather
// than an error message.
//
// `tests/backend/test_weight_units_agree.py` compares the two lists, because writing an
// enumeration in two languages is what let half of one fix land.
//
// The machine values stay on the wire; `goldWeightUnitLabel` names them in Persian at the
// boundary, so a trader never reads `MITHQAL` as a code.
const UNITS = ["GRAM", "MITHQAL"] as const;

export default function TraderGoldOrdersPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Feedback | null>(null);

  const [goldType, setGoldType] = useState("");
  const [weight, setWeight] = useState("");
  const [unit, setUnit] = useState<(typeof UNITS)[number]>(UNITS[0]);
  const [purity, setPurity] = useState("");

  const load = useCallback(async (signal?: AbortSignal): Promise<Phase> => {
    return { kind: "ready", orders: await listOrders(signal) };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((next) => setPhase(next))
      .catch(() => {
        if (!controller.signal.aborted) setPhase({ kind: "failed" });
      });
    return () => controller.abort();
  }, [load]);

  const file = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await createOrder({
        goldType,
        // The string as typed. Parsing it to a number here would round a weight the person
        // entered to three decimal places, which is the thing the string type exists to prevent.
        goldWeight: normalizeDigits(weight),
        weightUnit: unit,
        goldPurity: normalizeDigits(purity),
      });
    } catch {
      setNotice({ kind: "error", message: t("gold.createFailed") });
      setBusy(false);
      return;
    }

    setGoldType("");
    setWeight("");
    setPurity("");
    setNotice({ kind: "success", message: t("gold.created") });
    try {
      setPhase(await load());
    } catch {
      // The create already committed. Calling this a create failure would invite a duplicate.
      setNotice({ kind: "warning", message: t("gold.createdRefreshFailed") });
      setPhase({ kind: "failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <TraderShell>
      <section
        aria-labelledby="gold-heading"
        className="trader-page"
      >
        <h1 className="text-3xl font-black" id="gold-heading">
          {t("gold.listTitle")}
        </h1>
        <p className="mt-3 leading-8 text-muted">{t("gold.listDescription")}</p>

        <CreateDisclosure
          forceOpen={phase.kind === "ready" && phase.orders.length === 0}
          label={t("gold.newOrderToggle")}
        >
          <form
            aria-labelledby="new-order-heading"
            className="rounded-card border border-default bg-raised p-4 sm:p-5"
            onSubmit={(event) => {
              event.preventDefault();
              void file();
            }}
          >
            <h2 className="text-xl font-black" id="new-order-heading">
              {t("gold.createTitle")}
            </h2>
            <p className="mt-2 text-sm leading-7 text-muted">
              {t("gold.createExplains")}
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {/* `htmlFor`, not a wrapping label, where a hint sits between the two: wrapped,
                  the hint became part of the field's name and was then read again as its
                  description. */}
              <div className="flex flex-col gap-2">
                <label className="font-bold" htmlFor="gold-type">
                  {t("gold.type")}
                </label>
                <span className="text-sm text-muted" id="gold-type-hint">
                  {t("gold.typeHint")}
                </span>
                <input
                  aria-describedby="gold-type-hint"
                  className="w-full rounded-control border border-default bg-panel px-4 py-3"
                  disabled={busy}
                  id="gold-type"
                  onChange={(event) => setGoldType(event.target.value)}
                  required
                  value={goldType}
                />
              </div>

              <label className="flex flex-col gap-2">
                <span className="font-bold">{t("gold.purity")}</span>
                <input
                  className="w-full rounded-control border border-default bg-panel px-4 py-3"
                  dir="ltr"
                  disabled={busy}
                  inputMode="decimal"
                  onChange={(event) => setPurity(event.target.value)}
                  required
                  value={purity}
                />
              </label>

              <div className="flex flex-col gap-2">
                <label className="font-bold" htmlFor="gold-weight">
                  {t("gold.weight")}
                </label>
                <span className="text-sm text-muted" id="gold-weight-hint">
                  {t("gold.weightHint")}
                </span>
                <input
                  aria-describedby="gold-weight-hint"
                  className="w-full rounded-control border border-default bg-panel px-4 py-3"
                  dir="ltr"
                  disabled={busy}
                  id="gold-weight"
                  inputMode="decimal"
                  onChange={(event) => setWeight(event.target.value)}
                  required
                  value={weight}
                />
              </div>

              <div className="self-end">
                <SegmentedChoice
                  disabled={busy}
                  legend={t("gold.unit")}
                  name="weight-unit"
                  onChange={setUnit}
                  options={UNITS.map((value) => ({ value, label: goldWeightUnitLabel(value) }))}
                  value={unit}
                />
              </div>
            </div>

            {notice !== null ? (
              <p
                aria-live={notice.kind === "error" ? "assertive" : "polite"}
                className={`mt-4 rounded-card border p-4 text-sm leading-7 ${
                  notice.kind === "error"
                    ? "border-danger bg-danger-subtle text-danger"
                    : notice.kind === "warning"
                      ? "border-warning bg-accent-subtle text-warning"
                      : "border-success bg-panel text-success"
                }`}
                role={notice.kind === "error" ? "alert" : "status"}
              >
                {notice.message}
              </p>
            ) : null}

            <button
              aria-busy={busy}
              className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-control bg-accent px-6 py-3 font-bold text-inverse disabled:opacity-60 sm:w-fit"
              disabled={busy}
              type="submit"
            >
              {busy ? t("gold.creating") : t("gold.create")}
            </button>
          </form>
        </CreateDisclosure>

        <div className="mt-8">
          <h2 className="text-xl font-black">{t("gold.ordersHeading")}</h2>
          <div className="mt-4">
        {phase.kind === "loading" ? (
          <ListSkeleton label={t("state.loading.title")} />
        ) : null}

        {phase.kind === "failed" ? (
          <StateView
            description={t("gold.failed")}
            headingLevel={2}
            kind="error"
            title={t("gold.failedTitle")}
          />
        ) : null}

        {phase.kind === "ready" ? (
          phase.orders.length === 0 ? (
            <StateView
              description={t("gold.listEmptyDescription")}
              headingLevel={2}
              kind="empty"
              title={t("gold.listEmptyTitle")}
            />
          ) : (
            <>
              <ul className="space-y-3 sm:hidden">
                {phase.orders.map((order) => (
                  <li
                    className="rounded-card border border-default bg-raised p-4"
                    data-status={order.status}
                    key={order.id}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm text-muted">{t("gold.orderNumber")}</p>
                        <p className="mt-1 whitespace-nowrap font-black">
                          <BidiText>{order.order_number}</BidiText>
                        </p>
                      </div>
                      <span className="rounded-full bg-accent-subtle px-3 py-1 text-xs font-bold">
                        {goldOrderStatusLabel(order.status)}
                      </span>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-muted">{t("gold.weight")}</dt>
                        {/* No `dir="ltr"` around a number and its Persian unit: in a left-to-right
                            box the unit lands on the number's right and the pair reads "گرم ۱۲".
                            Persian digits keep their own order inside right-to-left text. */}
                        <dd className="mt-1 font-bold">
                          {toGroupedPersianDigits(order.gold_weight)} {goldWeightUnitLabel(order.weight_unit)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">{t("gold.expectedAmount")}</dt>
                        <dd className="mt-1 font-bold">
                          {order.expected_amount_irr === null
                            ? t("gold.notPricedYet")
                            : toGroupedPersianDigits(order.expected_amount_irr)}
                        </dd>
                      </div>
                    </dl>
                    <Link
                      className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-control border border-accent-strong px-4 font-bold text-accent"
                      href={`/gold-orders/${order.id}`}
                    >
                      {t("gold.open")}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-start text-sm">
                <thead>
                  <tr className="border-b border-default text-muted">
                    <th className="p-3 text-start" scope="col">{t("gold.orderNumber")}</th>
                    <th className="p-3 text-start" scope="col">{t("gold.status")}</th>
                    <th className="p-3 text-start" scope="col">{t("gold.weight")}</th>
                    <th className="p-3 text-start" scope="col">{t("gold.expectedAmount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {phase.orders.map((order) => (
                    <tr className="border-b border-default" data-status={order.status} key={order.id}>
                      <td className="p-3 font-bold">
                        <Link className="underline" href={`/gold-orders/${order.id}`}>
                          <BidiText>{order.order_number}</BidiText>
                        </Link>
                      </td>
                      <td className="p-3">
                        {goldOrderStatusLabel(order.status)}
                      </td>
                      <td className="p-3">
                        {/* The weight as the server holds it — a string, grouped for reading but
                            never parsed or rounded (`toGroupedPersianDigits`). Only
                            the number is isolated: the unit inside the isolate would read
                            backwards (see the card above). */}
                        <BidiText>{toGroupedPersianDigits(order.gold_weight)}</BidiText>{" "}
                        {goldWeightUnitLabel(order.weight_unit)}
                      </td>
                      <td className="p-3">
                        {/* `null` is "not yet priced", which is not zero. Rendering 0 would tell a
                            trader the centre had quoted them nothing. */}
                        {order.expected_amount_irr === null ? (
                          <span>{t("gold.notPricedYet")}</span>
                        ) : (
                          <BidiText>{toGroupedPersianDigits(order.expected_amount_irr)}</BidiText>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )
        ) : null}
          </div>
        </div>
      </section>
    </TraderShell>
  );
}
