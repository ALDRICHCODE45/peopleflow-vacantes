import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { ColumnKey, Definition } from "../definition";
import { columnOf, fits, goesOnLine, indexOf, moveColumn, setSpace, type Tool } from "../edit";
import { columnAt, gapAt } from "./geometry";
import type { Drag } from "./template-map";
import type { MapView } from "./use-map-view";

/** Less than this is a click with a hand that shakes. */
const SHAKE = 6;
/** How near to the edge the path comes by itself, and how much each time. */
const EDGE = 56, STEP = 14;

/**
 * Dragging a piece to the path, or a column to another place: the others make room while it moves. Whoever cannot drag has
 * the same with a click, so this only listens to the pointer.
 */
export function useMapDrag({ canvas, view, definition, onMove, onDrop }: { canvas: RefObject<HTMLElement | null>; view: MapView; definition: Definition; onMove: (definition: Definition) => void; onDrop: (tool: Tool, place: { column: ColumnKey } | { gap: number }) => void }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const held = useRef<{ what: { tool: Tool } | { column: ColumnKey } | { space: ColumnKey; was: number; zoom: number }; x: number; y: number; before: Definition; moved: boolean } | null>(null);
  /** The click that ends a drag opens nothing. */
  const skip = useRef(false), latest = useRef({ view, definition, drag, onMove, onDrop });
  useEffect(() => { latest.current = { view, definition, drag, onMove, onDrop }; });

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const hold = held.current, box = canvas.current?.getBoundingClientRect();
      if (!hold || !box) return;
      if (!hold.moved && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) < SHAKE) return;
      hold.moved = true;
      const { definition, onMove, view } = latest.current, x = event.clientX - box.left, y = event.clientY - box.top, { g } = view;
      if ("space" in hold.what) { onMove(setSpace(definition, hold.what.space, hold.what.was + (event.clientX - hold.x) / hold.what.zoom)); return setDrag({ space: hold.what.space }); }
      // What does not fit comes when it is taken to an edge.
      if (g.moves && y > 0 && y < box.height) { if (x < EDGE) view.move(STEP); else if (x > box.width - EDGE) view.move(-STEP); }
      if ("column" in hold.what) {
        const next = moveColumn(definition, hold.what.column, columnAt(g, x));
        if (next !== definition) onMove(next);
        return setDrag({ column: hold.what.column, x });
      }
      const { tool } = hold.what, inside = x > 0 && x < box.width && y > 0 && y < box.height - 80, column = definition.columns[columnAt(g, x)];
      setDrag({ tool, x: event.clientX, y: event.clientY, gap: inside && goesOnLine(tool) ? gapAt(g, x, definition.columns.length) : null, over: inside && column && !goesOnLine(tool) && fits(definition, tool, column) ? column.key : null });
    };
    const end = (event: PointerEvent) => {
      const hold = held.current, { drag, onDrop, onMove } = latest.current;
      held.current = null;
      if (!hold?.moved) return;
      skip.current = true;
      setTimeout(() => { skip.current = false; });
      setDrag(null);
      if (event.type === "pointercancel") { if (!("tool" in hold.what)) onMove(hold.before); return; }
      if (drag && "tool" in drag) { if (drag.over) onDrop(drag.tool, { column: drag.over }); else if (drag.gap !== null) onDrop(drag.tool, { gap: drag.gap }); }
    };
    const escape = (event: KeyboardEvent) => {
      const hold = held.current;
      if (event.key !== "Escape" || !hold?.moved) return;
      event.preventDefault(); event.stopPropagation();
      held.current = null;
      setDrag(null);
      if (!("tool" in hold.what)) latest.current.onMove(hold.before);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end); window.addEventListener("keydown", escape, true);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); window.removeEventListener("keydown", escape, true); };
  }, [canvas]);

  const grab = (event: ReactPointerEvent, what: { tool: Tool } | { column: ColumnKey }) => {
    if (event.button !== 0 || ("column" in what && indexOf(definition, what.column) < 1)) return;
    held.current = { what, x: event.clientX, y: event.clientY, before: definition, moved: false };
  };
  /** One of two columns is pulled away from the other. The distances of the rest stay still meanwhile. */
  const pull = (event: ReactPointerEvent, column: ColumnKey) => {
    if (event.button !== 0) return;
    view.hold();
    held.current = { what: { space: column, was: columnOf(definition, column)?.space ?? 0, zoom: view.g.zoom }, x: event.clientX, y: event.clientY, before: definition, moved: false };
  };
  return { drag, grab, pull, skipped: () => skip.current };
}
