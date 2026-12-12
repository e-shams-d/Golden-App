"use client";

import { t } from "@gold/localization";
import { Icon } from "@gold/ui";
import { useState, useSyncExternalStore } from "react";

/**
 * Hands the published result card to another app (a messenger, mail) through the phone's own
 * share sheet.
 *
 * **What leaves is the card the centre published, and nothing else.** The card is the
 * artefact the platform produces for forwarding: the route that serves it keeps superseded
 * cards downloadable precisely because "a card the trader already downloaded and forwarded"
 * must stay accountable (`trader_publications.own_share_file`). So this button adds no new
 * disclosure. It shares the same file the download link saves. It composes no text of its
 * own: no amount, IBAN or name is put into the message by this screen.
 *
 * Shown only where the browser can share a file (`navigator.canShare({ files })`): Chrome on
 * Android, Safari on iOS, and the installed app. Elsewhere it is absent rather than disabled,
 * and the download link beside it remains the way. It is decided after mount, because the
 * server cannot know, and rendering it there would make the first paint disagree with the
 * hydrated one; `useSyncExternalStore` gives the server snapshot (false) first and the
 * browser's answer after hydration.
 */
export function ShareCardButton({ path }: Readonly<{ path: string }>) {
  const supported = useSyncExternalStore(noSubscription, canShareFiles, () => false);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  if (!supported) return null;

  async function share() {
    setState("busy");
    try {
      const response = await fetch(path, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      const file = new File([blob], filenameFrom(response.headers.get("content-disposition")), {
        type: blob.type || "application/octet-stream",
      });
      if (!navigator.canShare({ files: [file] })) throw new Error("unshareable");
      await navigator.share({ files: [file], title: t("result.title") });
      setState("idle");
    } catch (error) {
      // The person closing the share sheet is not a failure.
      setState(error instanceof DOMException && error.name === "AbortError" ? "idle" : "failed");
    }
  }

  return (
    <>
      <button
        aria-busy={state === "busy"}
        className="inline-flex min-h-11 items-center gap-2 rounded-control bg-action px-4 py-2 text-sm font-bold text-inverse disabled:opacity-60"
        disabled={state === "busy"}
        onClick={share}
        type="button"
      >
        <Icon name="share" size={18} />
        {state === "busy" ? t("result.sharing") : t("result.shareCard")}
      </button>
      {state === "failed" ? (
        <span className="basis-full text-sm text-danger" role="alert">
          {t("result.shareFailed")}
        </span>
      ) : null}
    </>
  );
}

function noSubscription(): () => void {
  return () => undefined;
}

/** A probe file: `canShare` answers for the kind of payload, not for these bytes. */
function canShareFiles(): boolean {
  if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
  return navigator.canShare({ files: [new File([""], "card.png", { type: "image/png" })] });
}

function filenameFrom(disposition: string | null): string {
  const match = disposition ? /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition) : null;
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  return "result-card";
}
