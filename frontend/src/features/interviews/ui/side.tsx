"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "cn";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { givenName, initials, listNames } from "@/features/client-portal/model";
import { accentAvatar } from "@/lib/accent";
import type { Interview, Waiting } from "../model";
import { starts } from "../state";
import { addDays, addMonths, capital, dayNumber, dayOf, landing, longDay, monday, monthLabel, monthName, nearDay, weekdayName } from "../time";
import { monthStart } from "../use-calendar";

const ARROW = "size-11 text-muted-foreground lg:size-8";
/** Nobody schedules further than two years ahead (interviews-v1), and before this there is little to look for. */
const AHEAD = 2, BEHIND = 5;
const STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };

/**
 * The month, to jump to any week: a dot where there is something. Its title opens the twelve months of any year in the
 * same place, so a far date takes two taps and nothing else moves.
 */
export function MiniMonth({ day, today, interviews, onDay }: { day: string; today: string; interviews: readonly Interview[]; /** `exact` when a day was chosen, and not only its month. */ onDay: (day: string, exact: boolean) => void }) {
  const month = day.slice(0, 7), [year, setYear] = useState<number | null>(null), picking = year !== null, thisYear = Number(today.slice(0, 4));
  const title = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), id = useId();
  useEffect(() => { if (picking) panel.current?.querySelector<HTMLElement>("[aria-current=true]")?.focus(); }, [picking]);
  const close = () => { setYear(null); title.current?.focus(); };
  const jump = (to: string) => onDay(landing(to, today), false);
  // Arrows walk the months as they are seen: three in a row.
  function walk(event: KeyboardEvent, from: number) {
    const step = STEPS[event.nativeEvent.code];
    if (!step) return;
    event.preventDefault();
    if (from + step >= 1 && from + step <= 12) panel.current?.querySelector<HTMLElement>(`[data-month="${from + step}"]`)?.focus();
  }
  return <section aria-label="Ir a otra fecha" onKeyDown={event => { if (picking && event.nativeEvent.code === "Escape") { event.stopPropagation(); close(); } }}>
    <div className="flex items-center gap-0.5">
      <button ref={title} type="button" aria-expanded={picking} aria-controls={id} onClick={() => setYear(picking ? null : Number(day.slice(0, 4)))} className="mr-auto -ml-0.5 inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-2 text-[15px] font-semibold outline-none hover:bg-foreground/5 focus-visible:pf-focus-outline lg:min-h-8">
        <span aria-live="polite">{capital(monthName(day))} de {day.slice(0, 4)}</span><ChevronDown aria-hidden="true" className={cn("size-4 text-muted-foreground motion-safe:transition-transform", picking && "rotate-180")} /></button>
      {!picking && <><Button type="button" variant="ghost" size="icon" className={ARROW} aria-label="Mes anterior" onClick={() => jump(addMonths(month, -1))}><ChevronLeft aria-hidden="true" /></Button>
        <Button type="button" variant="ghost" size="icon" className={ARROW} aria-label="Mes siguiente" onClick={() => jump(addMonths(month, 1))}><ChevronRight aria-hidden="true" /></Button></>}
    </div>
    {/* As tall as a month of six weeks: changing what is inside moves nothing below. */}
    <div id={id} className="mt-1 min-h-73 lg:min-h-59">{picking ? <div ref={panel} className="motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-98 motion-safe:duration-150">
      <div className="flex items-center justify-between rounded-xl bg-foreground/5 px-1"><Button type="button" variant="ghost" size="icon" className={ARROW} aria-label="Año anterior" disabled={year <= thisYear - BEHIND} onClick={() => setYear(year - 1)}><ChevronLeft aria-hidden="true" /></Button>
        <span aria-live="polite" className="text-[15px] font-semibold tabular-nums">{year}</span><Button type="button" variant="ghost" size="icon" className={ARROW} aria-label="Año siguiente" disabled={year >= thisYear + AHEAD} onClick={() => setYear(year + 1)}><ChevronRight aria-hidden="true" /></Button></div>
      <div role="group" aria-label={`Meses de ${year}`} className="mt-2 grid grid-cols-3 gap-1.5">{Array.from({ length: 12 }, (_, index) => {
        const to = `${year}-${String(index + 1).padStart(2, "0")}`, on = to === month, now = today.startsWith(to);
        return <button key={index} type="button" data-month={index + 1} aria-current={on ? "true" : undefined} aria-label={`${monthName(`${to}-01`)} de ${year}${now ? ", este mes" : ""}`} onKeyDown={event => walk(event, index + 1)} onClick={() => { jump(to); close(); }}
          className={cn("min-h-12 cursor-pointer rounded-xl text-sm font-medium capitalize outline-none hover:bg-foreground/8 focus-visible:pf-focus-outline motion-safe:transition-[scale,background-color] motion-safe:active:scale-[.95] lg:min-h-10.5", now && "font-semibold text-primary-text ring-1 ring-primary/40 ring-inset", on && "bg-primary font-semibold text-primary-foreground ring-0 hover:bg-primary/90")}>{monthLabel(index + 1)}</button>;
      })}</div>
    </div> : <Days day={day} today={today} interviews={interviews} onDay={target => onDay(target, true)} />}</div>
  </section>;
}

