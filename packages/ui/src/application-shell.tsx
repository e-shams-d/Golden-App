import type { ComponentType, ReactNode } from "react";

import { Icon, type IconName } from "./icon";

export type NavigationItem = Readonly<{
  href: string;
  label: string;
  /**
   * The permission that must be held for this item to appear.
   *
   * **Not a control.** `12_Security_RBAC_Audit.md:625-626` makes the server authoritative,
   * so a hidden item is not a denial and a shown one is not a grant — the route refuses
   * the call either way, and `UI-NAV-001`'s second half is what proves it. What this buys
   * is a person not being shown four screens that will turn them away.
   *
   * Optional because an item everybody reaches needs no permission, and making it required
   * would force one to be invented for the dashboard.
   */
  permission?: string;
  /**
   * The icon beside the label, never instead of it.
   *
   * Optional so an item can ship before somebody has chosen one, and never a substitute for
   * the text: `Icon` renders `aria-hidden`, so an item with only an icon would have no
   * accessible name at all — and on a bottom navigation bar, a rebus.
   */
  icon?: IconName;
}>;

/**
 * The items a holder of these permissions should see.
 *
 * Lives here rather than in each app because both apps need it and the rule is identical;
 * *which* permission gates *which* item is per-app and stays in each app's navigation
 * module, where the reasoning about that deployment's roles belongs.
 */
export function visibleNavigation(
  navigation: readonly NavigationItem[],
  permissions: readonly string[],
): readonly NavigationItem[] {
  const held = new Set(permissions);
  return navigation.filter((item) => item.permission === undefined || held.has(item.permission));
}

export type ApplicationShellProps = Readonly<{
  appName: string;
  navigationLabel: string;
  navigation: readonly NavigationItem[];
  variant: "trader" | "admin";
  children: ReactNode;
  headerContext?: ReactNode;
  skipToContentLabel: string;
  /**
   * The pathname currently being shown, when the host application has one available.
   *
   * Optional so this shared, framework-agnostic component stays usable in server-rendered
   * tests and by the admin application without importing a router. When supplied, the
   * matching destination receives both a visible selected state and `aria-current="page"`.
   */
  currentPath?: string;
  /**
   * Label for the trader navigation's overflow control.
   *
   * Supplying it opts a trader with more than five destinations into four primary actions
   * plus an accessible overflow list. Keeping the opt-in explicit avoids baking one locale
   * into this shared package and leaves existing callers unchanged.
   */
  moreNavigationLabel?: string;
  /**
   * What draws a trader navigation link, for a host with client-side routing: the trader app
   * passes Next's `Link`, so moving between tabs swaps the screen instead of reloading the
   * whole app (a white flash and every script fetched again, on a phone network). Left out, a
   * plain `<a>`, which is what the admin application and the server-rendered tests get.
   */
  linkComponent?: ComponentType<NavigationLinkProps>;
}>;

/** What `linkComponent` is given: an anchor's worth, and nothing a router would add. */
export type NavigationLinkProps = Readonly<{
  href: string;
  className?: string;
  "aria-current"?: "page" | undefined;
  children?: ReactNode;
}>;

