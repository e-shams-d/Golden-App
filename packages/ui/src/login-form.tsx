"use client";

/**
 * The login form, shared as presentation and nothing else.
 *
 * It takes an `onSubmit` and knows no route, no audience and no endpoint. That is
 * what lets both apps use it without either bundle learning the other's login
 * path — `UI-ISO-001` checks the built output, and a shared component holding a
 * URL would put both URLs in both bundles.
 *
 * **One failure message, always.** The backend answers a single
 * `UNAUTHENTICATED` for an unknown identifier, a wrong password, a suspended
 * account and a locked one (`12_Security_RBAC_Audit.md:403`). The form renders
 * one message to match. Distinguishing them here would undo the server's care on
 * the client, and the client has no more information anyway — anything more
 * specific would be invented.
 *
 * **The identifier field is `dir="ltr"` inside a right-to-left page.** A phone
 * number and a username are left-to-right sequences; typing `09123456789` into an
 * RTL input puts the caret and the digits in an order that looks wrong to the
 * person entering it, which reads as the field being broken.
 */

import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { useId, useState } from "react";

export type LoginFormProps = Readonly<{
  title: string;
  identifierLabel: string;
  identifierHint?: string;
  /** The on-screen keyboard for the identifier: "tel" where it is a phone number, so a
   * phone opens the digit pad instead of the full keyboard. Left out, the text keyboard. */
  identifierInputMode?: "text" | "tel" | "email";
  passwordLabel: string;
  submitLabel: string;
  submittingLabel: string;
  failureMessage: string;
  onSubmit: (input: { identifier: string; password: string }) => Promise<void>;
  footer?: ReactNode;
  /** Replaces the form's own card classes, for an app whose phone layout is not a card. */
  className?: string;
  /** Renders the password field in place of the plain input, for an app with its own
   * show/hide control. It receives every attribute the plain input would have had. */
  renderPasswordInput?: (input: PasswordFieldProps) => ReactNode;
  /** Shown right under the password field, where sign-in screens put "forgot password":
   * a person whose password was refused looks there, not under the button. */
  passwordAside?: ReactNode;
}>;

export type PasswordFieldProps = Readonly<{
  "aria-describedby": string | undefined;
  autoComplete: string;
  className: string;
  enterKeyHint: "go";
  id: string;
  name: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  required: true;
  value: string;
}>;

const CARD = "mx-auto w-full max-w-md rounded-card border border-default bg-panel p-6 shadow-raised sm:p-8";

export function LoginForm({
  title,
  identifierLabel,
  identifierHint,
  identifierInputMode,
  passwordLabel,
  submitLabel,
  submittingLabel,
  failureMessage,
  onSubmit,
  footer,
  className = CARD,
  renderPasswordInput,
  passwordAside,
}: LoginFormProps) {
  const identifierId = useId();
  const passwordId = useId();
  const errorId = useId();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "submitting" | "failed">("idle");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "submitting") return;
    setState("submitting");
    try {
      await onSubmit({ identifier, password });
    } catch {
      // Every reason renders the same. The password is cleared and the
      // identifier kept: retyping a long phone number after a typo in the
      // password is the most common way a real user meets this screen.
      setPassword("");
      setState("failed");
    }
  }

  const submitting = state === "submitting";

  return (
    <form
      className={className}
      noValidate
      onSubmit={handleSubmit}
    >
      <h1 className="text-2xl font-black">{title}</h1>

      {state === "failed" ? (
        <p
          className="mt-4 rounded-card border border-danger bg-danger-subtle p-4 leading-7"
          id={errorId}
          role="alert"
        >
          {failureMessage}
        </p>
      ) : null}

      <div className="mt-6">
        <label className="block font-bold" htmlFor={identifierId}>
          {identifierLabel}
        </label>
        {identifierHint ? (
          <p className="mt-1 text-sm text-muted">{identifierHint}</p>
        ) : null}
        <input
          aria-describedby={state === "failed" ? errorId : undefined}
          autoComplete="username"
          className="mt-2 w-full rounded-control border border-default bg-panel px-4 py-3"
          dir="ltr"
          enterKeyHint="next"
          id={identifierId}
          inputMode={identifierInputMode}
          name="identifier"
          onChange={(event) => setIdentifier(event.target.value)}
          required
          value={identifier}
        />
      </div>

      <div className="mt-4">
        <label className="block font-bold" htmlFor={passwordId}>
          {passwordLabel}
        </label>
        {renderPasswordInput ? (
          renderPasswordInput({
            "aria-describedby": state === "failed" ? errorId : undefined,
            autoComplete: "current-password",
            className: "mt-2",
            enterKeyHint: "go",
            id: passwordId,
            name: "password",
            onChange: (event) => setPassword(event.target.value),
            required: true,
            value: password,
          })
        ) : (
          <input
            aria-describedby={state === "failed" ? errorId : undefined}
            autoComplete="current-password"
            className="mt-2 w-full rounded-control border border-default bg-panel px-4 py-3"
            dir="ltr"
            enterKeyHint="go"
            id={passwordId}
            name="password"
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        )}
        {passwordAside ? <div className="mt-1 flex justify-end">{passwordAside}</div> : null}
      </div>

      <button
        aria-busy={submitting}
        className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-control bg-action px-4 py-3 font-bold text-inverse disabled:opacity-60"
        disabled={submitting}
        type="submit"
      >
        {submitting ? submittingLabel : submitLabel}
      </button>

      {footer ? <div className="mt-6 text-muted">{footer}</div> : null}
    </form>
  );
}
