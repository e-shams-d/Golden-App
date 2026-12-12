"use client";

import { t } from "@gold/localization";
import { useEffect, useRef, useState } from "react";

/**
 * One click to copy an identifier an operator pastes elsewhere: an IBAN into a bank portal, a
 * request or tracking number into a message, a hash into a comparison.
 *
 * Copies `value` exactly as stored (never the grouped display). The result is announced through a
 * polite live region, and a failed copy says so instead of pretending: the trader app's
 * `CopyButton` makes the same promise. A text button rather than an icon because a desktop console
 * has the room, and the word is clearer than a glyph to somebody new to the tool.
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

  return (
    <span className="inline-flex items-center gap-1 align-middle">
      <button
        aria-label={visibleLabel === undefined ? `${t("adminUi.copy")} ${label}` : undefined}
        className={`admin-press inline-flex min-h-8 items-center rounded-control border border-default bg-panel px-2 text-xs font-bold transition-colors hover:bg-accent-subtle ${
          state === "copied" ? "text-success" : "text-accent"
        }`}
        onClick={() => void copy()}
        type="button"
      >
        {state === "copied" ? t("adminUi.copied") : (visibleLabel ?? t("adminUi.copy"))}
      </button>
      <span
        aria-live="polite"
        className={state === "failed" ? "text-xs text-danger" : "sr-only"}
        role="status"
      >
        {state === "copied" ? t("adminUi.copied") : state === "failed" ? t("adminUi.copyFailed") : ""}
      </span>
    </span>
  );
}

/** The async Clipboard API where it exists, a hidden textarea where it does not. */
async function writeToClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to the legacy path: a denied permission is not the end of the road.
  }
  try {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
