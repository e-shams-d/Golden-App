"use client";

import { compactIban, normalizeDigits, t, toGroupedPersianDigits } from "@gold/localization";
import { StateView } from "@gold/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { SegmentedChoice } from "../../../components/segmented-choice";
import { BackLink } from "../../../components/back-link";
import { TraderShell } from "../../../components/trader-shell";
import {
  createDraft,
  listBeneficiaries,
  type AmountUnit,
  type Beneficiary,
} from "../../../src/payment-requests";

/**
 * Opening a draft: which beneficiary, how much, and in which unit.
 *
 * **The unit is a choice, never an assumption, and the browser does no arithmetic.**
 * `15_Agent_Implementation_Plan.md:802` makes the server authoritative for the conversion,
 * so this screen sends the digits as typed together with the chosen unit and renders whatever
 * comes back. A field that quietly meant TOMAN, or a helper that multiplied by ten to "show
 * the real amount", would be a second implementation of the conversion — and the first time
 * the two disagreed a goldsmith would have authorised an amount they never typed.
 *
 * There is deliberately no live "= X ریال" preview for the same reason. It would be the
 * conversion, in the browser, wearing a label that says it is only a hint.
 *
 * **Persian digits are accepted and normalised, not rejected.** A goldsmith typing on a
 * Persian keyboard produces ۱۲۳, and `normalizeDigits` is what M3 built for exactly this.
 * Refusing their own numerals would be the application telling them to type like a machine.
 */

type Phase =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly beneficiaries: readonly Beneficiary[] }
  | { readonly kind: "failed" };

const ACTIVE = "active";

