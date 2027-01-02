import type { PointerEvent } from "react";
import { ChevronLeft, ChevronRight, Maximize, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import css from "./map.module.css";
import type { MapView } from "./use-map-view";

const STEP = 1.25, CHIP = "rounded-[10px] outline-none focus-visible:pf-focus-outline disabled:opacity-35";

function Closer({ view: { zoomBy, whole }, out, className }: { view: MapView; out?: boolean; className: string }) {
  const Icon = out ? Minus : Plus;
  return <button type="button" aria-label={out ? "Alejar" : "Acercar"} title={out ? "Alejar" : "Acercar"} disabled={out && whole} onClick={() => zoomBy(out ? 1 / STEP : STEP)} className={cn(CHIP, "grid place-items-center not-disabled:hover:bg-card", className)}><Icon aria-hidden="true" className="size-4.5" /></button>;
}

/** Over the floating map: closer, farther, where one is, and back to everything. */
export function MapTools({ view }: { view: MapView }) {
  const { g, whole, seeAll } = view;
  return <div role="group" aria-label="Acercar y mover el mapa" className="flex h-11 items-center gap-0.5 rounded-[14px] bg-muted px-1">
    <Closer view={view} out className="size-9" />
    <output aria-label="Acercamiento" className="min-w-11 text-center text-sm font-semibold tabular-nums">{Math.round(g.zoom * 100)}%</output>
    <Closer view={view} className="size-9" />
    <Strip view={view} />
    <button type="button" aria-pressed={whole} onClick={seeAll} className={cn(CHIP, "flex h-9 items-center gap-1.5 px-2.5 text-sm font-semibold hover:bg-card aria-pressed:text-muted-foreground")}><Maximize aria-hidden="true" className="size-4" />Ver todo</button>
  </div>;
}

/** The whole path in a line, and which part of it is seen. By the keyboard, the same is done from the edges. */
function Strip({ view: { g, goTo } }: { view: MapView }) {
  const world = g.to - g.from, part = (x: number) => `${((x - g.from) / world) * 100}%`;
  const go = (event: PointerEvent<HTMLDivElement>) => { const box = event.currentTarget.getBoundingClientRect(); goTo((event.clientX - box.left) / box.width); };
  return <div aria-hidden="true" data-pf-map-strip="" className={cn("relative mx-2 h-9 w-[clamp(7.5rem,17vw,17rem)] max-xl:hidden", g.moves && "cursor-grab touch-none active:cursor-grabbing")}
    onPointerDown={event => { if (!g.moves) return; event.currentTarget.setPointerCapture?.(event.pointerId); go(event); }} onPointerMove={event => { if (g.moves && event.buttons === 1) go(event); }}>
    <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-foreground/15" />
    <span className="absolute inset-y-1 rounded-[9px] bg-card ring-[1.5px] ring-brand-selected-edge" style={{ left: part(g.moves ? 0 : g.from), width: `${Math.min(1, g.room / world) * 100}%` }} />
    {g.xs.map((x, index) => <span key={index} className={cn("absolute top-1/2 size-1.75 -translate-1/2 rounded-[3px] bg-foreground/55", index === g.xs.length - 1 && "bg-status-success")} style={{ left: part(x) }} />)}
  </div>;
}

/** Inside a page there is room for two buttons, where no column ever is. */
export function MapZoom({ view, below, hidden }: { view: MapView; /** Another button is over them. */ below: boolean; hidden: boolean }) {
  if (hidden) return null;
  return <div role="group" aria-label="Acercar y alejar el mapa" className={cn("absolute left-3 z-6 flex flex-col rounded-xl bg-card p-0.5 shadow-xs ring-1 ring-border", below ? "top-14 pointer-coarse:top-16" : "top-3")}>
    <Closer view={view} className="size-8 hover:bg-muted! pointer-coarse:size-10" /><Closer view={view} out className="size-8 hover:bg-muted! pointer-coarse:size-10" />
  </div>;
}

/** What goes on at each side, with how much there is. */
export function MapEdges({ view: { g, move }, grows }: { view: MapView; /** «Agrandar» is at the foot, at the left. */ grows: boolean }) {
  // At the foot while there is room beside the pieces, or when a panel takes their place; otherwise over the names of the rows.
  const { room } = g, low = room < g.width || g.width >= 1290, left = g.xs.filter(x => x < -g.tile * 0.2).length, right = g.xs.filter(x => x > room + g.tile * 0.2).length;
  if (!g.moves) return null;
  const edge = cn(css.raised, "absolute z-6 h-10 gap-1 rounded-2xl bg-card px-2.5 font-semibold pointer-coarse:h-11", low ? "bottom-7" : "top-3");
  return <>
    {left > 0 && <Button type="button" variant="ghost" aria-label={left === 1 ? "Ver la columna de la izquierda" : `Ver las ${left} columnas de la izquierda`} className={cn(edge, "left-3", low ? grows && "bottom-15 pointer-coarse:bottom-17" : "top-36")} onClick={() => move(room * 0.6)}><ChevronLeft aria-hidden="true" />{left} más</Button>}
    {right > 0 && <Button type="button" variant="ghost" aria-label={right === 1 ? "Ver la columna de la derecha" : `Ver las ${right} columnas de la derecha`} className={edge} style={{ right: g.width - room + 12 }} onClick={() => move(room * -0.6)}>{right} más<ChevronRight aria-hidden="true" /></Button>}
  </>;
}
