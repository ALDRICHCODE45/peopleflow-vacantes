"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { cn } from "cn";

/** In pixels. What is open keeps its own minimum: the list gives way before it (see `inbox-page.tsx`). */
export const LIST_WIDTH = { usual: 392, min: 288, max: 640 } as const;
const KEPT = "peopleflow.inbox.list-width";
const STEP = 16;
const within = (width: number) => Math.round(Math.min(LIST_WIDTH.max, Math.max(LIST_WIDTH.min, width)));

/** The width of the list, as this person left it. */
export function useListWidth() {
  const [width, setWidth] = useState<number>(LIST_WIDTH.usual);
  useEffect(() => {
    try { const kept = Number(window.localStorage.getItem(KEPT)); if (kept) setWidth(within(kept)); } catch { /* Storage disabled: the usual one. */ }
  }, []);
  function keep(next: number) {
    const width = within(next);
    setWidth(width);
    try { window.localStorage.setItem(KEPT, String(width)); } catch { /* It lasts until the page goes. */ }
  }
  return [width, keep] as const;
}

/** The border between the list and what is open: dragged, moved with the arrows, or back to the usual width with a double click. */
export function ListHandle({ list, width, onChange }: { list: RefObject<HTMLElement | null>; width: number; onChange: (width: number) => void }) {
  const from = useRef<{ x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  // What is on screen may be less than what was asked for, in a narrow window.
  const shown = () => list.current?.getBoundingClientRect().width || width;
  // At once, without waiting for the page: a fast hand, or a key held down, starts each time from where the last one left it.
  const show = (next: number) => { if (list.current) list.current.style.flexBasis = `${within(next)}px`; };

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    from.current = { x: event.clientX, width: shown() };
    setDragging(true);
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    // Only the style while it moves: the list and the conversation are not drawn again at each pixel.
    if (from.current) show(from.current.width + event.clientX - from.current.x);
  }
  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    if (!from.current) return;
    const moved = event.clientX - from.current.x, next = from.current.width + moved;
    from.current = null;
    setDragging(false);
    if (event.type === "pointercancel" || moved === 0) return show(width);
    onChange(next);
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = { ArrowLeft: shown() - STEP, ArrowRight: shown() + STEP, Home: LIST_WIDTH.min, End: LIST_WIDTH.max }[event.code];
    if (next === undefined) return;
    event.preventDefault();
    show(next);
    onChange(next);
  }

  return <div role="separator" aria-orientation="vertical" aria-label="Ancho de la lista" aria-valuenow={width} aria-valuemin={LIST_WIDTH.min} aria-valuemax={LIST_WIDTH.max} aria-valuetext={`${width} píxeles`} tabIndex={0}
    title="Arrastra para cambiar el ancho. Doble clic para volver al normal."
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} onDoubleClick={() => onChange(LIST_WIDTH.usual)} onKeyDown={onKeyDown}
    className={cn("group relative z-20 hidden w-px shrink-0 cursor-col-resize touch-none bg-border outline-none select-none lg:block",
      // A comfortable target around a line of one pixel.
      "before:absolute before:inset-y-0 before:-left-1.5 before:w-3 after:absolute after:inset-y-0 after:-left-px after:w-[3px] after:bg-primary after:opacity-0 after:transition-opacity after:duration-150 hover:after:opacity-60 focus-visible:after:opacity-100", dragging && "after:opacity-100 hover:after:opacity-100")}>
    <span aria-hidden="true" className={cn("absolute top-1/2 left-1/2 h-9 w-1.5 -translate-1/2 rounded-full bg-border ring-2 ring-card transition-colors group-hover:bg-primary group-focus-visible:bg-primary", dragging && "bg-primary")} />
    {/* Over the whole page while it moves: nothing else reacts and the pointer keeps its shape. */}
    {dragging && <span aria-hidden="true" className="fixed inset-0 cursor-col-resize" />}
  </div>;
}
