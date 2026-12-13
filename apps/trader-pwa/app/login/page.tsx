"use client";

import { t } from "@gold/localization";
import { LoginForm } from "@gold/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { AuthBrand } from "../../components/auth-brand";
import { PasswordInput } from "../../components/password-input";

import { login } from "../../src/auth";
import { forgetTraderSession } from "../../src/session";

/**
 * The trader login screen.
 *
 * A client component because it holds the password in React state for the
 * duration of one submit and nowhere else. Nothing is written to `localStorage`
 * or `sessionStorage` — the session arrives as a `__Host-` prefixed HTTP-only
 * cookie this code cannot read, which is ADR-001's decision and what
 * `UI-STORE-001` checks.
 *
 * `router.refresh()` rather than a client-side redirect: the session is a cookie,
 * so the server can now answer as an authenticated caller, and asking it to
 * re-render is what makes that visible. A push to `/` with stale client state
 * would show the signed-out shell until something else happened to refetch.
 *
 * The footer has said "no account? apply to work with us" since it was written, and until
 * `/register` existed it was a sentence with nowhere to go. It is a link now — a prompt to
 * do something the interface offers no way to do is worse than no prompt, because the
 * reader concludes the page is broken rather than that the feature is missing.
 */
export default function TraderLoginPage() {
  const router = useRouter();

  return (
    <main className="trader-standalone-page trader-auth-page mx-auto w-full max-w-3xl" dir="rtl">
      <AuthBrand />
      <LoginForm
        className="trader-auth-form mx-auto w-full max-w-md"
        failureMessage={t("login.failure")}
        footer={
          <Link
            className="inline-flex min-h-12 w-full items-center justify-center rounded-control border border-default bg-panel px-4 py-3 text-center font-bold text-primary"
            href="/register"
          >
            {t("trader.login.registerPrompt")}
          </Link>
        }
        identifierHint={t("trader.login.identifierHint")}
        identifierInputMode="tel"
        identifierLabel={t("trader.login.identifier")}
        onSubmit={async (input) => {
          await login(input);
          // The tab remembered "anonymous" from the screens before this one.
          forgetTraderSession();
          router.refresh();
          router.replace("/");
        }}
        passwordLabel={t("login.password")}
        renderPasswordInput={(input) => <PasswordInput {...input} />}
        // Under the password field, where a person whose password was refused looks.
        // Recovery is centre-assisted (no SMS provider): it starts a request that staff answer
        // by calling the registered number back.
        passwordAside={
          <Link
            className="inline-flex min-h-11 items-center text-sm font-bold text-accent underline-offset-4 hover:underline"
            href="/forgot-password"
          >
            {t("trader.recovery.forgotLink")}
          </Link>
        }
        submitLabel={t("login.submit")}
        submittingLabel={t("login.submitting")}
        title={t("trader.login.title")}
      />
    </main>
  );
}
