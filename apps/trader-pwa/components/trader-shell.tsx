"use client";

import { t } from "@gold/localization";
import { ApplicationShell } from "@gold/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { traderNavigation } from "../src/navigation";
import { lastKnownTraderSession, loadTraderSession, type TraderSession } from "../src/session";
import { NotificationBell } from "./notification-bell";

/**
 * The trader shell, which now knows whether anybody is signed in.
 *
 * It was a server component rendering a fixed header. That was fine while nothing depended
 * on the session and wrong the moment a goldsmith needed to sign out: there was no control
 * anywhere in the application, so switching accounts meant clearing cookies by hand.
 *
 * The session is read here rather than passed down because the header is the only place a
 * person looks for a way out, and the header lives in the shell. The cost is that every
 * page now makes one `GET /auth/me` — the same cost the admin shell already pays, and the
 * same reason: a session revoked a minute ago must stop looking signed in now.
 */
export function TraderShell({ children }: Readonly<{ children: ReactNode }>) {
  const currentPath = usePathname();
  const [session, setSession] = useState<TraderSession>(lastKnownTraderSession);

  useEffect(() => {
    const controller = new AbortController();
    loadTraderSession(controller.signal)
      .then((loaded) => setSession(loaded))
      .catch(() => {
        if (!controller.signal.aborted) setSession({ kind: "anonymous" });
      });
    return () => controller.abort();
  }, []);

  // The "more" panel is a `<details>`, which only its own button closes. A panel that stays
  // open under a tap elsewhere, under Escape, or under Android's back gesture is not how any
  // phone's menu behaves, so all three close it here, and so does following one of its links.
  useEffect(() => {
    const openPanel = () =>
      document.querySelector<HTMLDetailsElement>("details.trader-navigation-more[open]");
    let watcher: CloseWatcherLike | null = null;

    const onPointerDown = (event: PointerEvent) => {
      const panel = openPanel();
      if (panel && event.target instanceof Node && !panel.contains(event.target)) panel.open = false;
    };
    const onClick = (event: MouseEvent) => {
      const panel = openPanel();
      if (panel && event.target instanceof Element && event.target.closest(".trader-navigation-more-panel a")) {
        panel.open = false;
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const panel = openPanel();
      if (event.key !== "Escape" || panel === null) return;
      panel.open = false;
      panel.querySelector("summary")?.focus();
    };
    // `toggle` does not bubble, so it is caught on the way down.
    const onToggle = (event: Event) => {
      const panel = event.target;
      if (!(panel instanceof HTMLDetailsElement) || !panel.classList.contains("trader-navigation-more")) {
        return;
      }
      watcher?.destroy();
      watcher = null;
      const Watcher = (window as Window & { CloseWatcher?: new () => CloseWatcherLike }).CloseWatcher;
      if (panel.open && Watcher) {
        const created = new Watcher();
        created.onclose = () => {
          panel.open = false;
        };
        watcher = created;
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("toggle", onToggle, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("toggle", onToggle, true);
      watcher?.destroy();
    };
  }, []);

  return (
    <ApplicationShell
      appName={t("trader.appShortName")}
      // Only when somebody is signed in: for an anonymous visitor the bell's count request
      // would answer 401.
      headerContext={
        session.kind === "signed-in" ? (
          // Only the bell. Sign-out moved to the account page (owner's decision,
          // 2026-12-12): an unlabelled icon beside the bell was one mis-tap from ending
          // the session, for an action a goldsmith takes rarely.
          <NotificationBell />
        ) : null
      }
      navigation={session.kind === "signed-in" ? traderNavigation : []}
      navigationLabel="ناوبری اصلی طلافروش"
      currentPath={currentPath}
      // Client-side moves between tabs: the screen changes without reloading the app.
      linkComponent={Link}
      moreNavigationLabel={t("trader.nav.more")}
      skipToContentLabel={t("common.skipToContent")}
      variant="trader"
    >
      {children}
    </ApplicationShell>
  );
}

/** The part of the platform's `CloseWatcher` this shell uses (Chrome 120+, Android back). */
type CloseWatcherLike = { onclose: (() => void) | null; destroy(): void };
