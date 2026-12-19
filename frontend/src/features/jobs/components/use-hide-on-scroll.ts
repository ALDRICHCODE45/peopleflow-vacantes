"use client";

import * as React from "react";

/** Scroll distance (px) in one direction before the bar changes state, so a jittery finger does not flicker it. */
export const HIDE_ON_SCROLL_THRESHOLD = 8;

/**
 * S11's sticky search on phones (odd/tasks/public-board-chrome.md, artboard 01 frames f/g; nngroup «partially persistent»
 * sticky headers): while `enabled` (the phone range) it follows the scroll direction, and the caller hides the bar while it
 * is stuck and the page goes down; going up brings it back. The direction is tracked before the bar sticks, so the scroll
 * that sticks it already hides it. Only state: the CSS decides what hiding looks like (and nothing moves with reduced
 * motion). Passive listener, no layout reads.
 */
export function useScrollingDown(enabled: boolean): boolean {
  const [hidden, setHidden] = React.useState(false);
  React.useEffect(() => {
    if (!enabled) return;
    let anchor = window.scrollY;
    let down = false;
    const onScroll = () => {
      const y = window.scrollY;
      // The anchor follows the page while it keeps going the same way, so the threshold counts from the turning point.
      if (down ? y > anchor : y < anchor) { anchor = y; return; }
      if (Math.abs(y - anchor) < HIDE_ON_SCROLL_THRESHOLD) return;
      down = y > anchor;
      anchor = y;
      setHidden(down);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); setHidden(false); };
  }, [enabled]);
  return enabled && hidden;
}
