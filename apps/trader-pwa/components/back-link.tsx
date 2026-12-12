import Link from "next/link";

/**
 * The way back from a detail screen, where a phone's app bar puts it: above the title, at the
 * start edge, with an arrow.
 *
 * Detail screens used to place a bordered "back to the list" button beside the title, which
 * on a phone wrapped under it and read as one more action on the record. This is a link with
 * a 44px target, so it is clearly navigation and nothing else.
 *
 * The arrow is `→`: in a right-to-left screen, back points to the start, which is the right.
 * Arrows do not mirror under bidi (gold-ui §3), so it is written as it should appear, and it
 * is hidden from assistive technology because the text already says where it goes.
 */
export function BackLink({ href, label }: Readonly<{ href: string; label: string }>) {
  return (
    <Link
      className="-ms-2 mb-1 inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-sm font-bold text-accent hover:bg-accent-subtle"
      href={href}
    >
      <span aria-hidden="true" className="text-lg leading-none">
        →
      </span>
      {label}
    </Link>
  );
}
