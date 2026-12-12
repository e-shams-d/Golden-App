"use client";

import { t } from "@gold/localization";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { AdminDialog } from "./admin-dialog";

/**
 * Keyboard shortcuts for the people who live in this console all day.
 *
 * **Deliberately few, and none of them acts.** `/` focuses the page's search, `g` then a letter
 * opens a section, `?` lists them. Nothing here approves, rejects, sends or confirms: a financial
 * command is never one key away (doc 21 §5.1, "Enter never fires a financial command without a
 * confirmation step"), and a single-letter shortcut is exactly how somebody typing in the wrong
 * window would fire one.
 *
 * Ignored while a person is typing in a field, while a modifier is held (so the browser's and the
 * screen reader's own shortcuts keep working), and while a dialog is open.
 *
 * **Keys are matched by where they are, not only by what they type.** Staff here type Persian, and
 * with the Persian layout active the key printed G types «گ», H types «ا» and `?` types «؟». So a
 * letter matches either its character or its physical key (`KeyboardEvent.code`), the way the
 * keycaps in Iran carry both alphabets. A checkbox or a radio with focus is not typing: the
 * selection checkboxes in a table keep the shortcuts working.
 */
const SECTIONS = [
  { key: "h", code: "KeyH", href: "/", label: "admin.nav.dashboard" },
  { key: "r", code: "KeyR", href: "/requests", label: "admin.nav.requests" },
  { key: "b", code: "KeyB", href: "/batches", label: "admin.nav.batches" },
  { key: "t", code: "KeyT", href: "/traders", label: "admin.nav.traders" },
  { key: "o", code: "KeyO", href: "/gold-orders", label: "gold.nav" },
  { key: "n", code: "KeyN", href: "/notifications", label: "notifications.nav" },
] as const;

/** Input types that take no text, so a key pressed on them is not somebody typing. */
const NOT_TEXT = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return !NOT_TEXT.has(target.type);
  return (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

const isSlash = (event: KeyboardEvent) =>
  event.key === "/" || (event.code === "Slash" && !event.shiftKey);
const isQuestion = (event: KeyboardEvent) =>
  event.key === "?" || event.key === "؟" || (event.code === "Slash" && event.shiftKey);
const isG = (event: KeyboardEvent) =>
  event.key === "g" || event.key === "G" || event.key === "گ" || event.code === "KeyG";

export function KeyboardShortcuts() {
  const router = useRouter();
  const [helpOpen, setHelpOpen] = useState(false);
  const pendingG = useRef<number | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.isComposing || event.repeat) return;
      if (isTyping(event.target)) return;
      if (document.querySelector("dialog[open]") !== null) return;

      if (pendingG.current !== null) {
        window.clearTimeout(pendingG.current);
        pendingG.current = null;
        const section = SECTIONS.find(
          (candidate) => candidate.key === event.key.toLowerCase() || candidate.code === event.code,
        );
        if (section) {
          event.preventDefault();
          router.push(section.href);
        }
        return;
      }

      if (isSlash(event)) {
        const search = document.querySelector<HTMLInputElement>("[data-page-search]");
        if (search) {
          event.preventDefault();
          search.focus();
          search.select();
        }
        return;
      }
      if (isQuestion(event)) {
        event.preventDefault();
        setHelpOpen(true);
        return;
      }
      if (isG(event)) {
        pendingG.current = window.setTimeout(() => {
          pendingG.current = null;
        }, 1200);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  return (
    <>
      {/* Discoverable without knowing to press `?`: a keyboard user and a mouse user both find
          the list here. */}
      <button
        aria-label={t("adminUi.shortcutsTitle")}
        className="admin-press inline-flex min-h-9 min-w-9 items-center justify-center rounded-control border border-default font-mono text-sm font-bold hover:bg-subtle"
        onClick={() => setHelpOpen(true)}
        title={t("adminUi.shortcutsTitle")}
        type="button"
      >
        ?
      </button>
      <AdminDialog onClose={() => setHelpOpen(false)} open={helpOpen} title={t("adminUi.shortcutsTitle")}>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-3">
        <Shortcut keys={["/"]} label={t("adminUi.shortcutSearch")} />
        <Shortcut keys={["?"]} label={t("adminUi.shortcutHelp")} />
        <Shortcut keys={["Esc"]} label={t("adminUi.shortcutEscape")} />
        {SECTIONS.map((section) => (
          <Shortcut
            key={section.key}
            keys={["g", section.key]}
            label={t("adminUi.shortcutOpen").replace("{section}", t(section.label))}
          />
        ))}
      </dl>
      <p className="mt-4 text-sm leading-6 text-muted">{t("adminUi.shortcutsNote")}</p>
      <div className="mt-6">
        <button
          className="admin-press inline-flex min-h-10 items-center rounded-control border border-default bg-panel px-5 font-bold hover:bg-subtle"
          data-autofocus=""
          onClick={() => setHelpOpen(false)}
          type="button"
        >
          {t("adminUi.close")}
        </button>
      </div>
      </AdminDialog>
    </>
  );
}

function Shortcut({ keys, label }: Readonly<{ keys: readonly string[]; label: string }>) {
  return (
    <>
      <dt className="flex gap-1" dir="ltr">
        {keys.map((key, index) => (
          <kbd
            className="min-w-7 rounded-control border border-default bg-subtle px-2 py-0.5 text-center font-mono text-sm"
            key={index}
          >
            {key}
          </kbd>
        ))}
      </dt>
      <dd>{label}</dd>
    </>
  );
}
