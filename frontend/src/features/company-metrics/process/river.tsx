"use client";
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ListOrdered } from "lucide-react";
import { cn } from "@/lib/utils";
import { number, plural } from "../model";
import type { ProcessColumn } from "./model";
import styles from "./process.module.css";
import { riverShape } from "./river-geometry";
import { days, finished, iconOf, isClients, isLast, isSlow, limitText, people, percent, piecesOf } from "./words";

/** What the river has room for under a column; the rest is in the column when it opens. */
const SHORT_PIECES = 3;
type Places = { at: number[]; middle: number; width: number; height: number; icon: number };

/** Everything a column says, for who cannot see the river. */
function spoken(column: ProcessColumn): string {
  const name = column.retired ? `${column.name}, ya no está en tu proceso` : column.name;
  if (isLast(column)) return `${name}: ${plural(column.hired, "persona contratada", "personas contratadas")}`;
  return [
    `${name}: ${people(column.arrived)} ${column.arrived === 1 ? "llegó" : "llegaron"} y ${number.format(column.moved_on)} ${column.moved_on === 1 ? "siguió" : "siguieron"}`,
    column.median_business_days === null ? null : `${column.median_business_days === 0 ? "se van el mismo día" : `tardan ${days(column.median_business_days)}`}, tu límite es de ${limitText(column.limit)}`,
    `${column.here_now === 1 ? "hoy está" : "hoy están"} ${number.format(column.here_now)}${column.stalled ? `, ${plural(column.stalled, "detenida", "detenidas")}` : ""}`,
  ].filter(Boolean).join("; ");
}

/**
 * The people of the process as a river through its columns: as wide as those who arrived, orange where they take longer than the
 * company asked for. `down`: on a phone it falls, and the chosen column opens in its place (`opened`).
 */
export function River({ columns, picked, down, onPick, opened }: { columns: ProcessColumn[]; picked?: string; down: boolean; onPick: (key: string) => void; opened?: ReactNode }) {
  const gradient = useId(), box = useRef<HTMLDivElement>(null);
  const [places, setPlaces] = useState<Places | null>(null);
  const measure = useRef(() => {});
  measure.current = () => {
    const frame = box.current;
    if (!frame) return;
    const around = frame.getBoundingClientRect(), icons = [...frame.querySelectorAll<HTMLElement>("[data-place]")].map(icon => icon.getBoundingClientRect());
    if (!icons.length) return;
    const left = (icon: DOMRect) => icon.left - around.left + frame.scrollLeft + icon.width / 2, top = (icon: DOMRect) => icon.top - around.top + icon.height / 2;
    const next: Places = { at: icons.map(down ? top : left), middle: (down ? left : top)(icons[0]), width: down ? frame.clientWidth : frame.scrollWidth, height: frame.clientHeight, icon: icons[0].width };
    // What is out of sight says so at its side: on the left under the names, on the right by fading.
    frame.dataset.before = String(frame.scrollLeft > 2);
    frame.dataset.after = String(!down && frame.scrollWidth - frame.clientWidth - frame.scrollLeft > 2);
    setPlaces(last => JSON.stringify(last) === JSON.stringify(next) ? last : next);
  };
  useLayoutEffect(() => measure.current(), [columns, down, picked]);
  // The names of an opened column arrive later and push the others down: the river follows them.
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure.current());
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  // In a long process the chosen column may be out of sight when the page opens.
  useEffect(() => {
    const frame = box.current, column = frame?.querySelector<HTMLElement>("[data-on=true]");
    if (!frame || !column || down || frame.scrollWidth <= frame.clientWidth) return;
    const start = column.offsetLeft - 120, end = column.offsetLeft + column.offsetWidth;
    if (start < frame.scrollLeft || end > frame.scrollLeft + frame.clientWidth) frame.scrollLeft = Math.max(0, start - frame.clientWidth / 3);
  }, [picked, down]);

  const ready = places && places.at.length === columns.length ? places : null;
  const water = ready && riverShape(columns.map((column, index) => ({ at: ready.at[index], people: column.arrived })), {
    middle: ready.middle, widest: down ? 76 : 150, before: down ? 38 : ready.icon * 1.25, after: down ? 30 : 40, down,
  });
  const colour = (column: ProcessColumn) => isLast(column) ? ["var(--status-success)", 0.5] as const : isSlow(column) ? ["var(--hot-band)", 0.62] as const : ["var(--primary)", 0.3] as const;

  return <div ref={box} role="group" aria-label="El recorrido de tu gente" className={styles.river} data-down={down} onScroll={() => measure.current()} style={{ "--columns": columns.length } as CSSProperties}>
    {!down && <div aria-hidden="true" className={`${styles.labels} text-[13px] leading-tight text-muted-foreground`}>
      <span>Llegaron</span><span>Siguieron adelante</span><span /><span>Tardan</span><span>Están hoy</span><span className="self-start pt-3">Lo que pusiste a trabajar</span>
    </div>}
    {columns.map((column, index) => <Fragment key={column.key}>
      <Lane column={column} next={columns[index + 1]?.name} on={column.key === picked} down={down} onPick={() => onPick(column.key)} />
      {down && column.key === picked && <div className={styles.opened}>{opened}</div>}
    </Fragment>)}
    {ready && water && <svg aria-hidden="true" className={styles.water} width={ready.width} height={ready.height} viewBox={`0 0 ${ready.width} ${ready.height}`}>
      <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1={down ? 0 : water.from} y1={down ? water.from : 0} x2={down ? 0 : water.to} y2={down ? water.to : 0}>
        <stop offset="0" stopColor="var(--primary)" stopOpacity="0" />
        {columns.map((column, index) => { const [stop, opacity] = colour(column); return <stop key={column.key} offset={water.places[index]} stopColor={stop} stopOpacity={opacity} />; })}
      </linearGradient>
      <path d={water.path} fill={`url(#${gradient})`} />
    </svg>}
    {ready && !down && columns.slice(0, -1).map((column, index) => {
      // While nobody has left, «0%» would say that nobody goes on.
      const share = finished(column) > 0 ? percent(column.moved_on, column.arrived) : null;
      return share && <span key={column.key} aria-hidden="true" className={styles.share} style={{ left: (ready.at[index] + ready.at[index + 1]) / 2, top: ready.middle }}>{share}</span>;
    })}
  </div>;
}

