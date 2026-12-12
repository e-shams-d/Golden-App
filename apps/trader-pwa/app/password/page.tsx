"use client";

import { t } from "@gold/localization";
import { StateView } from "@gold/ui";
import { useId, useState } from "react";

import { PasswordInput } from "../../components/password-input";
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
  // Labelled with `htmlFor`, not by wrapping: a wrapping label also takes in the show/hide
  // button's words, and each field's name then ended with «نمایش گذرواژه».
  const currentId = useId();
  const nextId = useId();
  const againId = useId();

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
        className="trader-page sm:mx-auto sm:max-w-2xl"
      >
        <h1 className="text-3xl font-black" id="password-heading">
          {t("password.title")}
        </h1>
        <p className="mt-3 leading-8 text-muted">{t("password.explains")}</p>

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
          <div className="flex flex-col gap-2">
            <label className="font-bold" htmlFor={currentId}>
              {t("password.current")}
            </label>
            <PasswordInput
              aria-describedby={notice !== null ? "password-notice" : undefined}
              autoComplete="current-password"
              disabled={busy}
              id={currentId}
              onChange={(event) => setCurrent(event.target.value)}
              required
              value={current}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="font-bold" htmlFor={nextId}>
              {t("password.next")}
            </label>
            <PasswordInput
              aria-describedby={notice !== null ? "password-notice" : undefined}
              autoComplete="new-password"
              disabled={busy}
              id={nextId}
              onChange={(event) => setNext(event.target.value)}
              required
              value={next}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="font-bold" htmlFor={againId}>
              {t("password.again")}
            </label>
            <PasswordInput
              aria-describedby={notice !== null ? "password-notice" : undefined}
              autoComplete="new-password"
              disabled={busy}
              id={againId}
              onChange={(event) => setAgain(event.target.value)}
              required
              value={again}
            />
          </div>

          {notice !== null ? (
            <p
              aria-live="assertive"
              className="rounded-card border border-danger bg-danger-subtle p-4 text-sm leading-7 text-danger"
              id="password-notice"
              role="alert"
            >
              {notice}
            </p>
          ) : null}

          <button
            aria-busy={busy}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-control bg-action px-6 py-3 font-bold text-inverse disabled:opacity-60 sm:w-fit"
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
