"use client";

import { t } from "@gold/localization";
import { useState, type InputHTMLAttributes } from "react";

/**
 * A password field with a show/hide control, as both mobile platforms' own sign-in screens
 * have.
 *
 * On a phone keyboard a mistyped character in a masked field is invisible, and the only
 * recovery was to clear it and start again; registration asks for the password twice, so a
 * typo surfaced as "the passwords do not match" with nothing to look at.
 *
 * The control is a real button beside the input rather than an icon drawn over it: the input
 * is left-to-right inside a right-to-left page, so an overlay would sit on top of the text on
 * one side or the other. Its name says what it will do next
 * («نمایش گذرواژه» / «پنهان گذرواژه»); the input's own focus ring is replaced by one on the
 * wrapper, which holds both.
 */
export function PasswordInput({
  className = "",
  ...input
}: Readonly<Omit<InputHTMLAttributes<HTMLInputElement>, "type">>) {
  const [visible, setVisible] = useState(false);
  return (
    <div
      className={`flex w-full items-stretch rounded-control border border-default bg-panel focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus ${className}`}
    >
      <input
        {...input}
        className="min-w-0 flex-1 rounded-control bg-transparent px-4 py-3 focus-visible:outline-none"
        dir="ltr"
        type={visible ? "text" : "password"}
      />
      <button
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control px-3 text-sm font-bold text-accent hover:bg-accent-subtle disabled:opacity-60"
        disabled={input.disabled}
        onClick={() => setVisible((shown) => !shown)}
        // A tap leaves the focus (and so the keyboard) in the field, as the platforms' own
        // password fields do; without this, Android closed the keyboard on every show/hide.
        // Tab still reaches the button, so a keyboard user loses nothing.
        onMouseDown={(event) => event.preventDefault()}
        type="button"
      >
        {visible ? t("common.hidePassword") : t("common.showPassword")}
        <span className="sr-only"> {t("common.passwordNoun")}</span>
      </button>
    </div>
  );
}
