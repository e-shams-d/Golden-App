"use client";

import { t } from "@gold/localization";
import { StateView } from "@gold/ui";
import { useState } from "react";

import { TraderShell } from "../../components/trader-shell";
import { changeOwnPassword } from "../../src/password";

/**
 * Changing your own password.
 *
 * M11 Screens, slice 10 — the surface slice 8's gate recorded as missing. Somebody signing in for
 * the first time had no way to replace the password they were given.
 *
 * **The confirmation field is checked here and nowhere else**, and that is the one piece of
 * validation this screen owns: the server has no second field to compare against, so a typo in a
 * new password would lock somebody out of an account they had just changed. Everything else — the
 * old password being right, the new one being acceptable — is the server's, and the screen reports
 * what it says rather than predicting it.
 *
 * **A wrong current password is named as such.** The route answers 403 for that specific case, and
 * telling somebody their *new* password was rejected when what failed was the old one is the kind
 * of message that costs a support call.
 */

type Phase = { readonly kind: "idle" } | { readonly kind: "done" };

export default function TraderPasswordPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const submit = async () => {
    setPhase({ kind: "idle" });
    setNotice(null);
    if (next !== again) {
      // The one check this screen owns: the server has no second field to compare against, so a
      // typo here would lock somebody out of the account they had just changed.
      setNotice(t("password.mismatch"));
      return;
    }
    setBusy(true);
    try {
      await changeOwnPassword(current, next);
      setCurrent("");
      setNext("");
      setAgain("");
      setPhase({ kind: "done" });
    } catch (error) {
      const status = (error as { status?: number }).status;
      setNotice(status === 403 ? t("password.wrongCurrent") : t("password.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <TraderShell>
      <section
        aria-labelledby="password-heading"
        className="mx-auto max-w-2xl rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-raised)] sm:p-6"
      >
        <h1 className="text-3xl font-black" id="password-heading">
          {t("password.title")}
        </h1>
        <p className="mt-3 leading-8 text-[var(--ink-600)]">{t("password.explains")}</p>

        {phase.kind === "done" ? (
          <div className="mt-6">
            <StateView
              description={t("password.doneDescription")}
              headingLevel={2}
              kind="success"
              title={t("password.doneTitle")}
            />
          </div>
        ) : null}

        <form
          className="mt-6 flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label className="flex flex-col gap-2">
            <span className="font-bold">{t("password.current")}</span>
            <input
              aria-describedby={notice !== null ? "password-notice" : undefined}
              autoComplete="current-password"
              className="w-full rounded-xl border border-[var(--border)] bg-white px-4 py-3"
              dir="ltr"
              disabled={busy}
              onChange={(event) => setCurrent(event.target.value)}
              required
              type="password"
              value={current}
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="font-bold">{t("password.next")}</span>
            <input
              aria-describedby={notice !== null ? "password-notice" : undefined}
              autoComplete="new-password"
              className="w-full rounded-xl border border-[var(--border)] bg-white px-4 py-3"
              dir="ltr"
              disabled={busy}
              onChange={(event) => setNext(event.target.value)}
              required
              type="password"
              value={next}
            />
          </label>

          <label className="flex flex-col gap-2">
            <span className="font-bold">{t("password.again")}</span>
            <input
              aria-describedby={notice !== null ? "password-notice" : undefined}
              autoComplete="new-password"
              className="w-full rounded-xl border border-[var(--border)] bg-white px-4 py-3"
              dir="ltr"
              disabled={busy}
              onChange={(event) => setAgain(event.target.value)}
              required
              type="password"
              value={again}
            />
          </label>

          {notice !== null ? (
            <p
              aria-live="assertive"
              className="rounded-xl border border-[var(--danger-500)] bg-[var(--danger-50)] p-4 text-sm leading-7 text-[var(--danger-700)]"
              id="password-notice"
              role="alert"
            >
              {notice}
            </p>
          ) : null}

          <button
            aria-busy={busy}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--ink-950)] px-6 py-3 font-bold text-white disabled:opacity-60 sm:w-fit"
            disabled={busy}
            type="submit"
          >
            {busy ? t("password.working") : t("password.submit")}
          </button>
        </form>
      </section>
    </TraderShell>
  );
}
