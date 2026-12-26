"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const MIN = 1;
export const MAX = 4;
export const STEP = 1.5;
const DOUBLE_TAP = 2.5;
/** Two taps this close, in ms and px, are one double tap; a finger that travelled more than SLOP was dragging. */
const TAP_GAP = 300;
const TAP_REACH = 30;
const SLOP = 10;

export type Point = { x: number; y: number };
export const clamp = (scale: number) => Math.min(MAX, Math.max(MIN, scale));
export const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
export const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** Where to scroll so that what was under `from` is under `to` once everything is `factor` times bigger. */
export const keepPoint = (scroll: Point, from: Point, to: Point, factor: number): Point =>
  ({ x: Math.max(0, (scroll.x + from.x) * factor - to.x), y: Math.max(0, (scroll.y + from.y) * factor - to.y) });

const at = (touch: Touch): Point => ({ x: touch.clientX, y: touch.clientY });
type Pinch = { from: Point; apart: number; to: Point; factor: number };

/**
 * Zoom like a photo: two fingers, a double tap, Ctrl and the wheel, the keyboard, or `by`. `box` scrolls in both
 * directions, so dragging is its own scroll, and `sheet` is what grows inside it. Its width is written here and not by
 * React: the scroll has to be corrected in the same frame, or the page jumps.
 */
export function useZoom(active: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const now = useRef(MIN);
  const [scale, setScale] = useState(MIN);

  /** `from` and `to` are points of the box. */
  const grow = useCallback((next: number, from: Point, to: Point = from) => {
    if (!box.current || !sheet.current) return;
    const target = clamp(next);
    const scroll = keepPoint({ x: box.current.scrollLeft, y: box.current.scrollTop }, from, to, target / now.current);
    now.current = target;
    sheet.current.style.width = `${target * 100}%`;
    box.current.scrollLeft = scroll.x;
    box.current.scrollTop = scroll.y;
    setScale(target);
  }, []);
  const by = useCallback((factor: number) => {
    if (box.current) grow(now.current * factor, { x: box.current.clientWidth / 2, y: box.current.clientHeight / 2 });
  }, [grow]);

  useEffect(() => {
    const element = box.current;
    if (!active || !element) return;
    now.current = MIN;
    setScale(MIN);
    if (sheet.current) sheet.current.style.width = "100%";
    let pinch: Pinch | null = null;
    let moved = false;
    let start: Point | null = null;
    let tap: (Point & { when: number }) | null = null;
    const local = (point: Point): Point => { const rect = element.getBoundingClientRect(); return { x: point.x - rect.left, y: point.y - rect.top }; };
    const toggle = (point: Point) => grow(now.current > MIN ? MIN : DOUBLE_TAP, local(point));

    const touchStart = (event: TouchEvent) => {
      if (event.touches.length === 2) {
        event.preventDefault();
        const [a, b] = [at(event.touches[0]), at(event.touches[1])];
        const from = local(middle(a, b));
        pinch = { from, apart: Math.max(1, distance(a, b)), to: from, factor: 1 };
        moved = true;
      } else if (event.touches.length === 1) { start = at(event.touches[0]); moved = false; }
    };
    const touchMove = (event: TouchEvent) => {
      if (pinch && event.touches.length === 2 && sheet.current) {
        event.preventDefault();
        // The sheet behind must not follow the fingers.
        event.stopPropagation();
        const [a, b] = [at(event.touches[0]), at(event.touches[1])];
        pinch.to = local(middle(a, b));
        pinch.factor = clamp(now.current * distance(a, b) / pinch.apart) / now.current;
        // Only a transform while the fingers move: laying the pages out again on every frame would stutter.
        const origin = { x: element.scrollLeft + pinch.from.x, y: element.scrollTop + pinch.from.y };
        sheet.current.style.transformOrigin = `${origin.x}px ${origin.y}px`;
        sheet.current.style.transform = `translate(${pinch.to.x - pinch.from.x}px, ${pinch.to.y - pinch.from.y}px) scale(${pinch.factor})`;
      } else if (start && event.touches.length === 1 && distance(start, at(event.touches[0])) > SLOP) moved = true;
    };
    // Fingers leave one at a time: the zoom is the last one seen with both of them on the screen.
    const settle = () => {
      if (!pinch) return;
      const { from, to, factor } = pinch;
      pinch = null;
      if (sheet.current) { sheet.current.style.transform = ""; sheet.current.style.transformOrigin = ""; }
      grow(now.current * factor, from, to);
    };
    const touchEnd = (event: TouchEvent) => {
      if (pinch) { settle(); tap = null; return; }
      const finger = event.changedTouches[0];
      if (event.touches.length > 0 || moved || !finger) { tap = null; return; }
      const point = at(finger);
      if (tap && event.timeStamp - tap.when < TAP_GAP && distance(tap, point) < TAP_REACH) {
        event.preventDefault();
        tap = null;
        toggle(point);
      } else tap = { ...point, when: event.timeStamp };
    };
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      grow(now.current * Math.exp(-event.deltaY * 0.005), local({ x: event.clientX, y: event.clientY }));
    };
    const doubleClick = (event: MouseEvent) => toggle({ x: event.clientX, y: event.clientY });
    const key = (event: KeyboardEvent) => {
      const factor = event.key === "+" || event.key === "=" ? STEP : event.key === "-" ? 1 / STEP : event.key === "0" ? MIN / now.current : null;
      if (factor === null || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      by(factor);
    };
    // Safari's own pinch.
    const gesture = (event: Event) => event.preventDefault();
    const listeners = [["touchstart", touchStart], ["touchmove", touchMove], ["touchend", touchEnd], ["touchcancel", settle], ["wheel", wheel], ["dblclick", doubleClick], ["keydown", key], ["gesturestart", gesture]] as [string, EventListener][];
    for (const [name, listener] of listeners) element.addEventListener(name, listener, { passive: false });
    return () => { for (const [name, listener] of listeners) element.removeEventListener(name, listener); };
  }, [active, by, grow]);

  return { box, sheet, scale, by };
}
