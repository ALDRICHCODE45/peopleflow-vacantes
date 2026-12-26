"use client";

import { useEffect, useState } from "react";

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
