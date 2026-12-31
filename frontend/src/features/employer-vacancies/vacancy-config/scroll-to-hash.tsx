"use client";

import { useEffect } from "react";

const SETTLED_MS = 5000, HANDS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** Takes to the part of the page that the address names, and stays with it while what is above is still loading and pushes it
    down. It lets go as soon as somebody moves the page by themselves. */
export function ScrollToHash() {
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target?.parentElement) return;
    const go = () => target.scrollIntoView({ block: "start" }), watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(go);
    const stop = () => { watch?.disconnect(); clearTimeout(timer); for (const hand of HANDS) window.removeEventListener(hand, stop); };
    const timer = setTimeout(stop, SETTLED_MS);
    for (const hand of HANDS) window.addEventListener(hand, stop, { passive: true });
    go(); for (const part of target.parentElement.children) watch?.observe(part);
    return stop;
  }, []);
  return null;
}
