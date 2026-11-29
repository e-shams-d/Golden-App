"use client";

import { t } from "@gold/localization";
import { Instant, StateView } from "@gold/ui";
import { useCallback, useEffect, useState } from "react";

import { TraderShell } from "../../components/trader-shell";
import {
  listNotifications,
  markAllRead,
  markRead,
  type Notification,
} from "../../src/notifications";

/**
 * What the centre has told this business.
 * `21_UI_Design_System_and_Screen_Specification.md:2196`.
 *
 * M11 Screens, slice 1. M9 decided that a failed payment reaches its trader **as a notification
 * rather than as a publication**, and M10 added a second producer for gold ready to dispatch. Both
 * have been writing rows since; this is the first screen that renders one.
 *
 * **The unread count comes from the server, never from counting this page.** §2.3 `:205` — server
 * truth over visual state. A count derived from `items` would disagree the moment the list is
 * longer than one page, which is the ordinary case rather than an edge one.
 *
 * **Marking read re-reads rather than editing the row in place.** The optimistic version — flip
 * the status locally and decrement a local count — is shorter and wrong in a way that only shows
 * up under a failure: if the request fails the screen has already told the person it succeeded.
 * Re-reading costs one round trip and cannot lie.
 *
 * **A notification is never workflow truth**, which `audit_outbox_catalog.yaml` states as a flag
 * and this screen honours by having no action other than "read". There is deliberately no button
 * here that acknowledges a publication or resolves a task; those live on the screens that own
 * them, reached through the entity the notification names.
 */

type Phase =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly items: readonly Notification[];
      readonly unread: number;
    }
  | { readonly kind: "failed" };

export default function TraderNotificationsPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    const page = await listNotifications(null, signal);
    return { kind: "ready", items: page.items, unread: page.unread_count } as const;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((ready) => setPhase(ready))
      .catch(() => {
        if (!controller.signal.aborted) setPhase({ kind: "failed" });
      });
    return () => controller.abort();
  }, [load]);

  const refresh = async () => {
    setPhase({ kind: "loading" });
    try {
      setPhase(await load());
    } catch {
      setPhase({ kind: "failed" });
    }
  };

  const readOne = async (id: string) => {
    setBusy(true);
    try {
      await markRead(id);
      await refresh();
    } catch {
      setPhase({ kind: "failed" });
    } finally {
      setBusy(false);
    }
  };

  const readAll = async () => {
    setBusy(true);
    try {
      await markAllRead();
      await refresh();
    } catch {
      setPhase({ kind: "failed" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <TraderShell>
      <section
        aria-labelledby="notifications-heading"
        className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-raised)] sm:p-6"
      >
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <h1 id="notifications-heading" className="text-3xl font-black">
            {t("notifications.title")}
          </h1>
          {phase.kind === "ready" && phase.unread > 0 ? (
            <button
              type="button"
              onClick={readAll}
              disabled={busy}
              aria-busy={busy}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-bold transition-colors hover:bg-[var(--gold-50)] disabled:opacity-60 sm:w-auto"
            >
              {t("notifications.markAllRead")}
            </button>
          ) : null}
        </div>

        <div className="mt-6">
        {phase.kind === "loading" ? (
          <StateView
            kind="loading"
            headingLevel={2}
            title={t("state.loading.title")}
            description={t("state.loading.description")}
          />
        ) : null}
        {phase.kind === "failed" ? (
          <StateView
            kind="error"
            headingLevel={2}
            title={t("state.error.title")}
            description={t("state.error.description")}
            actions={
              <button
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--ink-950)] px-5 py-2 font-bold text-white"
                onClick={() => void refresh()}
                type="button"
              >
                {t("notifications.refresh")}
              </button>
            }
          />
        ) : null}

        {phase.kind === "ready" ? (
          <>
            {/* The count is announced rather than only drawn: a number that only exists as a
                colour is a number a screen reader user does not have. */}
            <p
              aria-live="polite"
              className="inline-flex rounded-full bg-[var(--gold-50)] px-3 py-2 text-sm font-bold text-[var(--ink-800)]"
            >
              {t("notifications.unreadCount")}: {phase.unread}
            </p>

            {phase.items.length === 0 ? (
              <StateView
                kind="empty"
                headingLevel={2}
                title={t("notifications.emptyTitle")}
                description={t("notifications.emptyDescription")}
              />
            ) : (
              <ul className="space-y-3">
                {phase.items.map((notification) => (
                  <li
                    key={notification.id}
                    className={`rounded-2xl border p-4 ${
                      notification.status === "unread"
                        ? "border-[var(--gold-500)] bg-[var(--gold-50)]"
                        : "border-[var(--border)] bg-[var(--surface-raised)]"
                    }`}
                    // The state is in the markup, not only in the styling, for the same reason
                    // the count is announced.
                    data-status={notification.status}
                  >
                    <p className="font-black">{notification.title}</p>
                    <p className="mt-2 text-sm leading-7 text-[var(--ink-800)]">
                      {notification.body}
                    </p>
                    <Instant
                      className="mt-2 block text-xs text-[var(--ink-600)]"
                      value={notification.created_at}
                    />
                    {notification.status === "unread" ? (
                      <button
                        type="button"
                        onClick={() => readOne(notification.id)}
                        disabled={busy}
                        className="mt-3 inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--gold-700)] bg-[var(--surface)] px-4 py-2 text-sm font-bold transition-colors hover:bg-[var(--gold-50)] disabled:opacity-60"
                      >
                        {t("notifications.markRead")}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
        </div>
      </section>
    </TraderShell>
  );
}
