"use client";

import { useSyncExternalStore } from "react";

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    onChange => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** From 1024 px the list and the candidate are side by side, and panels open in the middle. */
export const useWide = () => useMedia("(min-width: 1024px)");

const never = () => () => {};

/** The reader's own time zone; the server, which cannot know it, writes the agency's. */
export const useZone = () => useSyncExternalStore(never, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => "America/Mexico_City");

/** A short tap in the hand when an answer is in. Phones without it, and iOS, just skip it. */
export function buzz(ms: number) {
  try { navigator.vibrate?.(ms); } catch { /* not available */ }
}
