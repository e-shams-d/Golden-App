"use client";

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * The admin console's modal: a native `<dialog>` opened with `showModal()`.
 *
 * It replaces the inline panels marked `role="dialog" aria-modal="true"` that had neither focus
 * handling nor Escape (the pattern `gold-ui` §6 says not to copy). The browser now supplies what
 * those panels claimed: the rest of the page is inert, focus moves into the dialog and returns to
 * the opener, and Escape closes it.
 *
 * **Never closes while busy.** Escape and a click on the backdrop are both refused while a command
 * is in flight, so a person cannot dismiss the only place its result will be shown. The trader's
 * `ConfirmSheet` makes the same rule.
 *
 * The dialog is always rendered and opened by its `open` prop, so the confirmation's contents
 * (summary, step-up, checkbox) stay ordinary React children and their tests keep reading them.
 */
export function AdminDialog({
  open,
  busy = false,
  onClose,
  title,
  description,
  children,
  testId,
  tone = "default",
}: Readonly<{
  open: boolean;
  busy?: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  testId?: string;
  tone?: "default" | "danger";
}>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      element.showModal();
      // `showModal()` focuses the first focusable element unless one carries the `autofocus`
      // attribute, which React's `autoFocus` prop does not write. So a dialog names its starting
      // point with `data-autofocus`: cancel on a plain confirmation, so Enter cannot confirm by
      // accident, and the first field on one that asks for input.
      element.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && element.open) element.close();
  }, [open]);

  // A dialog that is unmounted while open (its parent stops rendering it) is closed first, while
  // it is still in the document: `close()` is what hands focus back to the button that opened
  // it, and removing an open dialog leaves focus nowhere. A layout effect's cleanup runs before
  // React removes the element.
  useLayoutEffect(() => {
    const element = dialog.current;
    return () => {
      if (element?.open) element.close();
    };
  }, []);

  return (
    <dialog
      aria-labelledby={titleId}
      className={`admin-dialog ${tone === "danger" ? "admin-dialog--danger" : ""}`}
      data-testid={testId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
      ref={dialog}
    >
      {open ? (
        <div className="p-6">
          <h2 className="text-xl font-black" id={titleId}>
            {title}
          </h2>
          {description ? <div className="mt-2 leading-7 text-muted">{description}</div> : null}
          <div className="mt-4">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}

/** The dialog's two buttons, in the order every confirmation here uses: act, then cancel. */
export function DialogActions({
  busy,
  busyLabel,
  confirmLabel,
  disabled = false,
  onCancel,
  onConfirm,
  cancelLabel,
  confirmTestId,
  tone = "default",
  focusCancel = true,
}: Readonly<{
  busy: boolean;
  busyLabel: string;
  confirmLabel: string;
  cancelLabel: string;
  disabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  confirmTestId?: string;
  tone?: "default" | "danger";
  /** False when a field in the dialog should take focus first, such as a step-up password. */
  focusCancel?: boolean;
}>) {
  return (
    <div className="mt-6 flex flex-wrap gap-3">
      <button
        aria-busy={busy}
        className={`admin-press inline-flex min-h-10 items-center justify-center gap-2 rounded-control px-5 font-bold text-inverse transition-colors disabled:opacity-60 ${
          tone === "danger" ? "bg-danger" : "bg-accent"
        }`}
        data-testid={confirmTestId}
        disabled={busy || disabled}
        onClick={onConfirm}
        type="button"
      >
        {busy ? <span aria-hidden="true" className="admin-spinner" /> : null}
        {busy ? busyLabel : confirmLabel}
      </button>
      <button
        data-autofocus={focusCancel ? "" : undefined}
        className="admin-press inline-flex min-h-10 items-center justify-center rounded-control border border-default bg-panel px-5 font-bold transition-colors hover:bg-subtle disabled:opacity-60"
        disabled={busy}
        onClick={onCancel}
        type="button"
      >
        {cancelLabel}
      </button>
    </div>
  );
}

/** A summary of what the server holds, shown before a person confirms acting on it. */
export function DialogSummary({
  children,
  testId,
}: Readonly<{ children: ReactNode; testId?: string }>) {
  return (
    <dl
      className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-card border border-default bg-subtle p-4 sm:grid-cols-2"
      data-testid={testId}
    >
      {children}
    </dl>
  );
}

export function SummaryRow({
  label,
  children,
  emphasis = false,
}: Readonly<{ label: string; children: ReactNode; emphasis?: boolean }>) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`mt-0.5 break-words font-bold ${emphasis ? "text-lg" : ""}`}>{children}</dd>
    </div>
  );
}
