import { t } from "@gold/localization";
import { StateView } from "@gold/ui";
import Link from "next/link";

export default function OfflinePage() {
  return (
    // `main`, not `div`: the offline screen is standalone — the service worker serves
    // it outside the shell that provides the landmark elsewhere — so without one the
    // document has no body to skip to.
    <main className="trader-standalone-page">
      <StateView
        actions={
          <Link
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--ink-950)] px-5 py-3 font-bold text-white"
            href="/"
          >
            {t("common.retry")}
          </Link>
        }
        description={t("offline.description")}
        kind="error"
        title={t("offline.title")}
      />
    </main>
  );
}
