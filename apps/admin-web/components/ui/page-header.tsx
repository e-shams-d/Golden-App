import { t } from "@gold/localization";
import Link from "next/link";
import type { ReactNode } from "react";

export type Crumb = Readonly<{ href: string; label: string }>;

/**
 * The top of every admin screen: where you are, what this is, and what you can do here.
 *
 * **The trail starts at the dashboard and ends before the current page**, which is the heading
 * right under it. It is a `nav` labelled «مسیر صفحه» with an ordered list, the pattern screen
 * readers announce as a breadcrumb. On a detail page its last link is the way back to the list,
 * so a separate "back" button is not needed. Pass `crumbs={[]}` for a screen one step below the
 * dashboard, and leave it out on the dashboard itself.
 *
 * The separator is `←`: in a right-to-left trail the next step is to the left, and arrows do not
 * mirror under bidi (`gold-ui` §3).
 *
 * `titleId` puts an id on the `<h1>` for a section that is labelled by it (`aria-labelledby`).
 */
export function PageHeader({
  title,
  description,
  crumbs,
  actions,
  meta,
  titleId,
}: Readonly<{
  title: ReactNode;
  titleId?: string;
  description?: ReactNode;
  crumbs?: readonly Crumb[];
  actions?: ReactNode;
  meta?: ReactNode;
}>) {
  return (
    <header className="mb-6">
      {crumbs !== undefined ? (
        <nav aria-label={t("adminUi.breadcrumb")} className="mb-2">
          <ol className="flex flex-wrap items-center gap-1 text-sm text-muted">
            <li>
              <Link className="rounded-control px-1 hover:text-primary hover:underline" href="/">
                {t("admin.nav.dashboard")}
              </Link>
            </li>
            {crumbs.map((crumb) => (
              <li className="flex items-center gap-1" key={crumb.href}>
                <span aria-hidden="true">←</span>
                <Link className="rounded-control px-1 hover:text-primary hover:underline" href={crumb.href}>
                  {crumb.label}
                </Link>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-black" id={titleId}>
            {title}
          </h1>
          {meta ? <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">{meta}</div> : null}
          {description ? (
            <p className="mt-2 max-w-3xl leading-7 text-muted">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
