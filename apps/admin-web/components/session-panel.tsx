"use client";

import { t, toPersianDigits } from "@gold/localization";
import Link from "next/link";
import { useEffect, useState } from "react";

import { loadAdminSession, type AdminSession } from "../src/session";

/**
 * The part of the landing page that an anonymous visitor does not render.
 *
 * `UI-LOGIN-001` asks that signing in lands somebody on a surface that differs by session,
 * and until slice 10D there was nothing to assert against: both login handlers finished
 * with `router.replace("/")`, and `/` was a static shell producing identical bytes for an
 * administrator and a stranger.
 *
 * **What differs is a heading, not a styling detail.** The test asserts a level-two heading
 * that exists in one case and not the other, because an assertion on a class name or a
 * colour would pass over a page that told the person nothing.
 *
 * **The permission count is shown and the permission names are not.** The count is enough
 * to make the surface session-derived and to tell somebody their access is not empty;
 * listing the codes would put the deployment's authorisation vocabulary on a screen, which
 * is a map an attacker who has stolen one session would rather have than not.
 *
 * A separate component from `AdminShell` on purpose: the shell is on every page and this is
 * the landing page's own content. Folding it in would have made every screen re-render the
 * session panel, and the assertion "this is what you land on" would have been true of
 * everywhere.
 */
export function SessionPanel() {
  const [session, setSession] = useState<AdminSession>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    loadAdminSession(controller.signal)
      .then((loaded) => setSession(loaded))
      .catch(() => {
        if (!controller.signal.aborted) setSession({ kind: "anonymous" });
      });
    return () => controller.abort();
  }, []);

  if (session.kind === "loading") {
    // The signed-in panel's shape, so the queues below do not jump when the session arrives: a
    // one-line placeholder pushed the whole dashboard down by a line (a layout shift of 0.1).
    return (
      <section
        className="admin-surface flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3"
        role="status"
      >
        <p className="font-black text-muted">{t("admin.session.loading")}</p>
        <span aria-hidden="true" className="my-1 h-4 w-full animate-pulse rounded-full bg-sunken" />
      </section>
    );
  }

  if (session.kind === "anonymous") {
    return (
      <section className="admin-surface p-5">
        <h2 className="text-xl font-black">{t("admin.landing.anonymousTitle")}</h2>
        <p className="mt-2 leading-8 text-muted">{t("admin.landing.anonymousBody")}</p>
        <Link
          className="admin-press mt-4 inline-flex min-h-10 items-center rounded-control bg-action px-5 font-bold text-inverse hover:bg-action-hover"
          href="/login"
        >
          {t("admin.landing.signIn")}
        </Link>
      </section>
    );
  }

  return (
    // A slim line rather than a gold box: once signed in, this is context, and the queues below
    // are what the page is for. The explanation is kept, smaller, because it answers the first
    // question a new member of staff asks ("why is my menu shorter than hers?").
    <section className="admin-surface flex flex-wrap items-baseline gap-x-4 gap-y-1 px-5 py-3">
      <h2 className="font-black">{t("admin.landing.signedInTitle")}</h2>
      <p className="text-sm font-bold">
        {t("admin.landing.permissionCount").replace(
          "{count}",
          toPersianDigits(session.permissions.length),
        )}
      </p>
      <p className="w-full text-sm leading-6 text-muted">{t("admin.landing.signedInBody")}</p>
    </section>
  );
}
