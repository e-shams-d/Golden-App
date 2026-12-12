"use client";

import { t } from "@gold/localization";
import { StateView } from "@gold/ui";

export default function ErrorBoundary({
  error,
  reset,
}: Readonly<{ error: Error & { digest?: string }; reset: () => void }>) {
  return (
    <main className="trader-standalone-page">
      <StateView
        actions={
          <button
            className="inline-flex min-h-12 items-center justify-center rounded-control bg-action px-4 py-3 font-bold text-inverse"
            onClick={reset}
            type="button"
          >
            {t("common.retry")}
          </button>
        }
        description={t("state.error.description")}
        kind="error"
        requestId={error.digest}
        title={t("state.error.title")}
      />
    </main>
  );
}
