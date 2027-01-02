"use client";
import { useEffect, type RefObject } from "react";
import { still } from "./motion";

const GROWTH = 0.45, REACH = 92;
/**
 * In a dock, the icon near the pointer grows softly and its neighbours a little. Only the drawing grows: the names stay still, so that
 * they can be read and none gets over the next. Only with a mouse: a finger already covers what it touches.
 */
export function useMagnify(dock: RefObject<HTMLElement | null>, on = true): void {
  useEffect(() => {
    const box = dock.current;
    if (!on || !box || !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches || still()) return;
    box.dataset.pfMagnify = "";
    let frame = 0;
    const drawings = () => [...box.querySelectorAll<SVGElement>(":scope > * > svg")];
    const move = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Its button says where it is: the drawing itself is growing.
        for (const drawing of drawings()) {
          const { left, width } = drawing.parentElement!.getBoundingClientRect(), far = Math.abs(event.clientX - left - width / 2);
          drawing.style.scale = far < REACH ? `${1 + GROWTH * Math.cos(far / REACH * Math.PI / 2) ** 2}` : "";
        }
      });
    };
    const rest = () => { cancelAnimationFrame(frame); for (const drawing of drawings()) drawing.style.scale = ""; };
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerleave", rest);
    return () => { rest(); delete box.dataset.pfMagnify; box.removeEventListener("pointermove", move); box.removeEventListener("pointerleave", rest); };
  }, [dock, on]);
}
