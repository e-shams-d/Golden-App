"use client";

import { t } from "@gold/localization";
import { Icon } from "@gold/ui";
import { useEffect, useRef, useState } from "react";

/**
 * One tap puts a value a trader re-types elsewhere on the clipboard: an IBAN for the bank's
 * app, a tracking number or a request number for a message to the centre.
 *
 * **It copies the value exactly as stored**, never the grouped or Persian-digit form on
 * screen: a bank's app expects `IR…` in Latin digits and no spaces.
 *
 * `navigator.clipboard` needs a secure context and, in some Android webviews (Capacitor, the
 * mini-app hosts), is missing or refuses. The fallback is the old selection copy, which
 * those webviews still allow. If both fail, the button says so instead of pretending.
 *
 * The result is announced through a polite live region, since a sighted person sees the tick
 * and a screen-reader user would otherwise hear nothing.
 */
export function CopyButton({ value, label }: Readonly<{ value: string; label: string }>) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  async function copy() {
    const ok = await writeToClipboard(value);
    setState(ok ? "copied" : "failed");
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  }

  return (
    <span className="inline-flex items-center align-middle">
      <button
        aria-label={`${t("common.copy")} ${label}`}
        className={`trader-copy-button inline-flex size-11 shrink-0 items-center justify-center rounded-control hover:bg-accent-subtle ${
          state === "copied" ? "text-success" : "text-accent"
        }`}
        onClick={copy}
        type="button"
      >
        <Icon name={state === "copied" ? "check" : "copy"} size={18} />
      </button>
      <span aria-live="polite" className={state === "failed" ? "text-xs text-danger" : "sr-only"} role="status">
        {state === "copied" ? t("common.copied") : state === "failed" ? t("common.copyFailed") : ""}
      </span>
    </span>
  );
}

async function writeToClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to the selection copy.
  }
  // Selecting the hidden textarea moves focus to it; focus goes back to the button afterwards,
  // or a keyboard or screen-reader user is left on <body>. `readonly` keeps the on-screen
  // keyboard from opening, and iOS needs the explicit range: `select()` alone selects nothing.
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const area = document.createElement("textarea");
  try {
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    area.setSelectionRange(0, value.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
    previous?.focus();
  }
}
