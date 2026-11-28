"use client";

import { t } from "@gold/localization";
import { Icon } from "@gold/ui";
import Link from "next/link";
import { useEffect, useState } from "react";

import { listNotifications } from "../src/notifications";

/**
 * How many messages are unread, in the header, on every screen.
 *
 * M11 Screens, slice 2. **A separate file from the admin bell, and importing this app's own data
 * module.** `UI-ISO-001` is about neither bundle containing the other's endpoint paths, and the two
 * `notifications.ts` modules were split for that reason in slice 1 — a shared bell would import one
 * of them and undo the split in the component that renders on every single page.
 *
 * The count is the server's `unread_count`, read once per mount and not polled. §2.3 `:205`, and
 * the admin bell's docstring carries the longer form of both arguments.
 *
 * **A trader's notification is often the only place a failure appears.** M9 decided that a failed
 * payment reaches its trader as a notification rather than as a publication, so for this audience
 * the bell is the difference between finding that out and not.
 */
export function NotificationBell() {
  const [unread, setUnread] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listNotifications(null, controller.signal)
      .then((page) => setUnread(page.unread_count))
      .catch(() => {
        if (!controller.signal.aborted) setUnread(null);
      });
    return () => controller.abort();
  }, []);

  return (
    <Link
      aria-label={
        unread === null
          ? t("notifications.nav")
          : `${t("notifications.nav")} — ${t("notifications.unreadCount")}: ${unread}`
      }
      className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] transition-colors hover:bg-[var(--gold-50)]"
      href="/notifications"
    >
      <Icon name="notifications" />
      {unread !== null && unread > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -end-1 -top-1 min-w-5 rounded-full bg-[var(--gold-700)] px-1.5 text-center text-xs font-bold leading-5 text-white"
        >
          {unread}
        </span>
      ) : null}
    </Link>
  );
}
