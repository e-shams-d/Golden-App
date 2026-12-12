"use client";

import { t } from "@gold/localization";
import { LoginForm } from "@gold/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { PasswordInput } from "../../components/ui/password-input";
import { login } from "../../src/auth";

/**
 * The internal login screen.
 *
 * The same component as the trader screen with different strings and a different
 * submit handler — and crucially not a different *branch*, because a shared handler
 * that chose a route would put both routes in both bundles. See `src/auth.ts`.
 *
 * There is no registration link here. Internal accounts are created by an
 * administrator (`05_API_Specification.md:868`), so a self-service path would
 * offer something that does not exist.
 *
 * **M0 slice F puts the recovery link here and not in `LoginForm`**, which the trader screen also
 * renders. `POST /auth/admin/recover-password` is internal; a link inside the shared component
 * would put an admin path in the trader bundle — `UI-ISO-001` — and would offer a trader a flow
 * that does not exist for them.
 *
 * It belongs on *this* page because `recovery_required` refuses authentication: somebody just
 * handed a temporary password arrives here and finds nothing else to try. A recovery page nothing
 * linked to would be reachable only by typing a URL, which is the defect `UI-REQ-004` refuses.
 */
export default function AdminLoginPage() {
  const router = useRouter();

  return (
    // One column the width of the card, so the brand, the form and the recovery link share an
    // edge. The link used to sit under a wider container and started well outside the card.
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10" dir="rtl">
      {/* Whose door this is, before what to type into it: the same mark as the trader app's
          sign-in, with the console's own name and a line saying it is for the centre's staff. */}
      <div className="mb-6 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- a 48px static mark from public/, nothing for next/image to optimise */}
        <img alt="" className="size-12 rounded-card" height={48} src="/icons/app-icon.svg" width={48} />
        <div>
          <p className="text-lg font-black">{t("admin.appName")}</p>
          <p className="text-sm text-muted">{t("adminUi.signInTagline")}</p>
        </div>
      </div>
      <LoginForm
        className="w-full rounded-card border border-default bg-panel p-6 shadow-raised sm:p-8"
        failureMessage={t("login.failure")}
        identifierHint={t("admin.login.identifierHint")}
        identifierLabel={t("admin.login.identifier")}
        onSubmit={async (input) => {
          await login(input);
          router.refresh();
          router.replace("/");
        }}
        passwordLabel={t("login.password")}
        renderPasswordInput={({ className, ...input }) => (
          <PasswordInput {...input} className={className} size="large" />
        )}
        submitLabel={t("login.submit")}
        submittingLabel={t("login.submitting")}
        title={t("admin.login.title")}
      />
      <p className="mt-4 text-sm">
        <Link className="font-bold text-accent underline" href="/recover-password">
          {t("recover.fromLogin")}
        </Link>
      </p>
    </main>
  );
}
