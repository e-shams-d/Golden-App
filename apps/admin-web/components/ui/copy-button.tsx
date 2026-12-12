"use client";

import { t } from "@gold/localization";
import { useEffect, useRef, useState } from "react";

/**
 * One click to copy an identifier an operator pastes elsewhere: an IBAN into a bank portal, a
 * request or tracking number into a message, a hash into a comparison.
 *
 * Copies `value` exactly as stored (never the grouped display). The result is announced through a
 * polite live region, and a failed copy says so instead of pretending: the trader app's
 * `CopyButton` makes the same promise, with the same «کپی» / «کپی شد» words (`common.copy`). A text
 * button rather than an icon because a desktop console has the room, and the word is clearer than
 * a glyph to somebody new to the tool. Its accessible name starts with the word on screen in both
 * states, so a voice-control user can say what they see.
 */
export function CopyButton({
  value,
  label,
  visibleLabel,
}: Readonly<{
  value: string;
  /** What is copied, for a screen reader: «کپی شبا». */
  label: string;
  /** The button's own words when «کپی» alone would not say enough. */
  visibleLabel?: string;
}>) {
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

  const word = state === "copied" ? t("common.copied") : (visibleLabel ?? t("common.copy"));

  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <button
        aria-label={visibleLabel === undefined ? `${word} ${label}` : undefined}
        className={`admin-press inline-flex min-h-8 items-center rounded-control border border-default bg-panel px-2 text-xs font-bold transition-colors hover:bg-accent-subtle ${
          state === "copied" ? "text-success" : "text-accent"
        }`}
        onClick={() => void copy()}
        type="button"
      >
        {word}
      </button>
      <span
        aria-live="polite"
        className={state === "failed" ? "text-xs text-danger" : "sr-only"}
        role="status"
      >
        {state === "copied" ? t("common.copied") : state === "failed" ? t("adminUi.copyFailed") : ""}
      </span>
    </span>
  );
}

/**
 * The async Clipboard API where it exists, a hidden textarea where it does not (a page served over
 * plain HTTP on the centre's network has no `navigator.clipboard`).
 *
 * The textarea has to take focus to be selected, so focus is handed back to whatever held it, the
 * copy button itself: without that, a keyboard user who copied was left at the top of the page.
 * The textarea goes inside an open modal when there is one, because everything outside a modal is
 * inert and cannot be selected.
 */
async function writeToClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to the legacy path: a denied permission is not the end of the road.
  }
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const area = document.createElement("textarea");
  try {
    area.value = value;
    area.setAttribute("readonly", "");
    area.setAttribute("aria-hidden", "true");
    area.tabIndex = -1;
    area.style.position = "fixed";
    area.style.insetBlockStart = "0";
    area.style.opacity = "0";
    (document.querySelector("dialog[open]") ?? document.body).append(area);
    area.select();
    // Safari on an iPad, where admin also runs, selects nothing with `select()` alone on a
    // read-only field, and then copies nothing.
    area.setSelectionRange(0, value.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
    previous?.focus({ preventScroll: true });
  }
}