function Lane({ column, next, on, down, onPick }: { column: ProcessColumn; next?: string; on: boolean; down: boolean; onPick: () => void }) {
  const Icon = iconOf(column), last = isLast(column), slow = isSlow(column), pieces = piecesOf(column, next);
  const shown = pieces.slice(0, pieces.length > SHORT_PIECES ? SHORT_PIECES - 1 : SHORT_PIECES), rest = pieces.length - shown.length;
  const median = column.median_business_days;
  const name = <span className={cn(styles.name, "leading-tight font-semibold hyphens-auto wrap-break-word", down ? "col-start-2 self-end text-base" : "pt-1 text-sm text-balance")}>
    {column.name}{column.retired && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">Ya no está</span>}
  </span>;
  const arrived = <span className={down ? "col-start-3 row-start-1 self-end justify-self-end text-2xl leading-none font-semibold tracking-tight tabular-nums" : "text-[27px] font-semibold tracking-tight tabular-nums"}>{number.format(column.arrived)}</span>;
  const icon = <span data-place="" className={styles.place}><Icon aria-hidden="true" className="size-[22px]" /></span>;
  const shell = { type: "button", className: styles.column, "aria-label": spoken(column), "data-on": on, "data-slow": slow, "data-client": isClients(column), "data-last": last, onClick: onPick } as const;
  if (down) return <button {...shell} aria-expanded={on}>
    {icon}{name}{arrived}
    <span className="col-start-2 row-start-2 self-start text-sm text-muted-foreground">
      {last ? "Aquí termina" : median === null ? `Límite ${limitText(column.limit)}` : <><b className={slow ? "font-semibold text-(--hot)" : "font-semibold text-foreground"}>{days(median)}</b>{` · límite ${limitText(column.limit)}`}</>}
    </span>
    {!last && <span className="col-start-3 row-start-2 self-start justify-self-end text-right text-[13px] text-muted-foreground tabular-nums">{number.format(column.here_now)} hoy{column.stalled > 0 && <b className="block font-semibold text-(--hot)">{plural(column.stalled, "detenida", "detenidas")}</b>}</span>}
  </button>;
  return <button {...shell} aria-pressed={on}>
    {arrived}{icon}{name}
    <span className="pt-2 text-[15px] leading-tight font-semibold">{last ? <small className="text-[12.5px] font-normal text-muted-foreground">Aquí termina</small>
      : <><span className={slow ? "text-(--hot)" : undefined}>{median === null ? "—" : days(median)}</span><small className="mt-0.5 block text-[12.5px] font-normal text-muted-foreground">límite {limitText(column.limit)}</small></>}</span>
    <span className="pt-2 text-[15px] leading-tight font-semibold tabular-nums">{last ? <>{number.format(column.hired)}<small className="mt-0.5 block text-[12.5px] font-normal text-muted-foreground">{column.hired === 1 ? "contratada" : "contratadas"}</small></>
      : <>{number.format(column.here_now)}{column.stalled > 0 ? <small className="mt-0.5 block text-[12.5px] font-semibold text-(--hot)">{plural(column.stalled, "detenida", "detenidas")}</small>
        : <small className="mt-0.5 block text-[12.5px] font-normal text-muted-foreground">{column.here_now ? "al día" : "nadie"}</small>}</>}</span>
    <span className="grid w-full justify-items-center gap-1 self-start pt-2.5">
      {shown.map(piece => <Short key={piece.id} icon={<piece.icon aria-hidden="true" />}>{piece.short}</Short>)}
      {rest > 0 && <Short>{`y ${rest} más`}</Short>}
      {column.steps.length > 0 && <Short icon={<ListOrdered aria-hidden="true" />}>{plural(column.steps.length, "paso", "pasos")}</Short>}
    </span>
  </button>;
}
const Short = ({ icon, children }: { icon?: ReactNode; children: ReactNode }) => <span className="inline-flex max-w-full items-center gap-1.5 rounded-[9px] bg-background px-2 py-1 text-[12.5px] leading-tight font-medium ring-1 ring-border ring-inset [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-primary-text">{icon}<span className="truncate">{children}</span></span>;
