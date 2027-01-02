"use client";
import { useRef, type ReactNode } from "react";
import { Building2, ChevronDown } from "lucide-react";
import { Unfold } from "@/components/motion/unfold";
import { useContainerSize } from "@/features/process-templates/map/use-container-size";
import { cn } from "@/lib/utils";
import { scaleOf } from "../delivery/scale";
import type { Period } from "../period";
import styles from "./clients.module.css";
import { laneOf } from "./lane";
import { clientKey, type ClientFigure } from "./model";
import { change, nameOf, openText } from "./words";

/** Two letters to find a client at a glance; an area of the company carries its own mark. */
const initials = (name: string) => { const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").split(" ").filter(Boolean); return (words.length > 1 ? `${words[0][0]}${words[1][0]}` : (words[0] ?? "?").slice(0, 2)).toUpperCase(); };
/** Half of a date: the first and the last ones are never cut. */
const EDGE = 20;
const GRID = "@2xl/main:grid-cols-[42px_minmax(150px,210px)_minmax(0,1fr)_88px_20px]";

/** One lane per client, all over the same months. Touching one opens what goes with it right there. */
export function Lanes({ clients, period, asOf, long, opened, onOpen, children }: {
  clients: readonly ClientFigure[]; period: Period; asOf: string; long: boolean; opened?: string; onOpen: (id: string) => void; children: (client: ClientFigure) => ReactNode;
}) {
  // The empty space where the lanes go says how wide they are.
  const room = useRef<HTMLDivElement>(null), { width } = useContainerSize(room), now = Date.parse(asOf);
  const { x, columns } = scaleOf(period, 1, { width, height: 20, left: 0, right: 0, top: 0, bottom: 0 });
  return <div className="px-2 pt-1 pb-2 md:px-3.5">
    <div aria-hidden="true" className={cn("grid gap-x-4 px-2.5", GRID)}><div ref={room} className="min-w-0 @2xl/main:col-start-3">{width > 0 && <svg className={styles.axis} width={width} height={20}>{columns.map(({ at, label }) => <text key={at} x={Math.min(width - EDGE, Math.max(EDGE, at))} y={14} textAnchor="middle">{label}</text>)}</svg>}</div></div>
    <ul>{clients.map(client => {
      const id = clientKey(client), open = id === opened, name = nameOf(client), { lines, height } = laneOf(client.vacancies, x, now), known = client.requester?.kind === "client";
      return <li key={id} className={styles.item} data-open={open}>
        <button type="button" aria-expanded={open} onClick={() => onOpen(id)} className={cn("grid min-h-[66px] w-full grid-cols-[42px_minmax(0,1fr)_auto_18px] items-center gap-x-3 gap-y-2 rounded-[22px] px-2.5 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring @2xl/main:gap-x-4", GRID, !open && "hover:bg-muted/60")}>
          <span aria-hidden="true" className={cn("grid size-[42px] place-items-center rounded-[14px] text-sm font-bold [&_svg]:size-[19px]", known ? "bg-brand-selected text-brand-selected-foreground" : "bg-muted text-muted-foreground")}>{known ? initials(name) : <Building2 />}</span>
          <span className="min-w-0 leading-tight"><span className="block text-[15.5px] font-semibold wrap-anywhere">{name}</span><span className="mt-0.5 block text-[13px] text-muted-foreground">{change(client, long)}</span></span>
          <span aria-hidden="true" className="min-w-0 @max-2xl/main:order-last @max-2xl/main:col-span-4">{width > 0 && <svg className="pf-draw block" width={width} height={height}>{lines.map(({ vacancy: { vacancy, state }, x: left, y, width: length, height: thick }) => <g key={vacancy.draft_id} className={styles[state]}>
            <rect x={left} y={y} width={length} height={thick} rx={thick / 2} fill="var(--line)"><title>{vacancy.title}</title></rect>
            {/* Where many live at once the lines are thin, and their dots would touch. */}
            {state === "open" && thick >= 5 && <circle cx={Math.min(width - 5, left + length - 1)} cy={y + thick / 2} r={thick * 0.75} fill="var(--line)" stroke="var(--card)" strokeWidth={1.5} />}</g>)}</svg>}</span>
          <span className="text-right leading-tight tabular-nums"><span className="block text-[23px] font-semibold tracking-tight">{client.asked}<span className="sr-only">{client.asked === 1 ? " vacante pedida, " : " vacantes pedidas, "}</span></span><span className="block text-[13px] text-muted-foreground">{openText(client.open_now)}</span></span>
          <ChevronDown aria-hidden="true" className={cn("size-[18px] text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </button>
        <Unfold open={open}>{open && <div className="px-2.5 pt-1 pb-2">{children(client)}</div>}</Unfold>
      </li>;
    })}</ul>
  </div>;
}
