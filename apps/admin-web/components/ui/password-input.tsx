"use client";

import { t } from "@gold/localization";
import { useState, type InputHTMLAttributes } from "react";

/**
 * A password field with a show/hide button, for the step-ups and the sign-in.
 *
 * The button names what it does and carries the noun for a screen reader ("نمایش گذرواژه"). It
 * is a `type="button"` so it never submits, and it does not change `autoComplete`, so a password
 * manager still recognises the field. The same control as the trader's `PasswordInput`, at
 * desktop density.
 */
export function PasswordInput({
  className = "",
  size = "default",
  ...input
}: Readonly<
  Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> & {
    /** "large" matches the sign-in form's own fields; "default" is the console's density. */
    size?: "default" | "large";
  }
>) {
  const [visible, setVisible] = useState(false);
  return (
    <div
      className={`flex w-full items-stretch rounded-control border border-default bg-panel focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus ${className}`}
    >
      <input
        {...input}
        className={`min-w-0 flex-1 rounded-control bg-transparent focus-visible:outline-none ${
          size === "large" ? "px-4 py-3" : "px-3 py-2"
        }`}
        dir="ltr"
        type={visible ? "text" : "password"}
      />
      <button
        className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-control px-3 text-sm font-bold text-accent hover:bg-accent-subtle disabled:opacity-60"
        disabled={input.disabled}
        onClick={() => setVisible((shown) => !shown)}
        type="button"
      >
        {visible ? t("common.hidePassword") : t("common.showPassword")}
        <span className="sr-only"> {t("common.passwordNoun")}</span>
      </button>
    </div>
  );
}
