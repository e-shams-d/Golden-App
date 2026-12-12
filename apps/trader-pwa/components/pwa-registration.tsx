"use client";

import { t } from "@gold/localization";
import { useEffect, useState } from "react";

export function PwaRegistration() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) {
      return undefined;
    }

    let active = true;

    const detectWaitingWorker = (candidate: ServiceWorkerRegistration) => {
      if (active && candidate.waiting) setWaitingWorker(candidate.waiting);
    };

    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((candidate) => {
      detectWaitingWorker(candidate);
      candidate.addEventListener("updatefound", () => {
        candidate.installing?.addEventListener("statechange", () => {
          if (candidate.installing?.state === "installed" && navigator.serviceWorker.controller) {
            detectWaitingWorker(candidate);
          }
        });
      });
    }).catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  if (!waitingWorker) return null;

  const applyUpdate = () => {
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
      once: true,
    });
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  };

  return (
    <aside
      aria-live="polite"
      className="trader-update-notice fixed z-50 mx-auto flex max-w-xl flex-col gap-3 rounded-card border border-default bg-panel p-4 shadow-raised sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="leading-7">{t("pwa.updateAvailable")}</p>
      <button
        className="min-h-11 shrink-0 rounded-control bg-action px-4 font-bold text-inverse"
        onClick={applyUpdate}
        type="button"
      >
        {t("pwa.applyUpdate")}
      </button>
    </aside>
  );
}
