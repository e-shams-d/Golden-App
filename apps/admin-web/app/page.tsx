import { t } from "@gold/localization";

import { AdminShell } from "../components/admin-shell";
import { QueueIndexPanel } from "../components/queue-index";
import { SessionPanel } from "../components/session-panel";
import { PageHeader } from "../components/ui/page-header";

export default function AdminHomePage() {
  return (
    <AdminShell>
      {/* The dashboard opens on the work, not on the foundation. The M1 scaffolding that used to
          lead this page (a milestone label, a note that display states are only UX, a link to the
          state gallery) was for the people building the console; the people using it start
          from their queues. The gallery is still at `/states/*` for whoever needs it. */}
      <PageHeader description={t("admin.queueDescription")} title={t("admin.nav.dashboard")} />

      {/* The one part of this page that differs by session, and the only thing
          `UI-LOGIN-001` has to assert against. Everything below renders
          identically for an administrator and a stranger. */}
      <SessionPanel />

      <section aria-labelledby="queue-heading" className="mt-6">
        <h2 className="text-xl font-black" id="queue-heading">
          {t("admin.queueTitle")}
        </h2>
        {/*
          M11 Screens slice 2. Four invented queue names and an em dash stood here for eleven
          milestones, with a screen-reader note saying the count had not been received. That was
          honest then and false now: sixteen queues have routes, the counts are the server's, and
          none of the four names was one §19.2 gives.

          The dashboard is already where an authenticated person arrives and is already the one
          navigation item that carries no permission, so a second landing surface would be two
          pages competing to be the place work is found.
        */}
        <QueueIndexPanel />
      </section>
    </AdminShell>
  );
}