export default function NewTraderRequestPage() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [beneficiaryId, setBeneficiaryId] = useState("");
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState<AmountUnit>("TOMAN");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    listBeneficiaries(controller.signal)
      .then((all) => {
        const usable = all.filter((one) => one.status === ACTIVE);
        setPhase({ kind: "ready", beneficiaries: usable });
        // Preselect only when there is no choice to make. Preselecting the first of several
        // would put a destination on the form that nobody picked.
        if (usable.length === 1) setBeneficiaryId(usable[0]!.id);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPhase({ kind: "failed" });
      });
    return () => controller.abort();
  }, []);

  // What the trader typed, with Persian digits folded; the readback below and the check in
  // `save` read the same value.
  const typedAmount = normalizeDigits(value.trim());
  const typedIsDigits = /^\d+$/u.test(typedAmount);

  const save = async () => {
    setNotice(undefined);
    const digits = normalizeDigits(value).trim();
    if (!digits) {
      setNotice(t("trader.newRequest.amountRequired"));
      return;
    }
    if (!/^\d+$/u.test(digits)) {
      setNotice(t("money.digitsOnly"));
      return;
    }

    setBusy(true);
    try {
      const created = await createDraft({
        beneficiaryId,
        // Sent as typed, in the unit chosen. No conversion here, by design.
        value: digits,
        unit,
        description: description.trim() || null,
      });
      router.push(`/requests/${created.request.id}`);
    } catch {
      setNotice(t("trader.newRequest.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <TraderShell>
      <section className="trader-page">
        <BackLink href="/requests" label={t("trader.request.backToList")} />
        <h1 className="text-3xl font-black">{t("trader.newRequest.title")}</h1>
        <p className="mt-3 max-w-3xl leading-8 text-muted">
          {t("trader.newRequest.description")}
        </p>

        {notice ? (
          <p
            className="mt-4 rounded-card border border-danger bg-danger-subtle p-4 leading-7 text-danger"
            role="alert"
          >
            {notice}
          </p>
        ) : null}

        {phase.kind === "loading" ? (
          <StateView
            headingLevel={2}
            description={t("trader.requests.loading")}
            kind="loading"
            title={t("trader.requests.loading")}
          />
        ) : null}

        {phase.kind === "failed" ? (
          <StateView
            headingLevel={2}
            description={t("trader.beneficiaries.failed")}
            kind="error"
            title={t("trader.beneficiaries.failedTitle")}
          />
        ) : null}

        {phase.kind === "ready" && phase.beneficiaries.length === 0 ? (
          <StateView
            headingLevel={2}
            actions={
              <Link
                className="inline-flex min-h-11 items-center rounded-control bg-accent px-4 py-2 font-bold text-inverse"
                href="/beneficiaries"
              >
                {t("trader.newRequest.addBeneficiary")}
              </Link>
            }
            description={t("trader.newRequest.needsBeneficiary")}
            kind="empty"
            title={t("trader.beneficiaries.emptyTitle")}
          />
        ) : null}

        {phase.kind === "ready" && phase.beneficiaries.length > 0 ? (
          <form
            className="mt-6 flex max-w-2xl flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <label className="flex flex-col gap-2">
              <span className="font-bold">{t("trader.newRequest.beneficiary")}</span>
              <select
                className="w-full rounded-control border border-default bg-panel px-4 py-3"
                disabled={busy}
                onChange={(event) => setBeneficiaryId(event.target.value)}
                required
                value={beneficiaryId}
              >
                <option value="">—</option>
                {phase.beneficiaries.map((one) => (
                  <option key={one.id} value={one.id}>
                    {/* The IBAN as typed may hold Persian digits or a trailing space; its
                        last four are read from the folded form. */}
                    {one.full_name} — •••• {compactIban(one.iban).slice(-4)}
                  </option>
                ))}
              </select>
              <span className="text-sm text-muted">
                {t("trader.newRequest.beneficiaryHint")}
              </span>
            </label>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <label className="flex min-w-0 flex-col gap-2">
                <span className="font-bold">{t("trader.newRequest.amount")}</span>
                {/* `inputMode="numeric"` rather than `type="number"`: a number input
                    rejects Persian digits outright, and these amounts are longer than a
                    float can carry without rounding. The value stays a string all the way
                    to the wire. */}
                <input
                  aria-describedby="new-request-amount-readback"
                  aria-invalid={typedAmount !== "" && !typedIsDigits}
                  className="w-full rounded-control border border-default bg-panel px-4 py-3"
                  dir="ltr"
                  disabled={busy}
                  inputMode="numeric"
                  onChange={(event) => setValue(event.target.value)}
                  required
                  type="text"
                  value={value}
                />
              </label>

              <SegmentedChoice
                disabled={busy}
                legend={t("trader.newRequest.unit")}
                name="amount-unit"
                onChange={setUnit}
                options={[
                  { value: "TOMAN", label: t("money.unit.TOMAN") },
                  { value: "IRR", label: t("money.unit.IRR") },
                ]}
                value={unit}
              />
            </div>
            {/* The typed amount read back with its thousands grouped, in the unit the trader
                chose. A ten-digit number typed into a phone is where a zero goes missing, and
                this is the last look before the draft exists. **The same value in the same
                unit, never a conversion**: no "= X ریال" here (`no-money-arithmetic.test.ts`). */}
            <p
              aria-live="polite"
              className={`-mt-2 min-h-6 text-sm ${typedAmount !== "" && !typedIsDigits ? "font-bold text-danger" : "text-muted"}`}
              id="new-request-amount-readback"
            >
              {typedIsDigits ? (
                <>
                  {t("trader.newRequest.amountReadback")}{" "}
                  <span className="font-bold text-primary">
                    {toGroupedPersianDigits(typedAmount)}{" "}
                    {unit === "TOMAN" ? t("money.unit.TOMAN") : t("money.unit.IRR")}
                  </span>
                </>
              ) : typedAmount !== "" ? (
                // A comma or a dot typed as a thousands separator: said here, as it is typed,
                // rather than after the form is sent.
                t("money.digitsOnly")
              ) : null}
            </p>

            <label className="flex flex-col gap-2">
              <span className="font-bold">{t("trader.newRequest.note")}</span>
              <textarea
                className="w-full rounded-control border border-default bg-panel px-4 py-3"
                disabled={busy}
                onChange={(event) => setDescription(event.target.value)}
                rows={3}
                value={description}
              />
            </label>

            <div>
              <button
                aria-busy={busy}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-control bg-accent px-6 py-3 font-bold text-inverse disabled:opacity-60 sm:w-fit"
                disabled={busy || !beneficiaryId}
                type="submit"
              >
                {busy ? t("trader.newRequest.working") : t("trader.newRequest.submit")}
              </button>
            </div>
          </form>
        ) : null}
      </section>
    </TraderShell>
  );
}
