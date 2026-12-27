"use client";
import { cn } from "cn";
import type { Interview } from "../model";
import { starts, withWhom } from "../state";
import { capital, clock, dayNumber, dayOf, longDay, minuteOf, shortWeekday } from "../time";
import { Standing, wayOf } from "./standing";
import { byStart } from "./week";

/** The seven days of the week under the thumb. */
export function DayStrip({ days, day, today, interviews, onDay }: { days: string[]; day: string; today: string; interviews: readonly Interview[]; onDay: (day: string) => void }) {
  const busy = new Set(interviews.map(interview => dayOf(starts(interview))));
  return <nav aria-label="Días de la semana" className="grid shrink-0 gap-1 px-3 pb-2.5" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>{days.map(entry => <button key={entry} type="button" onClick={() => onDay(entry)} aria-current={entry === day ? "date" : undefined} aria-label={`${longDay(entry)}${busy.has(entry) ? ", con entrevistas" : ""}`}
    className={cn("relative min-h-15 cursor-pointer rounded-2xl pt-1.5 pb-2.5 text-center text-xs leading-tight text-muted-foreground capitalize outline-none focus-visible:pf-focus-outline", entry === day && "bg-primary text-primary-foreground")}>
    {shortWeekday(entry)}<span className={cn("block text-lg font-semibold tabular-nums", entry !== day && (entry === today ? "text-primary-text" : "text-foreground"))}>{dayNumber(entry)}</span>
    {busy.has(entry) && <span aria-hidden="true" className={cn("absolute bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full", entry === day ? "bg-primary-foreground" : "bg-primary")} />}</button>)}</nav>;
}

/** One day, in order, with the present where it goes. */
export function DayList({ day, interviews, now, loading, onOpen }: { day: string; interviews: readonly Interview[]; now: Date; loading: boolean; onOpen: (interview: Interview) => void }) {
  const today = dayOf(now), items = interviews.filter(interview => dayOf(starts(interview)) === day).sort(byStart), next = items.findIndex(item => starts(item) > now);
  const present = day === today && items.length > 0 ? <li key="now" aria-hidden="true" className="flex items-center gap-2 py-1 text-[13px] font-semibold text-primary-text after:h-px after:flex-1 after:bg-primary/40">Ahora, {clock(minuteOf(now))}</li> : null;
  const rows = items.map(item => { const way = wayOf(item.mode); return <li key={item.id} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-2">
    <time dateTime={item.starts_at} className="pt-3.5 text-right text-sm text-muted-foreground tabular-nums">{clock(minuteOf(starts(item)))}</time>
    <button type="button" data-interview={item.id} onClick={() => onOpen(item)} className="cursor-pointer rounded-2xl bg-card px-4 py-3 text-left ring-1 ring-border outline-none focus-visible:pf-focus-outline motion-safe:active:scale-[.985] motion-safe:transition-transform">
      <span className="block leading-snug font-semibold break-words">{item.candidate.full_name}</span><span className="block text-sm text-muted-foreground">{way.label}, {withWhom(item)}</span><Standing interview={item} now={now} className="mt-1.5 text-sm" /></button></li>; });
  if (present) rows.splice(next < 0 ? rows.length : next, 0, present);
  return <section aria-labelledby="agenda-day"><h2 id="agenda-day" className="px-1 pb-2.5 text-[17px] font-semibold tracking-tight">{day === today ? `Hoy, ${dayNumber(day)} de ${longDay(day).split(" de ")[1]}` : capital(longDay(day))}</h2>
    {rows.length > 0 ? <ul className="grid gap-2.5">{rows}</ul> : <p className="px-1 text-[15px] text-muted-foreground">{loading ? "Leyendo tus entrevistas" : "No tienes entrevistas este día."}</p>}</section>;
}
