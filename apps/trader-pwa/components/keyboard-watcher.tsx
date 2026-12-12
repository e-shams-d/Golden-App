"use client";

import { useEffect } from "react";

/** Elements that bring up the on-screen keyboard when they have focus. */
const TEXT_ENTRY =
  'input:not([type="checkbox"], [type="radio"], [type="file"], [type="button"], [type="submit"], [type="reset"], [type="range"], [type="color"], [type="hidden"]), textarea, [contenteditable]:not([contenteditable="false"])';

/**
 * Marks `<html data-keyboard-open>` while the on-screen keyboard is up, so fixed bars can step
 * aside (`globals.css`).
 *
 * **Focus alone is not the keyboard.** The first version hid the bottom bar whenever a text
 * field had focus. On Android, closing the keyboard with the back button keeps the focus in
 * the field, so the bar stayed hidden over a page with no keyboard and the trader had to tap
 * somewhere to get their navigation back. So this asks two questions: is a text field
 * focused, and has the visible viewport lost a fifth of its height? Both, and only both, mean
 * a keyboard.
 *
 * `visualViewport` is what shrinks on every platform this app runs on: iOS (which does not
 * resize the page), Chrome with `interactive-widget=resizes-content`, Capacitor and the
 * mini-app webviews. Its height is multiplied by its scale, so a pinch-zoom is not mistaken
 * for a keyboard. A desktop with a hardware keyboard never shrinks, so nothing hides there.
 *
 * The tallest height seen without a keyboard is the baseline, and a change of width (a phone
 * turned on its side) starts a new one.
 */
export function KeyboardWatcher() {
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const visibleHeight = () =>
      viewport ? viewport.height * viewport.scale : window.innerHeight;

    let width = window.innerWidth;
    let baseline = visibleHeight();
    let frame = 0;

    const update = () => {
      frame = 0;
      const height = visibleHeight();
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        baseline = height;
      }
      const active = document.activeElement;
      const typing = active instanceof Element && active.matches(TEXT_ENTRY);
      if (!typing || height > baseline) baseline = Math.max(baseline, height);
      root.toggleAttribute("data-keyboard-open", typing && height < baseline * 0.8);
    };
    // Focus moves (out of one field, into the next) arrive as a pair within one task; one
    // frame later the pair has settled, so the bar does not flicker between two fields.
    const schedule = () => {
      if (frame === 0) frame = window.requestAnimationFrame(update);
    };

    viewport?.addEventListener("resize", schedule);
    window.addEventListener("resize", schedule);
    document.addEventListener("focusin", schedule);
    document.addEventListener("focusout", schedule);
    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("focusin", schedule);
      document.removeEventListener("focusout", schedule);
      root.removeAttribute("data-keyboard-open");
    };
  }, []);

  return null;
}
