"use client";

import { ApiError } from "@gold/api-client";
import { t } from "@gold/localization";
import { StateView } from "@gold/ui";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { AuthBrand } from "../../components/auth-brand";
import { CentrePhone } from "../../components/centre-phone";
import { PasswordInput } from "../../components/password-input";
import { ProblemSummary } from "../../components/problem-summary";
import { normalisePhone } from "../../src/registration";
import { recoverTraderPassword } from "../../src/recovery";

/**
 * The last recovery step: the temporary password the centre read out, swapped for one only
 * the trader knows.
 *
 * **Outside the shell, and it must be.** An account the centre has reset is in
 * `recovery_required`, which refuses sign-in, so a screen behind a session could never be
 * reached by the person who needs it. Like `/login`, it renders nothing about anybody.
 *
 * **One refusal for three causes.** The server answers the same for a wrong number, a wrong
 * temporary password and an account nobody reset, so this screen names the things to check
 * rather than guessing which failed.
 *
 * **Success signs nobody in.** The response carries no session — a password somebody else
 * chose never becomes access on its own — so the screen says so and links to the sign-in.
 */

type Phase =
  | { readonly kind: "editing" }
  | { readonly kind: "submitting" }
  | { readonly kind: "failed"; readonly rateLimited: boolean }
  | { readonly kind: "done" };

type FieldName = "phone" | "temporary" | "next" | "again";
type Problems = Partial<Record<FieldName, string>>;

const EMPTY = { phone: "", temporary: "", next: "", again: "" };

function inspect(values: typeof EMPTY): Problems {
  const problems: Problems = {};
  const required = t("trader.recovery.requiredField");
  if (!values.phone.trim()) problems.phone = required;
  else if (normalisePhone(values.phone) === null) {
    problems.phone = t("trader.recovery.invalidPhone");
  }
  if (!values.temporary) problems.temporary = required;
  if (!values.next) problems.next = required;
  // The one check this screen owns: the server has no second field to compare against, and a
  // typo here would leave the person with no working password at all.
  if (values.next !== values.again) problems.again = t("trader.recovery.mismatch");
  return problems;
}

