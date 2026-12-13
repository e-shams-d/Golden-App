"use client";

import { t } from "@gold/localization";
import { Icon, type IconName } from "@gold/ui";
import Link from "next/link";
import { useEffect, useState } from "react";

import { lastKnownTraderSession, loadTraderSession, type TraderSession } from "../src/session";

/**
 * The way in. Until this existed there was none.
 *
 * A goldsmith arriving at `trader.localhost` met a shell describing the platform and a
 * bottom navigation whose five items were the home page, three routes that did not exist,
 * and an account screen that redirects when signed out. **No link to `/login` and no link
 * to `/register`** — the two things a person arriving here needs — so the only way in was
 * to know the URL. Found by somebody trying to use the application rather than by any test,
 * which is the honest description of how this class of defect gets found.
 *
 * Signed out it offers both doors; signed in it points at the account screen, which is
 * where the centre's decision appears. The distinction is drawn from `GET /auth/me` on
 * every mount rather than from anything cached, because a session revoked a minute ago must
 * stop looking signed in now.
 */
export function EntryPanel() {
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

  if (session.kind === "loading") {
    return (
      <section
        className="mt-5 rounded-card border border-default bg-panel p-5"
        role="status"
      >
        <p className="text-muted">{t("trader.entry.loading")}</p>
      </section>
    );
  }

  if (session.kind === "signed-in") {
    // The frequent tasks first, as a two-column grid of large targets a thumb reaches
    // without scrolling past the welcome; the account status, which used to sit above them
    // as a heading with nothing to act on, is now one row that goes there.
    return (
      <section aria-labelledby="trader-quick-actions" className="mt-5">
        <h2 className="text-lg font-black" id="trader-quick-actions">
          {t("trader.home.quickActions")}
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <QuickAction
            description={t("trader.home.newPaymentDescription")}
            href="/requests/new"
            icon="plus"
            title={t("trader.requests.new")}
          />
          <QuickAction
            description={t("trader.home.goldDescription")}
            href="/gold-orders"
            icon="gold"
            title={t("gold.listTitle")}
          />
          <QuickAction
            description={t("trader.home.beneficiariesDescription")}
            href="/beneficiaries"
            icon="beneficiaries"
            title={t("trader.beneficiaries.title")}
          />
          <QuickAction
            description={t("trader.home.evidenceDescription")}
            href="/evidence"
            icon="upload"
            title={t("trader.nav.evidence")}
          />
        </div>
        <Link
          className="mt-3 flex min-h-12 items-center gap-3 rounded-control border border-default bg-panel px-4 py-3 transition-colors hover:border-accent"
          href="/profile"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-subtle text-accent">
            <Icon name="account" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{t("trader.entry.openAccount")}</span>
            <span className="mt-0.5 block text-xs leading-5 text-muted">
              {t("trader.entry.signedInBody")}
            </span>
          </span>
          <span aria-hidden="true" className="text-muted">
            ←
          </span>
        </Link>
      </section>
    );
  }

  return (
    <section className="mt-5 rounded-card border border-accent bg-accent-subtle p-5">
      <h2 className="text-xl font-black">{t("trader.entry.anonymousTitle")}</h2>
      <p className="mt-2 leading-8 text-muted">{t("trader.entry.anonymousBody")}</p>
      {/* Both doors, and registration is the wider one on purpose: a goldsmith meeting this
          screen for the first time has no account, and the platform's only unauthenticated
          write is the one that gives them one. */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <Link
          className="inline-flex min-h-12 w-full items-center justify-center rounded-control bg-action px-5 py-3 font-bold text-inverse sm:w-auto"
          href="/register"
        >
          {t("trader.entry.register")}
        </Link>
        <Link
          className="inline-flex min-h-12 w-full items-center justify-center rounded-control border border-strong bg-panel px-5 py-3 font-bold sm:w-auto"
          href="/login"
        >
          {t("trader.entry.signIn")}
        </Link>
      </div>
    </section>
  );
}

function QuickAction({
  description,
  href,
  icon,
  title,
}: Readonly<{ description: string; href: string; icon: IconName; title: string }>) {
  return (
    <Link
      className="flex min-h-32 flex-col gap-2 rounded-card border border-default bg-panel p-4 transition-colors hover:border-accent hover:bg-accent-subtle focus-visible:border-focus active:bg-accent-subtle"
      href={href}
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-accent-subtle text-accent">
        <Icon name={icon} />
      </span>
      <span className="block font-black leading-6 text-primary">{title}</span>
      <span className="block text-xs leading-5 text-muted">{description}</span>
    </Link>
  );
}
