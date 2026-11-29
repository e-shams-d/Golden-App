import { t } from "@gold/localization";
import { StateView } from "@gold/ui";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="trader-standalone-page">
      <StateView
        actions={
          <Link
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[var(--ink-950)] px-5 py-3 font-bold text-white"
            href="/"
          >
            {t("common.backToHome")}
          </Link>
        }
        description={t("notFound.description")}
        kind="empty"
        title={t("notFound.title")}
      />
    </main>
  );
}
