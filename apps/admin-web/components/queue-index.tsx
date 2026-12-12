"use client";

import { queueLabel, t, toPersianDigits } from "@gold/localization";
import { StateView } from "@gold/ui";
import Link from "next/link";
import { useEffect, useState } from "react";

import { listQueues, type QueueListing } from "../src/queues";
import { TableSkeleton } from "./ui/table-skeleton";

/**
 * The per-role landing surface §10.3 asks for: every queue that is this person's, with how much is
 * waiting in it.
 *
 * M11 Screens, slice 2. Until now this section of the dashboard rendered **four invented queue
 * names and an em dash**, with a screen-reader note saying «تعداد هنوز دریافت نشده است». That was
 * honest for eleven milestones and is now simply false — the routes exist, the counts are the
 * server's, and none of the four names was one §19.2 gives.
 *
 * **The list is the server's answer, not a filter applied here.** `GET /api/v1/queues` returns only
 * the queues whose own grant the session holds. §20.1 `:2114` — frontend visibility is not
 * authorization — so this is not the control; the control is that each queue's route refuses a
 * caller without its grant, which `tests/integration/test_queue_index.py` asserts.
 *
 * **An empty list is a sentence, not a blank panel.** A person holding no queue grant sees "none of
 * these are yours", which is true. The alternative — an empty grid — is indistinguishable from a
 * failed load, and this project has been bitten by that shape before.
 */

type Phase =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly items: readonly QueueListing[]; readonly total: number }
  | { readonly kind: "failed" };

export function QueueIndexPanel() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });

  // Set from the promise callback rather than after an await in the effect body:
  // `react-hooks/set-state-in-effect` refuses the second shape, and the abort is the other half —
  // leaving the page mid-request must not set state on a component that is gone.
  useEffect(() => {
    const controller = new AbortController();
    listQueues(controller.signal)
      .then((index) => setPhase({ kind: "ready", items: index.items, total: index.total }))
      .catch(() => {
        if (!controller.signal.aborted) setPhase({ kind: "failed" });
      });
    return () => controller.abort();
  }, []);

  if (phase.kind === "loading") {
    return (
      <div className="mt-4">
        <TableSkeleton columns={4} label={t("state.loading.title")} rows={2} />
      </div>
    );
  }

  if (phase.kind === "failed") {
    return (
      <StateView
        description={t("admin.queueFailed")}
        headingLevel={3}
        kind="error"
        title={t("admin.queueFailedTitle")}
      />
    );
  }

  if (phase.items.length === 0) {
    return (
      <StateView
        description={t("admin.queueEmptyDescription")}
        headingLevel={3}
        kind="empty"
        title={t("admin.queueEmptyTitle")}
      />
    );
  }

  return (
    <>
      {/* Announced, not only drawn. The sum across a person's own queues is the number they act
          on — "is there anything for me today" — and it is deliberately not a system-wide total:
          two roles asking get different answers because they have different work. */}
      <p aria-live="polite" className="mt-1 text-sm text-muted">
        {toPersianDigits(t("queues.total").replace("{count}", String(phase.total)))}
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {phase.items.map((listing) => (
          // The whole card opens the queue: the link is stretched over it, so the target is the
          // card a person aims at, not a small button inside it. One link per card, named after
          // its queue, so a screen reader's list of links says where each one goes.
          <article
            className={`relative rounded-card border bg-panel p-4 transition-colors hover:border-accent hover:bg-raised ${
              listing.waiting > 0 ? "border-default" : "border-default text-muted"
            }`}
            key={listing.name}
          >
            <h3 className="font-bold leading-6">{queueLabel(listing.name)}</h3>
            <p
              aria-hidden="true"
              className={`mt-3 text-3xl font-black tabular-nums ${listing.waiting > 0 ? "text-primary" : ""}`}
            >
              {toPersianDigits(listing.waiting)}
            </p>
            {/* The count is repeated in words for a screen reader, because a bare numeral in a
                card says nothing about what it counts. */}
            <p className="sr-only">
              {t("admin.queueWaiting").replace("{count}", toPersianDigits(listing.waiting))}
            </p>
            <Link
              aria-label={t("adminUi.openQueue").replace("{queue}", queueLabel(listing.name))}
              className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-accent after:absolute after:inset-0 after:rounded-card after:content-['']"
              href={`/queues/${listing.name}`}
            >
              {t("admin.queueOpen")}
              <span aria-hidden="true">←</span>
            </Link>
          </article>
        ))}
      </div>
    </>
  );
}