export default function TraderRecoverPasswordPage() {
  const phoneId = useId();
  const temporaryId = useId();
  const nextId = useId();
  const againId = useId();

  const [values, setValues] = useState(EMPTY);
  const [problems, setProblems] = useState<Problems>({});
  // Raised on each refused submit, so the summary takes the focus again.
  const [refusals, setRefusals] = useState(0);
  const [phase, setPhase] = useState<Phase>({ kind: "editing" });

  function set(field: FieldName, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase.kind === "submitting") return;

    const found = inspect(values);
    setProblems(found);
    if (Object.keys(found).length > 0) {
      setPhase({ kind: "editing" });
      setRefusals((count) => count + 1);
      return;
    }

    setPhase({ kind: "submitting" });
    try {
      await recoverTraderPassword(values.phone.trim(), values.temporary, values.next);
      // Cleared so a shared device keeps no password behind a finished screen.
      setValues(EMPTY);
      setPhase({ kind: "done" });
    } catch (error) {
      setValues((current) => ({ ...current, temporary: "", next: "", again: "" }));
      setPhase({ kind: "failed", rateLimited: error instanceof ApiError && error.status === 429 });
    }
  }

  if (phase.kind === "done") {
    return (
      <main className="trader-standalone-page mx-auto w-full max-w-3xl" dir="rtl">
        <StateView
          actions={
            <Link
              className="inline-flex min-h-12 items-center justify-center rounded-control bg-action px-4 py-3 font-bold text-inverse"
              href="/login"
            >
              {t("trader.recovery.goToLogin")}
            </Link>
          }
          description={t("trader.recovery.setDone")}
          kind="success"
          title={t("trader.recovery.setDoneTitle")}
        />
      </main>
    );
  }

  const submitting = phase.kind === "submitting";
  const fieldIds: Record<FieldName, string> = {
    phone: phoneId,
    temporary: temporaryId,
    next: nextId,
    again: againId,
  };
  const fieldLabels: Record<FieldName, string> = {
    phone: t("trader.recovery.phone"),
    temporary: t("trader.recovery.temporary"),
    next: t("trader.recovery.newPassword"),
    again: t("trader.recovery.repeatPassword"),
  };
  const listed = (["phone", "temporary", "next", "again"] as const).flatMap((field) => {
    const message = problems[field];
    return message ? [{ fieldId: fieldIds[field], label: fieldLabels[field], message }] : [];
  });
  /** The field's own objection, under it, and the ids that tie hint and objection to it. */
  const problemId = (field: FieldName) => `${fieldIds[field]}-problem`;
  const describedBy = (field: FieldName, hint?: string) =>
    [hint, problems[field] ? problemId(field) : undefined].filter(Boolean).join(" ") || undefined;
  const fieldProblem = (field: FieldName) =>
    problems[field] ? (
      <p className="mt-2 text-sm font-bold text-danger" id={problemId(field)}>
        {problems[field]}
      </p>
    ) : null;

  return (
    <main className="trader-standalone-page trader-auth-page mx-auto w-full max-w-3xl" dir="rtl">
      <AuthBrand />
      <form className="trader-auth-form mx-auto w-full max-w-md" noValidate onSubmit={handleSubmit}>
        <h1 className="text-2xl font-black">{t("trader.recovery.setTitle")}</h1>
        <p className="mt-2 leading-7 text-muted">{t("trader.recovery.setIntro")}</p>

        <ProblemSummary attempt={refusals} problems={listed} title={t("trader.recovery.problemsTitle")} />

        {phase.kind === "failed" ? (
          <p
            className="mt-6 rounded-card border border-danger bg-danger-subtle p-4 leading-7"
            role="alert"
          >
            {phase.rateLimited ? t("trader.recovery.rateLimited") : t("trader.recovery.refused")}
          </p>
        ) : null}

        <div className="mt-6">
          <label className="block font-bold" htmlFor={phoneId}>
            {t("trader.recovery.phone")}
          </label>
          <p className="mt-1 text-sm text-muted" id={`${phoneId}-hint`}>
            {t("trader.recovery.phoneHint")}
          </p>
          <input
            aria-describedby={describedBy("phone", `${phoneId}-hint`)}
            aria-invalid={problems.phone ? true : undefined}
            autoComplete="tel"
            className="mt-2 w-full rounded-control border border-default bg-panel px-4 py-3 text-base"
            dir="ltr"
            disabled={submitting}
            enterKeyHint="next"
            id={phoneId}
            inputMode="tel"
            name="phone_number"
            onChange={(event) => set("phone", event.target.value)}
            required
            type="text"
            value={values.phone}
          />
          {fieldProblem("phone")}
        </div>

        <div className="mt-6">
          <label className="block font-bold" htmlFor={temporaryId}>
            {t("trader.recovery.temporary")}
          </label>
          <p className="mt-1 text-sm text-muted" id={`${temporaryId}-hint`}>
            {t("trader.recovery.temporaryHint")}
          </p>
          {/* `current-password`: to a password manager this is the credential being replaced,
              and `new-password` would offer to save the temporary one. */}
          <PasswordInput
            aria-describedby={describedBy("temporary", `${temporaryId}-hint`)}
            aria-invalid={problems.temporary ? true : undefined}
            autoComplete="current-password"
            className="mt-2"
            disabled={submitting}
            enterKeyHint="next"
            id={temporaryId}
            name="current_password"
            onChange={(event) => set("temporary", event.target.value)}
            required
            value={values.temporary}
          />
          {fieldProblem("temporary")}
        </div>

        <div className="mt-6">
          <label className="block font-bold" htmlFor={nextId}>
            {t("trader.recovery.newPassword")}
          </label>
          <PasswordInput
            aria-describedby={describedBy("next")}
            aria-invalid={problems.next ? true : undefined}
            autoComplete="new-password"
            className="mt-2"
            disabled={submitting}
            enterKeyHint="next"
            id={nextId}
            name="new_password"
            onChange={(event) => set("next", event.target.value)}
            required
            value={values.next}
          />
          {fieldProblem("next")}
        </div>

        <div className="mt-6">
          <label className="block font-bold" htmlFor={againId}>
            {t("trader.recovery.repeatPassword")}
          </label>
          <PasswordInput
            aria-describedby={describedBy("again")}
            aria-invalid={problems.again ? true : undefined}
            autoComplete="new-password"
            className="mt-2"
            disabled={submitting}
            enterKeyHint="send"
            id={againId}
            name="new_password_again"
            onChange={(event) => set("again", event.target.value)}
            required
            value={values.again}
          />
          {fieldProblem("again")}
        </div>

        <button
          aria-busy={submitting}
          className="mt-8 inline-flex min-h-12 w-full items-center justify-center rounded-control bg-action px-4 py-3 font-bold text-inverse disabled:opacity-60"
          disabled={submitting}
          type="submit"
        >
          {submitting ? t("trader.recovery.setSubmitting") : t("trader.recovery.setSubmit")}
        </button>

        <CentrePhone />

        <p className="mt-6 text-muted">
          <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href="/login">
            {t("trader.recovery.backToLogin")}
          </Link>
        </p>
      </form>
    </main>
  );
}
