"use client";
import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { EASE, play, still } from "./motion";

/** More than these at once is not a movement, it is another list; and with more than these it is not worth measuring. */
const MOST = 60, MOST_MEASURED = 400;
type Place = { /** In its own scroller: moving it is not moving the list. */ x: number; y: number; scroller: Element; /** In the page, to go from one column to another. */ page: { x: number; y: number } };
const near = ({ top, bottom }: DOMRect) => bottom > -200 && top < window.innerHeight + 200;
type Move = { item: HTMLElement; isNew: boolean; frames: Keyframe[]; /** Where it leaves from, when it goes from one scroller to another. */ over?: { x: number; y: number }; box: DOMRect };
const SCROLLER = '[data-settle-box], [data-slot="scroll-area-viewport"]';

const FLIGHT = 300;
/** Those that are flying: what is seen is their copy. */
const flying = new WeakSet<HTMLElement>();
/**
 * From one column to another it goes over everything, as a copy: each column cuts what is outside of it. Its place is looked up in
 * every frame, because the board may be moving at the same time to show where it went.
 */
function fly(item: HTMLElement, from: { x: number; y: number }, { width, height }: DOMRect): void {
  const copy = item.cloneNode(true) as HTMLElement;
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  for (const one of [copy, ...copy.querySelectorAll("[id]")]) one.removeAttribute("id");
  delete copy.dataset.settle;
  copy.dataset.slot = "flying";
  Object.assign(copy.style, { position: "fixed", left: "0", top: "0", width: `${width}px`, height: `${height}px`, margin: "0", zIndex: "40", pointerEvents: "none", listStyle: "none", willChange: "transform", transform: `translate(${from.x}px, ${from.y}px)` });
  document.body.append(copy);
  item.style.opacity = "0";
  flying.add(item);
  const began = performance.now();
  const step = () => {
    const past = Math.min(1, (performance.now() - began) / FLIGHT), eased = 1 - (1 - past) ** 4, to = item.getBoundingClientRect();
    if (past === 1 || !item.isConnected) { copy.remove(); item.style.opacity = ""; flying.delete(item); return; }
    copy.style.transform = `translate(${from.x + (to.left - from.x) * eased}px, ${from.y + (to.top - from.y) * eased}px)`;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * A list that settles: what changes place goes there, what is new comes in softly and the rest makes room. Mark each item with
 * `data-settle="<id>"` inside `box`; the same id in another column is the same thing that moved. `off`: while somebody is dragging,
 * their hand is the one that moves things. Answers how to say where something was let go, so it comes from there.
 */
export function useSettle(box: RefObject<HTMLElement | null>, off = false): (id: string, at: { left: number; top: number } | null | undefined) => void {
  const before = useRef<Map<string, Place> | null>(null), playing = useRef(new WeakMap<HTMLElement, Animation>()), dropped = useRef<{ id: string; x: number; y: number; at: number } | null>(null);
  useLayoutEffect(() => {
    const list = box.current;
    if (!list || typeof list.animate !== "function") return;
    const items = [...list.querySelectorAll<HTMLElement>("[data-settle]")];
    if (items.length > MOST_MEASURED) { before.current = null; return; }
    // The board is drawn again while things are still moving. Their place is where they will end up, so what moves steps aside to measure.
    const midway = items.flatMap(item => { const one = playing.current.get(item); return one?.playState === "running" ? [{ item, one, time: one.currentTime, seen: item.getBoundingClientRect() }] : []; });
    for (const { one } of midway) one.cancel();
    const was = before.current, now = new Map<string, Place>(), boxes = items.map(item => item.getBoundingClientRect()), corners = new Map<Element, { x: number; y: number }>();
    items.forEach((item, index) => {
      const own = item.parentElement?.closest(SCROLLER), scroller = own && list.contains(own) ? own : list;
      let corner = corners.get(scroller);
      if (!corner) { const { left, top } = scroller.getBoundingClientRect(); corners.set(scroller, corner = { x: left - scroller.scrollLeft, y: top - scroller.scrollTop }); }
      const { left, top } = boxes[index];
      now.set(item.dataset.settle!, { x: left - corner.x, y: top - corner.y, scroller, page: { x: left, y: top } });
    });
    before.current = now;
    const shift = new Map<HTMLElement, { x: number; y: number }>();
    for (const { item, one, time, seen } of midway) {
      const { x, y, scroller } = now.get(item.dataset.settle!)!, old = was?.get(item.dataset.settle!), box = boxes[items.indexOf(item)];
      // It was already going there: it goes on.
      if (!off && old && old.scroller === scroller && Math.abs(old.x - x) <= 1 && Math.abs(old.y - y) <= 1) { one.play(); one.currentTime = time; }
      else shift.set(item, { x: seen.left - box.left, y: seen.top - box.top });
    }
    if (!was || off || still()) return;
    const hand = dropped.current && performance.now() - dropped.current.at < 400 ? dropped.current : null;
    const moves = items.flatMap((item, index): Move[] => {
      if (!near(boxes[index]) || flying.has(item)) return [];
      const id = item.dataset.settle!, from = was.get(id), to = now.get(id)!;
      if (!from) return [{ item, isNew: true, box: boxes[index], frames: [{ opacity: 0, transform: "scale(0.97)" }, { opacity: 1, transform: "none" }] }];
      const other = from.scroller !== to.scroller, start = hand?.id === id && other ? hand : from.page;
      const midst = shift.get(item), dx = other ? start.x - to.page.x : from.x - to.x + (midst?.x ?? 0), dy = other ? start.y - to.page.y : from.y - to.y + (midst?.y ?? 0);
      return Math.abs(dx) > 1 || Math.abs(dy) > 1 ? [{ item, isNew: false, box: boxes[index], over: other ? { x: start.x, y: start.y } : undefined, frames: [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }] }] : [];
    });
    if (moves.length) dropped.current = null;
    // Many new ones at once is a list that has just loaded or was filtered.
    if (moves.length > MOST || moves.filter(({ isNew }) => isNew).length > Math.max(3, was.size / 2)) return;
    for (const { item, frames, over, box: size } of moves) { if (over) fly(item, over, size); else { const one = play(item, frames, 260, EASE.out); if (one) playing.current.set(item, one); } }
  });
  return useCallback((id, at) => { dropped.current = at ? { id, x: at.left, y: at.top, at: performance.now() } : null; }, []);
}
