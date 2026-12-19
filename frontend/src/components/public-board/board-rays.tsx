"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import type { SideRaysLook } from "./side-rays";
import { usePhoneViewport } from "./phone-viewport";

/**
 * The board's signature (odd/tasks/public-board-chrome.md S10, artboard design/board-signature/04-side-rays.html): React
 * Bits «Side Rays» from the viewport's top-right corner, behind the header and the hero, faded out before the filter row.
 * Brand violets: dark #B266FF / #9336EA; light #7B22C9 / #5B1899 in the effect's light mode at 0.75, so the violet word of
 * the headline keeps ≥ 3:1 over them.
 */
export const BOARD_RAYS_LOOKS: { dark: SideRaysLook; light: SideRaysLook } = {
  dark: { rayColor1: "#B266FF", rayColor2: "#9336EA" },
  light: { rayColor1: "#7B22C9", rayColor2: "#5B1899", lightMode: true, opacity: 0.75 },
};

// Client-only and loaded after hydration: the shared HTML (S7) carries nothing of the effect.
const SideRays = dynamic(() => import("./side-rays").then(module => module.SideRays), { ssr: false });

type Anchor = React.RefObject<HTMLElement | null>;
type Fade = { from: number; to: number };

/**
 * Absolutely positioned from the page's top edge across the viewport (its containing block is the initial one: nothing
 * above it on the board is positioned), so it never changes any element's box. Full strength down to `fadeFrom`'s bottom,
 * transparent at `fadeTo`'s bottom, and clipped there. Both anchors must not be sticky (their box is measured in document
 * coordinates). Content painted over it must be positioned (it is a positioned layer earlier in the tree).
 *
 * Phones (below 768 px, S11): `compactFadeTo`, when given, replaces `fadeTo`, so the rays are the ≈ 200 px backdrop of
 * artboard design/board-mobile/01-compacto-con-marca.html (full behind the header and the one-line title, gone at the chips).
 */
export function BoardRays({ fadeFrom, fadeTo, compactFadeTo }: { fadeFrom: Anchor; fadeTo: Anchor; compactFadeTo?: Anchor }) {
  const [fade, setFade] = React.useState<Fade | null>(null);
  const phone = usePhoneViewport();
  const endAnchor = phone && compactFadeTo ? compactFadeTo : fadeTo;

  React.useEffect(() => {
    const measure = () => {
      const from = fadeFrom.current;
      const to = endAnchor.current;
      if (!from || !to) return;
      const start = Math.round(from.getBoundingClientRect().bottom + window.scrollY);
      const end = Math.max(start + 1, Math.round(to.getBoundingClientRect().bottom + window.scrollY));
      setFade(old => old && old.from === start && old.to === end ? old : { from: start, to: end });
    };
    measure();
    // Fonts, the count and the viewport move the anchors; the page's own size changes with them.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const node of [fadeFrom.current, endAnchor.current, document.documentElement]) if (node) observer?.observe(node);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [fadeFrom, endAnchor]);

  if (!fade) return null;
  return <div aria-hidden="true" data-board-rays=""
    className="pf-board-rays pointer-events-none absolute inset-x-0 top-0 overflow-hidden"
    style={{ height: `${fade.to}px`, "--pf-rays-fade-from": `${fade.from}px`, "--pf-rays-fade-to": `${fade.to}px` } as React.CSSProperties}>
    <SideRays looks={BOARD_RAYS_LOOKS} className="absolute inset-x-0 top-0 h-[760px] max-md:h-[480px] lg:h-[900px]" />
  </div>;
}
