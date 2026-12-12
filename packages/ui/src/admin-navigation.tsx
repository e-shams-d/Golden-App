"use client";

import { useState } from "react";

import { Icon } from "./icon";
import type { NavigationItem } from "./application-shell";

/**
 * The admin console's side navigation, and the one part of it that needed state.
 *
 * **From the large breakpoint it is the sidebar it always was.** Below it (a tablet, a narrow
 * window beside a bank portal) the twelve items used to wrap into three or four rows above every
 * screen, pushing the page's heading half a screen down. They now fold behind one button that
 * names the current section, so the page starts where the person is looking.
 *
 * **The current section is marked by more than a tint**: `aria-current="page"`, the accent text
 * and an accent border on the inline start, which is the bundle `gold-ui` §6 calls `CHOICE`. The
 * gold-50 tint alone is 1.05:1 against white.
 */
export function AdminNavigation({
  navigation,
  navigationLabel,
  menuLabel,
  currentPath,
}: Readonly<{
  navigation: readonly NavigationItem[];
  navigationLabel: string;
  menuLabel: string;
  currentPath?: string | undefined;
}>) {
  const [open, setOpen] = useState(false);
  const current = navigation.find((item) => isCurrent(item.href, currentPath));

  return (
    <nav
      aria-label={navigationLabel}
      className="border-b border-default bg-panel px-4 py-3 lg:min-h-[calc(100dvh-4.5rem)] lg:border-b-0 lg:border-l lg:p-4"
    >
      <button
        aria-controls="admin-navigation-list"
        aria-expanded={open}
        className="flex min-h-10 w-full items-center justify-between gap-3 rounded-control border border-default px-3 font-bold hover:bg-subtle lg:hidden"
        onClick={() => setOpen((shown) => !shown)}
        type="button"
      >
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="text-lg leading-none">
            ☰
          </span>
          {menuLabel}
          {current ? <span className="font-normal text-muted">· {current.label}</span> : null}
        </span>
        <span aria-hidden="true" className="text-sm">
          {open ? "▴" : "▾"}
        </span>
      </button>
      <ul
        className={`admin-nav-panel mt-3 grid-cols-2 gap-1 sm:grid-cols-3 lg:mt-0 lg:grid lg:grid-cols-1 ${
          open ? "grid" : "hidden"
        }`}
        data-open={open}
        id="admin-navigation-list"
      >
        {navigation.map((item) => {
          const here = isCurrent(item.href, currentPath);
          return (
            <li key={item.href}>
              <a
                aria-current={here ? "page" : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-control border-s-4 px-3 py-2 font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
                  here
                    ? "border-accent bg-accent-subtle text-accent"
                    : "border-transparent hover:bg-subtle"
                }`}
                href={item.href}
              >
                {item.icon ? <Icon name={item.icon} /> : null}
                <span>{item.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function isCurrent(href: string, currentPath: string | undefined): boolean {
  if (currentPath === undefined) return false;
  if (href === "/") return currentPath === href;
  return currentPath === href || currentPath.startsWith(`${href}/`);
}
