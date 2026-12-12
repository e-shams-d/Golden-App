"use client";

import { Icon } from "@gold/ui";
import { useState, type ReactNode } from "react";

/**
 * A "+ add" control that opens the form for a new item, placed above a list.
 *
 * On the gold-orders and beneficiaries screens the whole creation form stood above the list,
 * so a goldsmith coming back to check an order's status scrolled past four empty fields
 * first. Folded, the form is one 48px row and the list starts inside the first screen.
 *
 * `forceOpen` keeps it open while the list is empty: someone with nothing yet came to add
 * something, and a folded form over an empty state would be one more tap for no reason. It
 * also stays open after a successful add, because the result message is inside it.
 *
 * Native `<details>`, so it opens with Enter or Space and announces expanded/collapsed with
 * no ARIA of its own.
 */
export function CreateDisclosure({
  label,
  forceOpen = false,
  children,
}: Readonly<{ label: string; forceOpen?: boolean; children: ReactNode }>) {
  const [opened, setOpened] = useState(false);
  const open = opened || forceOpen;
  return (
    <details
      className="trader-create-disclosure mt-6"
      onToggle={(event) => setOpened(event.currentTarget.open)}
      open={open}
    >
      <summary
        // While forced open there is nothing to fold away to; a click that closed it would
        // leave the element and this component disagreeing about whether it is open.
        onClick={(event) => {
          if (forceOpen) event.preventDefault();
        }}
        className={`flex min-h-12 cursor-pointer list-none items-center justify-center gap-2 rounded-control border border-dashed border-accent px-5 py-3 font-bold text-accent transition-colors hover:bg-accent-subtle [&::-webkit-details-marker]:hidden ${
          open ? "bg-accent-subtle" : "bg-panel"
        }`}
      >
        <Icon name={open ? "cross" : "plus"} size={20} />
        {label}
      </summary>
      <div className="trader-create-disclosure-body mt-3">{children}</div>
    </details>
  );
}
