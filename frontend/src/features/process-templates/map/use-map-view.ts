import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Definition } from "../definition";
import type { Selection } from "../selection";
import { focused, measure, PANEL, WHOLE, zoomed, type Geometry, type View } from "./geometry";
import type { Size } from "./use-container-size";

export interface MapView {
  g: Geometry;
  /** A long path, or one looked at closer: what is opened is gone to. In a short one the whole map comes closer, as always. */
  long: boolean; close: boolean;
  /** The whole path is seen. */
  whole: boolean;
  zoomBy: (times: number) => void; seeAll: () => void;
  /** To a side, in pixels: to the left when it is less than zero. */
  move: (by: number) => void;
  /** To that part of the path, from 0 to 1. */
  goTo: (part: number) => void;
  /** The distances stay as they are now, whatever changes. */
  hold: () => void;
  /** The click that ends a movement closes nothing. */
  moved: () => boolean;
}

/** Less than this is a click with a hand that shakes. */
const SHAKE = 5;
const STILL = "button, aside, section, input";

/**
 * How the map is looked at. It opens whole; two fingers, or the wheel with Ctrl, bring it closer, and it is moved by what is empty,
 * only to the sides. `inPage`: the map is inside a page, so the wheel goes on moving the page.
 */
export function useMapView({ canvas, size, definition, selection, inPage }: { canvas: RefObject<HTMLElement | null>; size: Size; definition: Definition; selection: Selection | null; inPage: boolean }): MapView {
  const [view, setView] = useState<View>(WHOLE), before = useRef<View | null>(null), skip = useRef(false);
  const spaces = useMemo(() => definition.columns.map(({ space = 0 }) => space), [definition.columns]);
  const first = measure(size.width, size.height, spaces), long = first.far || first.moves || view.zoom !== null, panel = selection && long ? PANEL : 0;
  const g = measure(size.width, size.height, spaces, { ...view, panel }), latest = useRef({ g, spaces, definition, selection, long, panel, inPage });
  useEffect(() => { latest.current = { g, spaces, definition, selection, long, panel, inPage }; });

  // What is opened goes beside its panel, and closing it gives back what was being looked at.
  const open = selection && `${selection.piece}:${selection.column}`;
  useEffect(() => {
    const { g, definition, selection, long } = latest.current;
    if (!open || !selection) { if (before.current) setView(before.current); before.current = null; return; }
    if (!long) return;
    setView(now => { before.current ??= now; return focused(g, definition, selection); });
  }, [open]);

  const { zoomBy, seeAll, move, goTo, hold, moved, zoomAt } = useMemo(() => {
    const zoomAt = (times: number, at: number) => { const { g, spaces, panel } = latest.current; setView(zoomed(g, spaces, g.zoom * times, at, panel)); };
    /** From where it is, and not from where it was asked to be: at an edge nothing is owed. */
    const move = (by: number) => { const { g } = latest.current; if (g.moves) setView({ zoom: g.zoom, x: g.from + by }); };
    return {
      zoomAt, move, zoomBy: (times: number) => zoomAt(times, latest.current.g.room / 2), seeAll: () => { before.current &&= WHOLE; setView(WHOLE); },
      goTo: (part: number) => { const { g } = latest.current; move(g.room / 2 - (g.from + part * (g.to - g.from))); },
      hold: () => { const { g } = latest.current; setView({ zoom: g.zoom, x: g.from }); }, moved: () => skip.current,
    };
  }, []);

  const paint = useCallback((on: boolean) => canvas.current?.querySelector("[data-moves]")?.toggleAttribute("data-moving", on), [canvas]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const left = () => element.getBoundingClientRect().left, fingers = new Map<number, number>();
    let held: { x: number; from: number } | { apart: number } | null = null, went = false;
    const wheel = (event: WheelEvent) => {
      if (event.target instanceof Element && event.target.closest("aside")) return;
      if (event.ctrlKey || event.metaKey) { event.preventDefault(); return zoomAt(Math.exp(-event.deltaY * 0.006), event.clientX - left()); }
      const { g, inPage } = latest.current, aside = Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey;
      if (!g.moves || inPage && !aside) return;
      event.preventDefault();
      paint(true); clearTimeout(rest); rest = setTimeout(() => paint(false), 120);
      move(-(event.deltaX || event.deltaY));
    };
    let rest: ReturnType<typeof setTimeout> | undefined;
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest(STILL)) return;
      fingers.set(event.pointerId, event.clientX); went = false;
      held = fingers.size === 2 ? { apart: Math.abs([...fingers.values()][0] - [...fingers.values()][1]) } : latest.current.g.moves ? { x: event.clientX, from: latest.current.g.from } : null;
    };
    const go = (event: PointerEvent) => {
      if (!held || !fingers.has(event.pointerId)) return;
      fingers.set(event.pointerId, event.clientX);
      if ("apart" in held) {
        const [one, other] = fingers.values(), apart = Math.max(20, Math.abs(one - other));
        zoomAt(apart / Math.max(20, held.apart), (one + other) / 2 - left()); held = { apart }; went = true;
        return;
      }
      if (!went && Math.abs(event.clientX - held.x) < SHAKE) return;
      if (!went) { went = true; paint(true); }
      move(held.from + event.clientX - held.x - latest.current.g.from);
    };
    const up = (event: PointerEvent) => {
      if (!fingers.delete(event.pointerId) || fingers.size) return;
      held = null; paint(false);
      if (went) { skip.current = true; setTimeout(() => { skip.current = false; }); }
    };
    element.addEventListener("wheel", wheel, { passive: false }); element.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", go); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    return () => { clearTimeout(rest); element.removeEventListener("wheel", wheel); element.removeEventListener("pointerdown", down); window.removeEventListener("pointermove", go); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [canvas, move, zoomAt, paint]);

  return { g, long, close: !long, whole: view.zoom === null && !g.moves, zoomBy, seeAll, move, goTo, hold, moved };
}
