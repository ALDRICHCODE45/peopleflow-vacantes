"use client";
import { useId, useRef, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { useContainerSize } from "@/features/process-templates/map/use-container-size";
import type { Period } from "../period";
import styles from "./delivery.module.css";
import type { Delivery, DeliveryTime } from "./model";
import { lineAt, nearest, scaleOf, smooth } from "./scale";
import { spoken } from "./words";

/** The colours of the two people that can be compared. */
export const TONES = ["var(--primary)", "var(--two)"] as const;
const tone = (value: string) => ({ "--tone": value }) as CSSProperties;

/**
 * Every delivered vacancy is a dot: when it was delivered and how long it took; the line is the usual around each moment. With
 * somebody chosen, only theirs stand out, each with their own line. One stop for the keyboard: the arrows go from one to the next.
 */
export function DotsChart({ data, period, compared, picked, onPick }: {
  data: DeliveryTime; period: Period; compared: { id: string; line: DeliveryTime["line"] }[]; picked: Delivery | null; onPick: (delivery: Delivery | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null), { width } = useContainerSize(box), fade = useId();
  const small = width < 560, frame = { width, height: small ? 250 : 312, left: 32, right: 12, top: 14, bottom: 28 };
  const { deliveries } = data, scale = scaleOf(period, Math.max(0, ...deliveries.map(one => one.business_days)), frame);
  const points = deliveries.map(delivery => {
    const index = compared.findIndex(({ id }) => delivery.people.includes(id));
    return { delivery, x: scale.x(Date.parse(delivery.delivered_at)), y: scale.y(delivery.business_days), off: compared.length > 0 && index < 0, tone: TONES[Math.max(0, index)] };
  });
  const within = points.filter(point => !point.off), stop = within.find(point => point.delivery === picked) ?? within[0];
  const path = (line: DeliveryTime["line"]) => smooth(line.map(({ date, median_business_days }) => [scale.x(lineAt(date)), scale.y(median_business_days)] as const));
  const lines = compared.length ? compared.map(({ line }, index) => ({ line, tone: TONES[index] })) : [{ line: data.line, tone: TONES[0] }];

  const touch = (event: MouseEvent<SVGSVGElement>) => {
    const { left, top } = event.currentTarget.getBoundingClientRect(), found = nearest(within, event.clientX - left, event.clientY - top);
    onPick(found && found.delivery !== picked ? found.delivery : null);
  };
  const move = (event: KeyboardEvent<SVGGElement>, index: number) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onPick(within[index].delivery === picked ? null : within[index].delivery); return; }
    if (event.key === "Escape" && picked) { onPick(null); return; }
    if (!step || !within[index + step]) return;
    event.preventDefault();
    onPick(within[index + step].delivery);
    box.current?.querySelectorAll<SVGGElement>("g[role=button]")[index + step]?.focus();
  };
  return <div ref={box} className="min-w-0" style={{ minHeight: frame.height }}>
    {width > 0 && <svg className={`${styles.chart} pf-draw`} width={width} height={frame.height} role="group" aria-label={`${deliveries.length === 1 ? "La vacante entregada" : `Las ${deliveries.length} vacantes entregadas`}, con los días que tardó cada una. Usa las flechas para ir de una a otra.`} onClick={touch}>
      <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--primary)" stopOpacity="0.16" /><stop offset="1" stopColor="var(--primary)" stopOpacity="0" /></linearGradient>
      <g aria-hidden="true">
        {scale.rows.map(days => <g key={days}><line className={styles.grid} x1={frame.left} x2={width - frame.right} y1={scale.y(days)} y2={scale.y(days)} /><text x={frame.left - 9} y={scale.y(days) + 4} textAnchor="end">{days}</text></g>)}
        {scale.columns.map(({ at, label }) => <text key={at} x={at} y={frame.height - 6} textAnchor="middle">{label}</text>)}
        {compared.length === 0 && data.line.length > 1 && <path fill={`url(#${fade})`} d={`${path(data.line)}L${scale.x(lineAt(data.line.at(-1)!.date))},${scale.y(0)}L${scale.x(lineAt(data.line[0].date))},${scale.y(0)}Z`} />}
        {lines.map(({ line, tone: value }, index) => <path key={index} className={styles.line} style={tone(value)} d={path(line)} />)}
        {points.filter(point => point.off).map(({ delivery, x, y }) => <g key={delivery.vacancy.draft_id} className={styles.dot} data-off="true" data-late={delivery.business_days_late !== null} style={tone(TONES[0])}><circle cx={x} cy={y} r={5} /></g>)}
      </g>
      {within.map(({ delivery, x, y, tone: value }, index) => <g key={delivery.vacancy.draft_id} role="button" tabIndex={stop?.delivery === delivery ? 0 : -1} aria-label={spoken(delivery, data.names)} aria-pressed={delivery === picked}
        className={styles.dot} data-on={delivery === picked} data-late={delivery.business_days_late !== null} style={tone(value)} onKeyDown={event => move(event, index)}><circle cx={x} cy={y} r={5} /></g>)}
    </svg>}
  </div>;
}

/** The same dots in a row, so people and kinds of vacancy are compared at a glance. */
export function Strip({ all, median, team, most, tone: value = TONES[0] }: { all: readonly Delivery[]; median: number; team: number; most: number; tone?: string }) {
  const at = (days: number) => ({ left: `${Math.min(1, days / most) * 100}%` });
  return <span aria-hidden="true" className={styles.strip} style={tone(value)}><u className="-inset-y-3 @max-2xl/main:inset-y-0.5" style={at(team)} />{all.map(one => <i key={one.vacancy.draft_id} style={at(one.business_days)} />)}<b style={at(median)} /></span>;
}