export function ApplicationShell({
  appName,
  navigationLabel,
  navigation,
  variant,
  children,
  headerContext,
  skipToContentLabel,
  currentPath,
  moreNavigationLabel,
  linkComponent,
}: ApplicationShellProps) {
  const NavigationLink = linkComponent ?? "a";
  const isTrader = variant === "trader";
  const hasTraderNavigation = isTrader && navigation.length > 0;
  const usesOverflowNavigation =
    hasTraderNavigation && moreNavigationLabel !== undefined && navigation.length > 5;
  const primaryNavigation = usesOverflowNavigation ? navigation.slice(0, 4) : navigation;
  const overflowNavigation = usesOverflowNavigation ? navigation.slice(4) : [];
  const overflowContainsCurrent = overflowNavigation.some((item) =>
    isCurrentNavigationItem(item.href, currentPath),
  );

  return (
    <div className="min-h-dvh bg-subtle text-primary">
      <a
        className={
          isTrader
            ? // The trader's controls are 44px and 8px-cornered (owner, 2026-11-29); a phone with a
              // hardware keyboard or switch access reaches this link first.
              "trader-skip-link fixed z-50 inline-flex min-h-11 -translate-y-24 items-center rounded-control bg-action px-4 py-2 text-inverse focus:translate-y-0"
            : "fixed start-4 top-3 z-50 -translate-y-24 rounded-lg bg-action px-4 py-2 text-inverse focus:translate-y-0"
        }
        href="#main-content"
      >
        {skipToContentLabel}
      </a>
      <header
        className={
          isTrader
            ? "trader-shell-header border-b border-default bg-panel"
            : "border-b border-default bg-panel px-page py-4"
        }
      >
        <div
          className={
            isTrader
              ? "mx-auto flex max-w-3xl items-center justify-between gap-3"
              : "mx-auto flex max-w-screen-2xl items-center justify-between gap-4"
          }
        >
          <p
            className={
              isTrader
                ? "min-w-0 flex-1 text-base leading-6 font-black sm:text-lg"
                : "text-lg font-black"
            }
          >
            {appName}
          </p>
          {headerContext ? (
            <div
              className={
                isTrader
                  ? "trader-shell-header-context shrink-0 text-sm text-muted"
                  : "text-sm text-muted"
              }
            >
              {headerContext}
            </div>
          ) : null}
        </div>
      </header>
      <div
        className={
          isTrader
            ? "mx-auto max-w-3xl"
            : "mx-auto grid max-w-screen-2xl gap-0 lg:grid-cols-[17rem_1fr]"
        }
      >
        {!isTrader ? (
          <nav
            aria-label={navigationLabel}
            className="border-b border-default bg-panel p-4 lg:min-h-[calc(100dvh-4.5rem)] lg:border-b-0 lg:border-l"
          >
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-1">
              {navigation.map((item) => (
                <li key={item.href}>
                  <a
                    className="flex items-center gap-3 rounded-lg px-3 py-3 font-bold hover:bg-accent-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    href={item.href}
                  >
                    {item.icon ? <Icon name={item.icon} /> : null}
                    <span>{item.label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <main
          className={
            isTrader
              ? `trader-shell-main ${
                  !hasTraderNavigation
                    ? "trader-shell-main--without-navigation"
                    : usesOverflowNavigation
                      ? "trader-shell-main--compact-navigation"
                      : ""
                }`
              : "p-page"
          }
          id="main-content"
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
      {hasTraderNavigation ? (
        <nav
          aria-label={navigationLabel}
          className="trader-bottom-navigation fixed inset-x-0 bottom-0 z-40 border-t border-default bg-panel"
        >
          <ul
            className={`trader-bottom-navigation-list mx-auto max-w-3xl ${
              usesOverflowNavigation ? "trader-bottom-navigation-list--compact" : ""
            }`}
          >
            {primaryNavigation.map((item) => {
              const isCurrent = isCurrentNavigationItem(item.href, currentPath);
              return (
                <li className="min-w-0" key={item.href}>
                  <NavigationLink
                    aria-current={isCurrent ? "page" : undefined}
                    className={`trader-bottom-navigation-link flex h-full min-h-15 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-center text-xs leading-tight font-bold hover:bg-accent-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus ${
                      isCurrent ? "trader-bottom-navigation-link--current" : ""
                    }`}
                    href={item.href}
                  >
                    {item.icon ? <Icon name={item.icon} size={22} /> : null}
                    <span>{item.label}</span>
                  </NavigationLink>
                </li>
              );
            })}
            {usesOverflowNavigation ? (
              <li className="min-w-0">
                <details className="trader-navigation-more h-full">
                  <summary
                    className={`trader-bottom-navigation-link flex h-full min-h-15 min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-center text-xs leading-tight font-bold hover:bg-accent-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus ${
                      overflowContainsCurrent ? "trader-bottom-navigation-link--current" : ""
                    }`}
                  >
                    <span aria-hidden="true" className="text-xl leading-[1.1] tracking-widest">
                      •••
                    </span>
                    <span>{moreNavigationLabel}</span>
                  </summary>
                  <div className="trader-navigation-more-panel">
                    <ul className="grid grid-cols-2 gap-2">
                      {overflowNavigation.map((item) => {
                        const isCurrent = isCurrentNavigationItem(item.href, currentPath);
                        return (
                          <li key={item.href}>
                            <NavigationLink
                              aria-current={isCurrent ? "page" : undefined}
                              className={`trader-navigation-more-link flex min-h-12 items-center gap-3 rounded-lg px-3 py-2 text-sm font-bold focus-visible:outline-2 focus-visible:outline-focus ${
                                isCurrent ? "trader-navigation-more-link--current" : ""
                              }`}
                              href={item.href}
                            >
                              {item.icon ? <Icon name={item.icon} size={20} /> : null}
                              <span>{item.label}</span>
                            </NavigationLink>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </details>
              </li>
            ) : null}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}

/** Root destinations must not appear selected on every route; sections own their descendants. */
function isCurrentNavigationItem(href: string, currentPath: string | undefined): boolean {
  if (currentPath === undefined) return false;
  if (href === "/") return currentPath === href;
  return currentPath === href || currentPath.startsWith(`${href}/`);
}
