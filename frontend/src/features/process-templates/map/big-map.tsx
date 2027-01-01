"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "cn";
import { Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NARROW } from "./geometry";
import css from "./map.module.css";

/** What the floating map leaves free at each side of the window. */
const EDGE = 16;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface Big { big: boolean; /** With this window the map fits floating. */ canGrow: boolean; grow: () => void; shrink: () => void; slot: RefObject<HTMLDivElement | null>; card: RefObject<HTMLDivElement | null>; /** Nothing while the server draws the page. */ host: HTMLElement | null }

/**
 * The map over everything, to work with room. It is the same map and not a copy: its place in the document moves, so what was
 * being changed, chosen or walked goes on as it was.
 */
export function useBigMap(): Big {
  const [big, setBig] = useState(false), [canGrow, setCanGrow] = useState(false), slot = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), from = useRef<DOMRect | null>(null);
  const [host] = useState(() => typeof document === "undefined" ? null : Object.assign(document.createElement("div"), { style: "display:contents" }));
  // Before it is painted: moving it is never seen.
  useLayoutEffect(() => {
    const place = slot.current;
    if (!place || !host) return;
    if (!big) { place.append(host); return () => host.remove(); }
    const page = [...document.body.children].find(child => child.contains(place)), root = document.documentElement, before = root.style.overflow;
    document.body.append(host);
    // What stays behind cannot be reached, neither with the keyboard nor with a screen reader.
    page?.setAttribute("inert", "");
    root.style.overflow = "hidden";
    return () => { page?.removeAttribute("inert"); root.style.overflow = before; host.remove(); };
  }, [big, host]);
  // It comes out of its place in the page, and goes back to it.
  useLayoutEffect(() => {
    const start = from.current, element = card.current, end = element?.getBoundingClientRect();
    from.current = null;
    if (!start || !element || !end?.width || calm() || !element.animate) return;
    element.animate([{ transform: `translate(${start.x - end.x}px, ${start.y - end.y}px) scale(${start.width / end.width}, ${start.height / end.height})`, opacity: 0.6 }, { transform: "none", opacity: 1 }], { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }, [big]);
  const turn = useCallback((next: boolean) => {
    from.current = card.current?.getBoundingClientRect() ?? null;
    setBig(next);
    requestAnimationFrame(() => host?.querySelector<HTMLElement>("[data-big-map]")?.focus({ preventScroll: true }));
  }, [host]);
  const grow = useCallback(() => turn(true), [turn]), shrink = useCallback(() => turn(false), [turn]);
  useLayoutEffect(() => {
    const look = () => { const fits = window.innerWidth - EDGE * 2 > NARROW; setCanGrow(fits); if (!fits) setBig(false); };
    look();
    window.addEventListener("resize", look);
    return () => window.removeEventListener("resize", look);
  }, []);
  return { big, canGrow, grow, shrink, slot, card, host };
}

/** `className`: how the map is in its page. `actions`: what has to be at hand while it floats, beside the way back. */
export function BigMap({ map: { big, shrink, slot, card, host }, label, detail, tools, actions, className, height, children }: { map: Big; label: string; detail?: ReactNode; /** To look at it closer. */ tools?: ReactNode; actions?: ReactNode; className?: string; /** What its place keeps in the page while it floats. */ height?: string; children: ReactNode }) {
  return <>
    <div ref={slot} className={cn("min-w-0", big ? height : "contents")} />
    {host && createPortal(<div className={big ? "fixed inset-0 z-50 grid bg-black/30 p-2 supports-backdrop-filter:backdrop-blur-sm lg:p-4" : "contents"} onPointerDown={event => { if (big && event.target === event.currentTarget) shrink(); }}>
      <div ref={card} role={big ? "dialog" : undefined} aria-modal={big || undefined} aria-label={big ? label : undefined} className={cn(css.map, "origin-top-left", big ? "flex min-h-0 min-w-0 flex-col overflow-clip rounded-3xl bg-card shadow-xl ring-1 ring-foreground/10" : className)}>
        {big && <div className="flex min-h-14 flex-none items-center gap-3 border-b border-border py-2 pr-2 pl-5">
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground"><b className="font-heading text-base font-semibold text-foreground">{label}</b>{detail && <span className="ml-3 max-xl:hidden">{detail}</span>}</p>
          {tools}{actions}
          <Button type="button" variant="outline" data-big-map="" className="h-10 rounded-xl" onClick={shrink}><Minimize2 aria-hidden="true" data-icon="inline-start" />Reducir</Button>
        </div>}
        {children}
      </div>
    </div>, host)}
  </>;
}

/** Over the names of the rows, where no column nor piece ever is. With a panel open the map comes closer, and what is free is the foot. */
export const GrowButton = ({ map: { big, canGrow, grow }, panel }: { map: Big; panel: boolean }) => !big && canGrow
  ? <Button type="button" variant="outline" data-big-map="" className={cn("absolute left-3 z-6 h-9 rounded-xl bg-card px-3 shadow-xs pointer-coarse:h-11", panel ? "bottom-3" : "top-3")} onClick={grow}><Maximize2 aria-hidden="true" data-icon="inline-start" />Agrandar</Button> : null;
