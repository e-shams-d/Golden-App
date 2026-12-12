"use client";

import { t } from "@gold/localization";
import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * The last look before a financial command (the file is `review-sheet`, not `confirm-sheet`:
 * `tests/backend/test_incoming_screens_exist.py` refuses the string `/confirm` in the trader
 * gold-order page, where the centre's confirm route must never be named): a sheet that rises from the bottom of a phone and
 * says exactly what is about to be sent.
 *
 * Doc 21 §4.4 asks for "a confirmation summary before sensitive submission" and §5.1 that
 * "Enter never fires a financial command without a confirmation step". Until this existed,
 * sending a payment request to the centre, handing a gold order over and saying the gold had
 * arrived were each one tap; the owner chose this sheet on 2026-12-12.
 *
 * **A native `<dialog>` opened with `showModal()`**, not the inline `role="dialog"` panel the
 * three admin dialogs use (gold-ui §6 says not to copy them). The platform then gives focus
 * containment, an inert page behind, and Escape to close, with nothing hand-written.
 *
 * - Focus starts on **cancel**, so a stray Enter backs out instead of confirming.
 * - A tap on the dimmed backdrop cancels, as a bottom sheet does on both mobile platforms;
 *   while `busy`, neither the backdrop nor Escape closes it, so the result has somewhere to
 *   land.
 * - Nothing here is optimistic (§28 rule 30): the sheet closes when the caller says the
 *   server answered, and the screen shows the outcome the server reported.
 * - **The browser can close it without asking.** Android's back gesture and a second Escape
 *   close a modal dialog even when its `cancel` was refused (Chrome's close watchers allow one
 *   refusal per user activation). `onClose` tells the caller, so its state never says "open"
 *   over a closed dialog; before this, the sheet could not be opened again until a reload.
 *
 * Bottom sheet below 40rem with the owner's sheet radius (20px, `--radius-sheet`); a
 * centred card above it.
 */
export function ConfirmSheet({
  open,
  title,
  confirmLabel,
  busyLabel,
  busy,
  onConfirm,
  onCancel,
  children,
}: Readonly<{
  open: boolean;
  title: string;
  confirmLabel: string;
  busyLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      element.showModal();
      // After `showModal`, which focuses the first control (confirm). React's `autoFocus`
      // runs at mount, before the dialog opens, so it cannot do this.
      cancel.current?.focus();
    }
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      aria-labelledby={titleId}
      className="trader-confirm-sheet"
      onCancel={(event) => {
        // Escape. Refused mid-command, for the reason above.
        event.preventDefault();
        if (!busy) onCancel();
      }}
      onClick={(event) => {
        // A click whose target is the dialog itself landed on the backdrop. The body below
        // fills the dialog edge to edge (the home-indicator inset is its padding, not the
        // dialog's), so a tap anywhere on the sheet is never mistaken for one.
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
      onClose={() => {
        if (open) onCancel();
      }}
      ref={dialog}
    >
      <div className="trader-confirm-sheet-body">
        <div aria-hidden="true" className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-sunken sm:hidden" />
        <h2 className="text-xl font-black" id={titleId}>
          {title}
        </h2>
        <div className="mt-4">{children}</div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse sm:justify-start">
          <button
            aria-busy={busy}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-control bg-accent px-6 py-3 font-bold text-inverse disabled:opacity-80 sm:w-fit"
            disabled={busy}
            onClick={onConfirm}
            type="button"
          >
            {busy ? (
              <span className="inline-flex items-center gap-2">
                <span aria-hidden="true" className="trader-spinner" />
                {busyLabel}
              </span>
            ) : (
              confirmLabel
            )}
          </button>
          <button
            className="inline-flex min-h-12 w-full items-center justify-center rounded-control border border-default bg-panel px-6 py-3 font-bold disabled:opacity-60 sm:w-fit"
            disabled={busy}
            onClick={onCancel}
            ref={cancel}
            type="button"
          >
            {t("common.cancel")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
