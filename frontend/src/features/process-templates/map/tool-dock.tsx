import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Clock, Columns3, Pause, Play, type LucideIcon } from "lucide-react";
import { useMagnify } from "@/components/motion/magnify";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { goesBetween, type Tool } from "../edit";
import { PIECE_ICONS, PURPOSE_ICONS } from "../icons";
import type { Step } from "../walk";
import css from "./map.module.css";
import { FULL, TOOLS } from "./words";

export const TOOL_ICONS: Record<Tool, LucideIcon> = { column: Columns3, client_approval: PURPOSE_ICONS.client_approval, client_interview: PURPOSE_ICONS.client_interview, interview: PIECE_ICONS.interview, checklist: PIECE_ICONS.checklist, psychometric: PIECE_ICONS.psychometric, max_days: Clock, substates: PIECE_ICONS.substates, delivered: PIECE_ICONS.delivered, advance: PIECE_ICONS.advance, notice: PIECE_ICONS.notice };
const HOLD = "absolute inset-x-3 bottom-4 z-6 mx-auto w-fit max-w-full rounded-[22px] bg-card";
/** On a phone it is the foot of the page, where the thumb is. */
const FOOT = "sticky bottom-0 z-6 flex w-full gap-2.5 border-t border-border bg-card px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]";
const BIG = "h-12.5 flex-1 rounded-2xl text-[15px]";

/** The pieces that go to the path, by dragging them or by choosing one and then its place, and «Ver el recorrido». */
export function ToolDock({ narrow, readOnly, full, placing, onGrab, onChoose, onCancel, onWalk, save }: {
  narrow: boolean; readOnly: boolean; /** The three columns are used. */ full: boolean; placing: Tool | null;
  onGrab: (event: PointerEvent, tool: Tool) => void; onChoose: (tool: Tool) => void; onCancel: () => void; onWalk: () => void; save: ReactNode;
}) {
  const pieces = useRef<HTMLDivElement>(null);
  useMagnify(pieces, !narrow && !readOnly && !placing);
  const walk = <Button type="button" data-walk variant={narrow || !readOnly ? "outline" : "default"} className={narrow ? BIG : "h-13 rounded-2xl px-4.5"} onClick={onWalk}><Play aria-hidden="true" className="fill-current" />Ver el recorrido</Button>;
  if (narrow) return <div className={FOOT}>{walk}{save}</div>;
  if (placing) return <div className={cn(HOLD, css.raised, "flex items-center gap-3 py-2 pr-2 pl-4.5")}>
    <p role="status" className="text-sm">{placing === "advance" ? "Toca la línea que avanza sola" : goesBetween(placing) ? "Toca el lugar del camino donde va" : `Toca la columna donde va «${TOOLS.find(one => one.tool === placing)?.text}»`}</p>
    <Button type="button" variant="outline" autoFocus className="h-11 rounded-2xl px-4" onClick={onCancel}>Cancelar</Button></div>;
  return <div className={cn(HOLD, css.raised, "flex items-center gap-3 p-2")}>
    {!readOnly && <><span className="hidden pl-2.5 text-[13.5px] whitespace-nowrap text-muted-foreground min-[1500px]:block">Arrastra una pieza al camino</span>
      <div ref={pieces} role="group" aria-label="Piezas" className="flex gap-0.5">{TOOLS.map(({ tool, text }) => {
        const Icon = TOOL_ICONS[tool], off = full && goesBetween(tool);
        return <button key={tool} type="button" aria-disabled={off} title={off ? FULL : undefined} onPointerDown={off ? undefined : event => onGrab(event, tool)} onClick={() => onChoose(tool)}
          className="grid min-h-14 min-w-15 cursor-grab touch-none content-center justify-items-center gap-1 rounded-2xl px-1.5 text-xs font-medium whitespace-nowrap outline-none hover:bg-muted focus-visible:pf-focus-outline active:cursor-grabbing aria-disabled:cursor-default aria-disabled:opacity-50 min-[1360px]:min-w-18.5"><Icon aria-hidden="true" className="size-5 text-primary-text" />{text}</button>;
      })}</div></>}
    {walk}
  </div>;
}

/** The walk is told step by step, at its own pace or at the pace of whoever looks. */
export function WalkDock({ narrow, steps, index, playing, onStep, onPlay, onEnd }: { narrow: boolean; steps: Step[]; index: number; playing: boolean; onStep: (index: number) => void; onPlay: () => void; onEnd: () => void }) {
  const step = steps[index], last = index === steps.length - 1, play = useRef<HTMLButtonElement>(null), round = "size-11 rounded-full";
  useEffect(() => { play.current?.focus({ preventScroll: true }); }, []);
  return <section aria-label="El recorrido" className={cn(narrow ? cn(FOOT, "flex-col") : cn(HOLD, css.raised, "grid w-190! grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5.5 py-3.5 pr-3 pl-5.5"), "overflow-hidden")}>
    <div role="status" key={index} className={css.said}><p className="text-[17px] leading-snug font-semibold">{step.title}</p><p className="min-h-10 text-sm leading-snug text-pretty text-muted-foreground">{step.detail}</p></div>
    <div className="flex items-center gap-1">
      <Button type="button" variant="ghost" aria-label="Paso anterior" disabled={index === 0} className={round} onClick={() => onStep(index - 1)}><ChevronLeft aria-hidden="true" className="size-5" /></Button>
      <Button ref={play} type="button" aria-label={playing ? "Pausar" : last ? "Verlo otra vez" : "Seguir"} className={cn(round, "mx-0.5")} onClick={onPlay}>{playing ? <Pause aria-hidden="true" className="size-5 fill-current" /> : <Play aria-hidden="true" className="size-5 fill-current" />}</Button>
      <Button type="button" variant="ghost" aria-label="Paso siguiente" disabled={last} className={round} onClick={() => onStep(index + 1)}><ChevronRight aria-hidden="true" className="size-5" /></Button>
      <Button type="button" variant="outline" className="ml-2 h-11 rounded-2xl px-4 max-lg:ml-auto" onClick={onEnd}>Terminar</Button>
    </div>
    <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.75 bg-border"><div className={cn(css.progress, "h-full origin-left bg-primary")} style={{ transform: `scaleX(${(index + 1) / steps.length})` }} /></div>
  </section>;
}
