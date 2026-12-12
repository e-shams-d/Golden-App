import { t } from "@gold/localization";
import { StateView } from "@gold/ui";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="trader-standalone-page">
      <StateView
        actions={
          <Link
            className="inline-flex min-h-12 items-center justify-center rounded-control bg-action px-5 py-3 font-bold text-inverse"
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
