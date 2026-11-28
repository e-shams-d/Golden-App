import { t } from "@gold/localization";
import { StateView } from "@gold/ui";

export default function Loading() {
  return (
    <main className="trader-standalone-page">
      <StateView
        description={t("state.loading.description")}
        kind="loading"
        title={t("state.loading.title")}
      />
    </main>
  );
}
