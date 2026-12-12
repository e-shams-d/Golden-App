"use client";

import { ApiError } from "@gold/api-client";
import { t } from "@gold/localization";
import { StateView } from "@gold/ui";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { AuthBrand } from "../../components/auth-brand";
import { CentrePhone } from "../../components/centre-phone";
import { normalisePhone } from "../../src/registration";
import { requestPasswordRecovery } from "../../src/recovery";

/**
 * "I forgot my password": the first of the three recovery steps.
 *
 * **Asking changes nothing.** The request only puts the person in the centre's queue. A staff
 * member then calls the number on record — never one offered here — and, once satisfied it is
 * the owner, reads out a temporary password. So somebody typing another trader's number
 * produces a phone call to that trader, not access.
 *
 * **The confirmation is conditional, and that is the design.** The server answers the same for
 * a registered number and an unknown one, so a membership oracle cannot be built from this
 * screen. "The centre will call you" would be a promise this screen cannot know it can keep;
 * "if this number is registered, the centre will call" is true either way.
 *
 * **The number's shape is checked here** for `/register`'s reason: the server folds a malformed
 * number into the same acceptance, so without this a typo would produce a confident "received"
 * for a request nobody will ever see.
 */

type Phase =
  | { readonly kind: "editing"; readonly problem?: string }
  | { readonly kind: "submitting" }
  | { readonly kind: "failed"; readonly rateLimited: boolean }
  | { readonly kind: "submitted" };

export default function ForgotPasswordPage() {
  const phoneId = useId();
  const [phone, setPhone] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "editing" });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase.kind === "submitting") return;

    if (!phone.trim()) {
      setPhase({ kind: "editing", problem: t("trader.recovery.requiredField") });
      return;
    }
    if (normalisePhone(phone) === null) {
      setPhase({ kind: "editing", problem: t("trader.recovery.invalidPhone") });
      return;
    }

    setPhase({ kind: "submitting" });
    try {
      await requestPasswordRecovery(phone.trim());
      setPhase({ kind: "submitted" });
    } catch (error) {
      setPhase({ kind: "failed", rateLimited: error instanceof ApiError && error.status === 429 });
    }
  }

  if (phase.kind === "submitted") {
    return (
      <main className="trader-standalone-page mx-auto w-full max-w-3xl" dir="rtl">
        <StateView
          actions={
            <Link
              className="inline-flex min-h-12 items-center justify-center rounded-control bg-action px-4 py-3 font-bold text-inverse"
              href="/recover-password"
            >
              {t("trader.recovery.haveTemporary")}
            </Link>
          }
          description={t("trader.recovery.requestDone")}
          kind="success"
          title={t("trader.recovery.requestDoneTitle")}
        />
        <div className="mx-auto w-full max-w-xl">
          <CentrePhone />
        </div>
      </main>
    );
  }

  const submitting = phase.kind === "submitting";
  const problem = phase.kind === "editing" ? phase.problem : undefined;
  const hintId = `${phoneId}-hint`;
  const problemId = `${phoneId}-problem`;

  return (
    <main className="trader-standalone-page trader-auth-page mx-auto w-full max-w-3xl" dir="rtl">
      <AuthBrand />
      <form className="trader-auth-form mx-auto w-full max-w-md" noValidate onSubmit={handleSubmit}>
        <h1 className="text-2xl font-black">{t("trader.recovery.requestTitle")}</h1>
        <p className="mt-2 leading-7 text-muted">{t("trader.recovery.requestIntro")}</p>

        {phase.kind === "failed" ? (
          <p
            className="mt-6 rounded-card border border-danger bg-danger-subtle p-4 leading-7"
            role="alert"
          >
            {phase.rateLimited
              ? t("trader.recovery.rateLimited")
              : t("trader.recovery.requestFailure")}
          </p>
        ) : null}

        <div className="mt-6">
          <label className="block font-bold" htmlFor={phoneId}>
            {t("trader.recovery.phone")}
          </label>
          <p className="mt-1 text-sm text-muted" id={hintId}>
            {t("trader.recovery.phoneHint")}
          </p>
          {/* Left-to-right inside the page, for `/register`'s reason: typing a phone number
              into a right-to-left field reads as the field being broken. */}
          <input
            aria-describedby={problem ? `${hintId} ${problemId}` : hintId}
            aria-invalid={problem ? true : undefined}
            autoComplete="tel"
            className="mt-2 w-full rounded-control border border-default bg-panel px-4 py-3 text-base"
            dir="ltr"
            disabled={submitting}
            enterKeyHint="send"
            id={phoneId}
            inputMode="tel"
            name="phone_number"
            onChange={(event) => setPhone(event.target.value)}
            required
            type="text"
            value={phone}
          />
          {problem ? (
            <p className="mt-2 text-sm font-bold text-danger" id={problemId} role="alert">
              {problem}
            </p>
          ) : null}
        </div>

        <button
          aria-busy={submitting}
          className="mt-8 inline-flex min-h-12 w-full items-center justify-center rounded-control bg-action px-4 py-3 font-bold text-inverse disabled:opacity-60"
          disabled={submitting}
          type="submit"
        >
          {submitting ? t("trader.recovery.requestSubmitting") : t("trader.recovery.requestSubmit")}
        </button>

        <CentrePhone />

        <div className="mt-6 grid gap-2 text-muted">
          <Link
            className="inline-flex min-h-11 items-center underline underline-offset-4"
            href="/recover-password"
          >
            {t("trader.recovery.haveTemporary")}
          </Link>
          <Link className="inline-flex min-h-11 items-center underline underline-offset-4" href="/login">
            {t("trader.recovery.backToLogin")}
          </Link>
        </div>
      </form>
    </main>
  );
}