function Days({ day, today, interviews, onDay }: { day: string; today: string; interviews: readonly Interview[]; onDay: (day: string) => void }) {
  const first = monthStart(day), busy = new Set(interviews.map(interview => dayOf(starts(interview)))), week = monday(day), month = day.slice(0, 7);
  const weeks = Array.from({ length: 6 }, (_, row) => Array.from({ length: 7 }, (_, column) => addDays(first, row * 7 + column))).filter(row => row.some(entry => entry.startsWith(month)));
  return <table className="w-full table-fixed border-separate border-spacing-y-0.5 text-center text-[13px] tabular-nums">
    <caption className="sr-only">{monthName(day)} de {day.slice(0, 4)}</caption>
    <thead><tr>{["L", "M", "M", "J", "V", "S", "D"].map((name, index) => <th key={index} scope="col" className="h-7 font-medium text-muted-foreground"><abbr title={weekdayName(addDays(first, index))} className="no-underline">{name}</abbr></th>)}</tr></thead>
    <tbody>{weeks.map(row => <tr key={row[0]} className={cn(row[0] === week && "[&>td]:bg-foreground/5 [&>td:first-child]:rounded-l-lg [&>td:last-child]:rounded-r-lg")}>{row.map(entry => <td key={entry} className="p-0">
      <button type="button" onClick={() => onDay(entry)} aria-label={`${longDay(entry)}${busy.has(entry) ? ", con entrevistas" : ""}`} aria-current={entry === today ? "date" : undefined}
        className={cn("relative mx-auto grid size-10 cursor-pointer place-items-center rounded-full outline-none lg:size-8 hover:bg-foreground/8 focus-visible:pf-focus-outline", !entry.startsWith(month) && "text-muted-foreground", entry === today && "bg-primary font-semibold text-primary-foreground hover:bg-primary/90")}>
        {dayNumber(entry)}{busy.has(entry) && <span aria-hidden="true" className={cn("absolute bottom-0.5 size-1 rounded-full", entry === today ? "bg-primary-foreground" : "bg-primary")} />}</button></td>)}</tr>)}</tbody>
  </table>;
}

const COLUMN_WITH = { recruiter: " contigo", client: " con tu cliente", both: " contigo y con tu cliente" };

/** «Laura puede jueves 7 o viernes 8», or why they are here. */
export function whyWaiting(waiting: Waiting): { text: string; good: boolean } {
  if (waiting.reason === "no_show") return { text: "No llegó a su entrevista", good: false };
  if (waiting.reason === "to_reschedule") return { text: "Hay que ponerle otra fecha", good: false };
  if (waiting.reason === "column") return { text: `${waiting.stage ? `En «${waiting.stage.name}» le` : "Le"} toca entrevista${waiting.with ? COLUMN_WITH[waiting.with] : ""}`, good: true };
  const days = waiting.client_days.map(nearDay), who = waiting.client ? givenName(waiting.client.name) && waiting.client.name : "El cliente";
  if (days.length === 0) return { text: waiting.client ? `${who} dijo que sí` : "Ya dijeron que sí", good: true };
  return { text: `Puede ${days.length > 3 ? `${days.slice(0, 2).join(", ")} y ${days.length - 2} días más` : listNames(days).replace(" y ", " o ").replace(" e ", " o ")}`, good: true };
}

/** Who waits for a time. Pressing one opens the form already on them. */
export function WaitingList({ waiting, picked, onPick }: { waiting: readonly Waiting[]; picked: string | null; onPick: (waiting: Waiting) => void }) {
  if (waiting.length === 0) return <p className="px-1 text-sm text-pretty text-muted-foreground">Nadie espera horario. Cuando un cliente apruebe a alguien, aparece aquí.</p>;
  return <ul className="grid grid-cols-1 gap-2">{waiting.map(entry => {
    const { text, good } = whyWaiting(entry), id = entry.candidate.participation_id;
    return <li key={id}><button type="button" aria-pressed={picked === id} onClick={() => onPick(entry)} className={cn("grid w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-2xl bg-card p-3 text-left ring-1 ring-border outline-none hover:ring-primary/40 focus-visible:pf-focus-outline motion-safe:transition-shadow", picked === id && "bg-brand-selected ring-2 ring-primary")}>
      <Avatar aria-hidden="true" className="size-9"><AvatarFallback className={cn("text-xs", accentAvatar)}>{initials(entry.candidate.full_name)}</AvatarFallback></Avatar>
      <span className="min-w-0"><span className="block truncate text-[15px] leading-snug font-semibold">{entry.candidate.full_name}</span><span className="line-clamp-2 text-[13px] leading-snug wrap-anywhere text-muted-foreground">{entry.vacancy.title}</span></span>
      <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
      <span className={cn("col-span-3 mt-2 flex items-start gap-1.5 text-[13.5px] leading-snug font-medium", good ? "text-status-success" : "text-status-review")}>{good && <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" strokeWidth={2.6} />}<span className="min-w-0 text-pretty">{text}</span></span>
    </button></li>;
  })}</ul>;
}
