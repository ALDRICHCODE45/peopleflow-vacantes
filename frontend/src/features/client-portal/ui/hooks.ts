"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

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

/**
 * Pixels the on-screen keyboard covers. iOS and Android draw it over the page without resizing it, so a panel stuck to
 * the bottom would leave its text field and its button underneath.
 */
export function useKeyboardInset(active: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return;
    const measure = () => {
      // Zooming in also shrinks the visual viewport; that is not a keyboard.
      const covered = viewport.scale > 1.01 ? 0 : window.innerHeight - viewport.height - viewport.offsetTop;
      setInset(covered > 80 ? Math.round(covered) : 0);
    };
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      setInset(0);
    };
  }, [active]);
  return inset;
}

/** A short tap in the hand when an answer is in. Phones without it, and iOS, just skip it. */
export function buzz(ms: number) {
  try { navigator.vibrate?.(ms); } catch { /* not available */ }
}
