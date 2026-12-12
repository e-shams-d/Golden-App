import { t } from "@gold/localization";
import { EntryPanel } from "../components/entry-panel";
import { TraderShell } from "../components/trader-shell";

export default function TraderHomePage() {
  return (
    <TraderShell>
      {/* Compact on a phone, so the frequent tasks below start inside the first screen rather
          than under a welcome that filled it. A flat card: doc 21 §3.6 keeps shadows for
          surfaces that float. */}
      <section className="rounded-card bg-action p-5 text-inverse sm:p-8">
        <p className="text-sm font-bold text-accent-inverse">{t("trader.welcome")}</p>
        <h1 className="mt-1 text-2xl font-black leading-tight sm:text-3xl">{t("trader.shellTitle")}</h1>
        <p className="mt-3 max-w-prose text-sm leading-7 text-inverse/85 sm:text-base sm:leading-8">
          {t("trader.shellDescription")}
        </p>
      </section>

      {/* The entry panel owns the session-aware next step. Keeping the actions there means a
          signed-out visitor sees only sign-in/onboarding, while a signed-in trader gets the
          frequent workflows instead of implementation scaffolding. */}
      <EntryPanel />
    </TraderShell>
  );
}
