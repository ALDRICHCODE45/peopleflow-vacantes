"use client";
import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const CHOSEN = ["[data-active]", "[aria-pressed=true]", "[aria-selected=true]", "[aria-checked=true]", "[aria-current=page]"];
const QUERY = CHOSEN.flatMap(one => [`:scope > ${one}`, `:scope > * > ${one}`]).join(",");
type Place = { left: number; top: number; width: number; height: number };
/** Where a strip that is drawn again in the next page left its mark, so it goes on from there. */
const left = new Map<string, { place: Place; at: number }>();
const MEMORY = 6_000;

/** The line an item draws under itself when it is the chosen one, if it draws one. */
function lineOf(chosen: HTMLElement, { left: x, top, width, height }: Place): (Place & { ink: string }) | null {
  const after = getComputedStyle(chosen, "::after"), thick = parseFloat(after.height);
  if (after.content && after.content !== "none" && after.content !== "normal" && after.display !== "none" && thick > 0 && thick < 6)
    return { left: x + (parseFloat(after.left) || 0), top: top + height - (parseFloat(after.bottom) || 0) - thick, width: parseFloat(after.width) || width, height: thick, ink: after.backgroundColor };
  const border = parseFloat(getComputedStyle(chosen).borderBottomWidth);
  return border > 0 ? { left: x, top: top + height - border, width, height: border, ink: "var(--primary)" } : null;
}

/**
 * The mark of what is chosen, as one piece that travels: put it as the first child of the strip (a `relative` box) and give it the
 * look the chosen one has. It follows whoever is chosen, whatever says it (`aria-pressed`, `aria-selected`, `aria-current`…), and a
 * link that is already on its way (`Pending`). Until it knows where to go the chosen one keeps its own look: nothing depends on it.
 * `line`: the chosen one has a line under it (its `::after` or its border; `--ink` says the colour of a border), or the look of
 * `className` where it has none. `id`: for a strip that each page draws again.
 */
export function Mark({ line = false, id, className }: { line?: boolean; id?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mark = ref.current, strip = mark?.parentElement;
    if (!mark || !strip) return;
    let last: Place | null = null;
    const draw = ({ left: x, top, width, height }: Place) => Object.assign(mark.style, { width: `${width}px`, height: `${height}px`, transform: `translate(${x}px, ${top}px)` });
    const place = () => {
      const going = strip.querySelector("[data-pending]")?.closest<HTMLElement>("a"), chosen = going ?? strip.querySelector<HTMLElement>(QUERY);
      if (!chosen?.offsetWidth) { delete strip.dataset.marked; return; }
      const box: Place = { left: chosen.offsetLeft, top: chosen.offsetTop, width: chosen.offsetWidth, height: chosen.offsetHeight };
      // Inside an item of a list, the place is the one of the item.
      for (let up = chosen.offsetParent as HTMLElement | null; up && up !== strip; up = up.offsetParent as HTMLElement | null) { box.left += up.offsetLeft; box.top += up.offsetTop; }
      const under = line ? lineOf(chosen, box) : null, to = under ?? box;
      Object.assign(mark.style, under ? { background: `var(--ink, ${under.ink})`, boxShadow: "none", borderRadius: "0" } : { background: "", boxShadow: "", borderRadius: "" });
      if (!strip.dataset.marked) {
        // The first time it is simply there, or where the page before left it.
        const before = id ? left.get(id) : undefined;
        mark.style.transition = "none";
        draw(before && performance.now() - before.at < MEMORY ? before.place : to);
        strip.dataset.marked = under ? "line" : "box";
        void mark.offsetWidth;
        mark.style.transition = "";
      }
      strip.dataset.marked = under ? "line" : "box";
      draw(to);
      last = to;
    };
    place();
    const changes = typeof MutationObserver === "undefined" ? null : new MutationObserver(place), sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    changes?.observe(strip, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-active", "aria-pressed", "aria-selected", "aria-checked", "aria-current"] });
    if (line) changes?.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    sizes?.observe(strip);
    return () => { if (id && last) left.set(id, { place: last, at: performance.now() }); changes?.disconnect(); sizes?.disconnect(); };
  }, [line, id]);
  return <span ref={ref} aria-hidden="true" data-slot="mark" className={cn(className)} />;
}
