"use client";
import { useEffect, useRef } from "react";

const NEWS = "pf-news";
/** The bell has something new, or somebody opens one of its notices: what is on screen may be from before. */
export function tellNews() { window.dispatchEvent(new Event(NEWS)); }

/** Reads again when there is something new; and, where nothing else does it, when the person comes back to the page. */
export function useNews(read: () => void, onReturn = false) {
  const latest = useRef(read);
  useEffect(() => { latest.current = read; });
  useEffect(() => {
    const onNews = () => latest.current(), onVisible = () => { if (onReturn && document.visibilityState === "visible") latest.current(); };
    window.addEventListener(NEWS, onNews); document.addEventListener("visibilitychange", onVisible);
    return () => { window.removeEventListener(NEWS, onNews); document.removeEventListener("visibilitychange", onVisible); };
  }, [onReturn]);
}
