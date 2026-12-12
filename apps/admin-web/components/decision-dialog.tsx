"use client";

import { t } from "@gold/localization";
import { useId, useState, type ReactNode } from "react";

import { AdminDialog, DialogActions } from "./ui/admin-dialog";
import { PasswordInput } from "./ui/password-input";

/**
 * The approve and reject dialogs. §13.5 and §13.6 of the screen specification.
 *
 * **The hash and the version id are captured when the dialog opens and never re-read.** §13.5
 * requires an "expected content hash", and that requirement is only meaningful if the value is
 * the one the manager was looking at. A dialog that read the current hash at submit time would be
 * approving whatever is current — which after a replacement is not what was reviewed — and the
 * server would accept it, because the hash it was sent would match. `UI-APPROVE-001`.
 *
 * They are **props**, not state read from a parent that might refresh. That is `UI-STALE-002`:
 * §13.4's last clause says an open dialog must not be transferred to the new version, and the
 * cheapest way to guarantee that is for the dialog to have no way of learning about one. If the
 * page discovers it is stale it unmounts this component; it does not update it.
 *
 * **The UI updates only after authoritative server success.** §13.5's closing line. `onDecided`
 * is called with the server's response and nothing is assumed before it — an optimistic update
 * here would show an approval that did not happen, on the one screen where that matters most.
 *
 * **A modal, and a summary first.** Since the admin UX pass this is a native `<dialog>`
 * (`AdminDialog`): the page behind is inert, Escape cancels unless a command is in flight, and
 * focus starts on the password and returns to the button that opened it. Above the step-up it
 * shows what is being decided (batch, version, rows, total, bank, fingerprint), passed in by the
 * page as `summary` — rendered, never read: the dialog still receives no hash.
 */

export type DecisionKind = "approve" | "reject";

export function DecisionDialog({
  busy,
  error,
  kind,
  onCancel,
  onSubmit,
  summary,
}: {
  /** True while the command is in flight. The dialog stays open and disabled. */
  readonly busy: boolean;
  /** What the server said, if it refused. Rendered as given; the server writes for a person. */
  readonly error: string | null;
  readonly kind: DecisionKind;
  readonly onCancel: () => void;
  /**
   * The password is the step-up challenge, and `reason` is required for a rejection.
   *
   * The parent owns the request because it owns the captured hash — this component never sees it,
   * so it cannot send a different one.
   */
  readonly onSubmit: (input: { password: string; reason: string }) => void;
  /** What is being decided, as the page rendered it from the server's view. */
  readonly summary?: ReactNode;
}) {
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const passwordId = useId();

  // §13.5 requires "explicit confirmation" alongside the recent authentication. A password field
  // alone is a habit; a checkbox somebody has to tick is a decision. `UI-REJECT-001` makes the
  // reason mandatory for a rejection, which the button below enforces rather than the server
  // discovering it.
  const ready =
    password.length > 0 && confirmed && (kind === "approve" || reason.trim().length > 0);

  return (
    <AdminDialog
      busy={busy}
      description={
        kind === "approve" ? t("admin.decide.approveBody") : t("admin.decide.rejectBody")
      }
      onClose={onCancel}
      open
      testId={`decision-dialog-${kind}`}
      title={kind === "approve" ? t("admin.decide.approveTitle") : t("admin.decide.rejectTitle")}
      tone={kind === "reject" ? "danger" : "default"}
    >
      {summary}

      {kind === "reject" ? (
        <label className="mt-4 block">
          <span className="font-bold">{t("admin.decide.reasonLabel")}</span>
          <textarea
            data-autofocus=""
            className="mt-1 w-full rounded-control border border-default p-2"
            data-testid="decision-reason"
            disabled={busy}
            onChange={(event) => setReason(event.target.value)}
            required
            rows={3}
            value={reason}
          />
        </label>
      ) : null}

      {/* The step-up. `12_Security_RBAC_Audit.md:512`: a valid session is not sufficient
          assurance for this. It proves whoever holds the session was present a moment ago.
          Labelled by `htmlFor` rather than by wrapping, so the show/hide button's words do not
          become part of the field's name. */}
      <div className="mt-4">
        <label className="block font-bold" htmlFor={passwordId}>
          {t("admin.decide.passwordLabel")}
        </label>
        <PasswordInput
          autoComplete="current-password"
          data-autofocus={kind === "approve" ? "" : undefined}
          className="mt-1"
          data-testid="decision-password"
          disabled={busy}
          id={passwordId}
          onChange={(event) => setPassword(event.target.value)}
          value={password}
        />
      </div>

      <label className="mt-4 flex items-start gap-2">
        <input
          checked={confirmed}
          className="mt-1 size-4 accent-[var(--gold-700)]"
          data-testid="decision-confirm"
          disabled={busy}
          onChange={(event) => setConfirmed(event.target.checked)}
          type="checkbox"
        />
        <span>
          {kind === "approve" ? t("admin.decide.confirmApprove") : t("admin.decide.confirmReject")}
        </span>
      </label>

      {error ? (
        <p
          className="mt-4 rounded-card border border-danger bg-danger-subtle p-3"
          data-testid="decision-error"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      <DialogActions
        busy={busy}
        busyLabel={t("admin.decide.working")}
        cancelLabel={t("common.cancel")}
        confirmLabel={t("admin.decide.submit")}
        confirmTestId="decision-submit"
        disabled={!ready}
        focusCancel={false}
        onCancel={onCancel}
        onConfirm={() => onSubmit({ password, reason })}
        tone={kind === "reject" ? "danger" : "default"}
      />
    </AdminDialog>
  );
}
