"use client";
import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { EASE, play, still } from "./motion";

/** More than these at once is not a movement, it is another list; and with more than these it is not worth measuring. */
const MOST = 60, MOST_MEASURED = 400;
type Place = { /** In its own scroller: moving it is not moving the list. */ x: number; y: number; scroller: Element; /** In the page, to go from one column to another. */ page: { x: number; y: number } };
const near = ({ top, bottom }: DOMRect) => bottom > -200 && top < window.innerHeight + 200;
type Move = { item: HTMLElement; isNew: boolean; frames: Keyframe[]; /** Its box, when it goes from one scroller to another. */ over?: DOMRect };
const SCROLLER = '[data-settle-box], [data-slot="scroll-area-viewport"]';

/** From one column to another it goes over everything, as a copy: each column cuts what is outside of it. */
function fly(item: HTMLElement, { left, top, width, height }: DOMRect, frames: Keyframe[]): void {
  const copy = item.cloneNode(true) as HTMLElement;
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  for (const one of [copy, ...copy.querySelectorAll("[id]")]) one.removeAttribute("id");
  delete copy.dataset.settle;
  Object.assign(copy.style, { position: "fixed", left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, margin: "0", zIndex: "40", pointerEvents: "none", listStyle: "none" });
  document.body.append(copy);
  const flight = play(copy, frames, 300, EASE.out), waiting = play(item, [{ opacity: 0 }, { opacity: 0, offset: 0.94 }, { opacity: 1 }], 300, "linear");
  const land = () => { copy.remove(); waiting?.cancel(); };
  if (flight) { flight.onfinish = land; flight.oncancel = land; } else land();
}

/**
 * A list that settles: what changes place goes there, what is new comes in softly and the rest makes room. Mark each item with
 * `data-settle="<id>"` inside `box`; the same id in another column is the same thing that moved. `off`: while somebody is dragging,
 * their hand is the one that moves things. Answers how to say where something was let go, so it comes from there.
 */
export function useSettle(box: RefObject<HTMLElement | null>, off = false): (id: string, at: { left: number; top: number } | null | undefined) => void {
  const before = useRef<Map<string, Place> | null>(null), dropped = useRef<{ id: string; x: number; y: number; at: number } | null>(null);
  useLayoutEffect(() => {
    const list = box.current;
    if (!list || typeof list.animate !== "function") return;
    const items = [...list.querySelectorAll<HTMLElement>("[data-settle]")];
    if (items.length > MOST_MEASURED) { before.current = null; return; }
    const was = before.current, now = new Map<string, Place>(), boxes = items.map(item => item.getBoundingClientRect()), corners = new Map<Element, { x: number; y: number }>();
    items.forEach((item, index) => {
      const own = item.parentElement?.closest(SCROLLER), scroller = own && list.contains(own) ? own : list;
      let corner = corners.get(scroller);
      if (!corner) { const { left, top } = scroller.getBoundingClientRect(); corners.set(scroller, corner = { x: left - scroller.scrollLeft, y: top - scroller.scrollTop }); }
      const { left, top } = boxes[index];
      now.set(item.dataset.settle!, { x: left - corner.x, y: top - corner.y, scroller, page: { x: left, y: top } });
    });
    before.current = now;
    if (!was || off || still()) return;
    const hand = dropped.current && performance.now() - dropped.current.at < 400 ? dropped.current : null;
    const moves = items.flatMap((item, index): Move[] => {
      if (!near(boxes[index])) return [];
      const id = item.dataset.settle!, from = was.get(id), to = now.get(id)!;
      if (!from) return [{ item, isNew: true, frames: [{ opacity: 0, transform: "scale(0.97)" }, { opacity: 1, transform: "none" }] }];
      const other = from.scroller !== to.scroller, start = hand?.id === id && other ? hand : from.page;
      const dx = other ? start.x - to.page.x : from.x - to.x, dy = other ? start.y - to.page.y : from.y - to.y;
      return Math.abs(dx) > 1 || Math.abs(dy) > 1 ? [{ item, isNew: false, over: other ? boxes[index] : undefined, frames: [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }] }] : [];
    });
    if (moves.length) dropped.current = null;
    // Many new ones at once is a list that has just loaded or was filtered.
    if (moves.length > MOST || moves.filter(({ isNew }) => isNew).length > Math.max(3, was.size / 2)) return;
    for (const { item, frames, over } of moves) { if (over) fly(item, over, frames); else play(item, frames, 260, EASE.out); }
  });
  return useCallback((id, at) => { dropped.current = at ? { id, x: at.left, y: at.top, at: performance.now() } : null; }, []);
}
