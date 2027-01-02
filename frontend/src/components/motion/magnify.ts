"use client";
import { useEffect, type RefObject } from "react";
import { still } from "./motion";

const GROWTH = 0.22, REACH = 92;
/** In a dock, the icon near the pointer grows softly and its neighbours a little. Only with a mouse: a finger already covers what it touches. */
export function useMagnify(dock: RefObject<HTMLElement | null>, on = true): void {
  useEffect(() => {
    const box = dock.current;
    if (!on || !box || !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches || still()) return;
    box.dataset.pfMagnify = "";
    let frame = 0;
    const items = () => [...box.children] as HTMLElement[];
    const move = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        for (const item of items()) {
          const { left, top, width, height } = item.getBoundingClientRect(), far = Math.hypot(event.clientX - left - width / 2, event.clientY - top - height / 2);
          item.style.scale = far < REACH ? `${1 + GROWTH * Math.cos(far / REACH * Math.PI / 2) ** 2}` : "";
        }
      });
    };
    const rest = () => { cancelAnimationFrame(frame); for (const item of items()) item.style.scale = ""; };
    box.addEventListener("pointermove", move);
    box.addEventListener("pointerleave", rest);
    return () => { rest(); delete box.dataset.pfMagnify; box.removeEventListener("pointermove", move); box.removeEventListener("pointerleave", rest); };
  }, [dock, on]);
}
