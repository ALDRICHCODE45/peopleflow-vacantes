"use client";

import * as React from "react";

/**
 * The board's phone range (odd/tasks/public-board-chrome.md S11): below Tailwind's `md` (768 px), the same edge as every
 * `max-md:` class of the board. From 768 px up the board is S6–S10's, unchanged.
 */
export const PHONE_QUERY = "(max-width: 767.98px)";

/** Below Tailwind's `lg` (64rem, so it follows the browser's text size like the `max-lg:` classes): the vacancy's reading layout. */
export const READING_QUERY = "(max-width: 63.99rem)";

/** `false` on the server and during hydration, then whether the query matches. */
function useMediaQuery(query: string): boolean {
  const subscribe = React.useCallback((onChange: () => void) => {
    if (typeof window.matchMedia !== "function") return () => {};
    const media = window.matchMedia(query);
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, [query]);
  return React.useSyncExternalStore(subscribe, () => typeof window.matchMedia === "function" && window.matchMedia(query).matches, () => false);
}

/**
 * Whether the viewport is in the phone range. Always `false` on the server and during hydration (the HTML is the same for
 * every viewer and every width, S7); layout never depends on it (CSS `max-md:` does), only behaviour: which menu or sheet
 * opens, the scroll lock, the sticky bar hiding.
 */
export function usePhoneViewport(): boolean {
  return useMediaQuery(PHONE_QUERY);
}

/** Whether the vacancy reads in one column (odd/tasks/vacancy-phone.md S3). Behaviour only, like `usePhoneViewport`. */
export function useReadingViewport(): boolean {
  return useMediaQuery(READING_QUERY);
}
