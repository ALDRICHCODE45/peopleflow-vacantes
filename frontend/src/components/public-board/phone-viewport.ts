"use client";

import * as React from "react";

/**
 * The board's phone range (odd/tasks/public-board-chrome.md S11): below Tailwind's `md` (768 px), the same edge as every
 * `max-md:` class of the board. From 768 px up the board is S6–S10's, unchanged.
 */
export const PHONE_QUERY = "(max-width: 767.98px)";

function subscribe(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(PHONE_QUERY);
  media.addEventListener?.("change", onChange);
  return () => media.removeEventListener?.("change", onChange);
}
function snapshot() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE_QUERY).matches;
}

/**
 * Whether the viewport is in the phone range. Always `false` on the server and during hydration (the HTML is the same for
 * every viewer and every width, S7); layout never depends on it (CSS `max-md:` does), only behaviour: which menu or sheet
 * opens, the scroll lock, the sticky bar hiding.
 */
export function usePhoneViewport(): boolean {
  return React.useSyncExternalStore(subscribe, snapshot, () => false);
}
