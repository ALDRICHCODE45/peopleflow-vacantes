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

/**
 * Phones (below 768 px): the one-line title sits right under the rays' source corner, where they are strongest, so the
 * light look is dimmer there to keep the violet «trabajo.» ≥ 3:1 over every pixel under it (S10/S12 AA). Dark unchanged.
 */
export const BOARD_RAYS_PHONE_LOOKS: { dark: SideRaysLook; light: SideRaysLook } = {
  dark: BOARD_RAYS_LOOKS.dark,
  light: { ...BOARD_RAYS_LOOKS.light, opacity: 0.35 },
};

// Client-only and loaded after hydration: the shared HTML (S7) carries nothing of the effect.
const SideRays = dynamic(() => import("./side-rays").then(module => module.SideRays), { ssr: false });

type Anchor = React.RefObject<HTMLElement | null>;
type Fade = { from: number; to: number };

/**
 * S12 (L30): the share of the layer, from its bottom, that the fade covers at least: a short step under a bright ray reads
 * as a hard horizontal line (the phone's title-to-chips step was ≈ 125 px under rays at full strength). The mask itself is
 * eased (globals.css `pf-board-rays`), so the band's top keeps nearly the full rays and its bottom is already transparent.
 */
export const BOARD_RAYS_FADE_SHARE = { phone: 0.6, wide: 0.4 } as const;

/**
 * S12: how far below the title's bottom the layer reaches at least (phones), or when its end anchor is not rendered
 * (from 768 px up). The phone empty catalog has no count row and hides the count (display: none measures as an all-zero
 * box): ending there collapsed the layer to its top pixel, and before the eased band to a 1 px step under the title.
 */
export const BOARD_RAYS_MIN_TAIL = { phone: 150, wide: 140 } as const;

/** The anchor's bottom in document coordinates, or null when it is not rendered (display: none, or detached). */
function bottomOf(node: HTMLElement | null) {
  if (!node) return null;
  const box = node.getBoundingClientRect();
  if (!box.width && !box.height && !box.top && !box.bottom) return null;
  return Math.round(box.bottom + window.scrollY);
}

/**
 * Absolutely positioned from the page's top edge across the viewport (its containing block is the initial one: nothing
 * above it on the board is positioned), so it never changes any element's box. Full strength down to `fadeFrom`'s bottom,
 * transparent at `fadeTo`'s bottom, where the layer ends (already fully transparent, so its edge never shows). Both
 * anchors must not be sticky (their box is measured in document coordinates). Content painted over it must be positioned (it is a positioned layer earlier in the tree). The fade
 * starts earlier than `fadeFrom` when that would leave a band shorter than `BOARD_RAYS_FADE_SHARE` of the layer (S12).
 *
 * Phones (below 768 px, S11): `compactFadeTo`, when given and rendered, replaces `fadeTo`, so the rays are the backdrop of
 * artboard design/board-mobile/01-compacto-con-marca.html: full behind the header, then dissolving behind the title and the
 * search over the layer's last 60 % (S12), gone by the compact anchor (the count row) and never less than
 * `BOARD_RAYS_MIN_TAIL.phone` under the title. An end anchor that is not rendered is skipped (S12: the empty catalog).
 */
export function BoardRays({ fadeFrom, fadeTo, compactFadeTo }: { fadeFrom: Anchor; fadeTo: Anchor; compactFadeTo?: Anchor }) {
  const [fade, setFade] = React.useState<Fade | null>(null);
  const phone = usePhoneViewport();

  React.useEffect(() => {
    const measure = () => {
      const start = bottomOf(fadeFrom.current);
      if (start === null) return;
      const size = phone ? "phone" : "wide";
      // The first rendered end anchor (phones: the compact one, then the usual one), else the title plus the tail.
      const anchored = (phone ? [compactFadeTo, fadeTo] : [fadeTo]).map(anchor => bottomOf(anchor?.current ?? null)).find(bottom => bottom !== null) ?? null;
      const tail = start + BOARD_RAYS_MIN_TAIL[size];
      const end = anchored === null ? tail : phone ? Math.max(anchored, tail) : Math.max(anchored, start + 1);
      const from = Math.max(0, Math.min(start, end - 1, Math.round(end * (1 - BOARD_RAYS_FADE_SHARE[size]))));
      setFade(old => old && old.from === from && old.to === end ? old : { from, to: end });
    };
    measure();
    // Fonts, the count and the viewport move the anchors; the page's own size changes with them.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const node of [fadeFrom.current, fadeTo.current, compactFadeTo?.current, document.documentElement]) if (node) observer?.observe(node);
    window.addEventListener("resize", measure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); };
  }, [fadeFrom, fadeTo, phone, compactFadeTo]);

  if (!fade) return null;
  return <div aria-hidden="true" data-board-rays=""
    className="pf-board-rays pointer-events-none absolute inset-x-0 top-0 overflow-hidden"
    style={{ height: `${fade.to}px`, "--pf-rays-fade-from": `${fade.from}px`, "--pf-rays-fade-to": `${fade.to}px` } as React.CSSProperties}>
    <SideRays looks={phone ? BOARD_RAYS_PHONE_LOOKS : BOARD_RAYS_LOOKS} className="absolute inset-x-0 top-0 h-[760px] max-md:h-[480px] lg:h-[900px]" />
  </div>;
}
