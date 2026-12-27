"use client";
import { cn } from "cn";
import { Check, ChevronRight } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { givenName, initials, listNames } from "@/features/client-portal/model";
import { accentAvatar } from "@/lib/accent";
import type { Interview, Waiting } from "../model";
import { starts } from "../state";
import { addDays, capital, dayNumber, dayOf, longDay, monday, monthName, nearDay, weekdayName } from "../time";
import { monthStart } from "../use-calendar";

/** The month, to jump to any week: a dot where there is something. */
export function MiniMonth({ day, today, interviews, onDay }: { day: string; today: string; interviews: readonly Interview[]; onDay: (day: string) => void }) {
  const first = monthStart(day), busy = new Set(interviews.map(interview => dayOf(starts(interview)))), week = monday(day), month = day.slice(0, 7);
  const weeks = Array.from({ length: 6 }, (_, row) => Array.from({ length: 7 }, (_, column) => addDays(first, row * 7 + column))).filter(row => row.some(entry => entry.startsWith(month)));
  return <><p aria-hidden="true" className="mt-1 px-1.5 text-[15px] font-semibold">{capital(monthName(day))} de {day.slice(0, 4)}</p><table className="mt-1 w-full table-fixed border-separate border-spacing-y-0.5 text-center text-[13px] tabular-nums">
    <caption className="sr-only">{monthName(day)} de {day.slice(0, 4)}</caption>
    <thead><tr>{["L", "M", "M", "J", "V", "S", "D"].map((name, index) => <th key={index} scope="col" className="h-7 font-medium text-muted-foreground"><abbr title={weekdayName(addDays(first, index))} className="no-underline">{name}</abbr></th>)}</tr></thead>
    <tbody>{weeks.map(row => <tr key={row[0]} className={cn(row[0] === week && "[&>td]:bg-foreground/5 [&>td:first-child]:rounded-l-lg [&>td:last-child]:rounded-r-lg")}>{row.map(entry => <td key={entry} className="p-0">
      <button type="button" onClick={() => onDay(entry)} aria-label={`${longDay(entry)}${busy.has(entry) ? ", con entrevistas" : ""}`} aria-current={entry === today ? "date" : undefined}
        className={cn("relative mx-auto grid size-8 cursor-pointer place-items-center rounded-full outline-none hover:bg-foreground/8 focus-visible:pf-focus-outline", !entry.startsWith(month) && "text-muted-foreground/70", entry === today && "bg-primary font-semibold text-primary-foreground hover:bg-primary/90")}>
        {dayNumber(entry)}{busy.has(entry) && <span aria-hidden="true" className={cn("absolute bottom-0.5 size-1 rounded-full", entry === today ? "bg-primary-foreground" : "bg-primary")} />}</button></td>)}</tr>)}</tbody>
  </table></>;
}

/** «Laura puede jueves 7 o viernes 8», or why they are here. */
export function whyWaiting(waiting: Waiting): { text: string; good: boolean } {
  if (waiting.reason === "no_show") return { text: "No llegó a su entrevista", good: false };
  if (waiting.reason === "to_reschedule") return { text: "Hay que ponerle otra fecha", good: false };
  const days = waiting.client_days.map(nearDay), who = waiting.client ? givenName(waiting.client.name) && waiting.client.name : "El cliente";
  if (days.length === 0) return { text: waiting.client ? `${who} dijo que sí` : "Ya dijeron que sí", good: true };
  return { text: `Puede ${days.length > 3 ? `${days.slice(0, 2).join(", ")} y ${days.length - 2} días más` : listNames(days).replace(" y ", " o ").replace(" e ", " o ")}`, good: true };
}

/** Who waits for a time. Pressing one opens the form already on them. */
export function WaitingList({ waiting, picked, onPick }: { waiting: readonly Waiting[]; picked: string | null; onPick: (waiting: Waiting) => void }) {
  if (waiting.length === 0) return <p className="px-1 text-sm text-pretty text-muted-foreground">Nadie espera horario. Cuando un cliente apruebe a alguien, aparece aquí.</p>;
  return <ul className="grid gap-2">{waiting.map(entry => {
    const { text, good } = whyWaiting(entry), id = entry.candidate.participation_id;
    return <li key={id}><button type="button" aria-pressed={picked === id} onClick={() => onPick(entry)} className={cn("grid w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-2xl bg-card p-3 text-left ring-1 ring-border outline-none hover:ring-primary/40 focus-visible:pf-focus-outline motion-safe:transition-shadow", picked === id && "bg-brand-selected ring-2 ring-primary")}>
      <Avatar aria-hidden="true" className="size-9"><AvatarFallback className={cn("text-xs", accentAvatar)}>{initials(entry.candidate.full_name)}</AvatarFallback></Avatar>
      <span className="min-w-0"><span className="block truncate text-[15px] leading-snug font-semibold">{entry.candidate.full_name}</span><span className="block truncate text-[13px] text-muted-foreground">{entry.vacancy.title}</span></span>
      <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
      <span className={cn("col-span-3 mt-2 flex items-start gap-1.5 text-[13.5px] leading-snug font-medium", good ? "text-status-success" : "text-status-review")}>{good && <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" strokeWidth={2.6} />}<span className="min-w-0 text-pretty">{text}</span></span>
    </button></li>;
  })}</ul>;
}
