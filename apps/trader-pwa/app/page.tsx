import { t } from "@gold/localization";
import { EntryPanel } from "../components/entry-panel";
import { TraderShell } from "../components/trader-shell";

export default function TraderHomePage() {
  return (
    <TraderShell>
      <section className="rounded-3xl bg-[var(--ink-950)] p-6 text-white shadow-[var(--shadow-raised)] sm:p-8">
        <p className="text-sm font-bold text-[var(--gold-100)]">{t("trader.welcome")}</p>
        <h1 className="mt-2 text-3xl font-black leading-tight">{t("trader.shellTitle")}</h1>
        <p className="mt-4 max-w-prose leading-8 text-white/85">{t("trader.shellDescription")}</p>
      </section>

      {/* The entry panel owns the session-aware next step. Keeping the actions there means a
          signed-out visitor sees only sign-in/onboarding, while a signed-in trader gets the
          frequent workflows instead of implementation scaffolding. */}
      <EntryPanel />
    </TraderShell>
  );
}
