"use client";
import { useId } from "react";
import { CalendarClock, CalendarPlus, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { givenName, listNames } from "@/features/client-portal/model";
import type { Participation } from "@/features/pipeline-movement/model";
import type { Interview } from "../model";
import { starts } from "../state";
import { addDays, capital, clock, dayNumber, dayOf, longDay, minuteOf, nearDay, shortWeekday } from "../time";
import { Standing } from "../ui/standing";
import { useVacancyInterviews } from "./state";

/** «hoy, 10:30», «mañana, 10:30», «jue 7, 10:30» */
function shortWhen(interview: Interview, now: Date): string {
  const day = dayOf(starts(interview)), today = dayOf(now);
  return `${day === today ? "hoy" : day === addDays(today, 1) ? "mañana" : `${shortWeekday(day)} ${dayNumber(day)}`}, ${clock(minuteOf(starts(interview)))}`;
}

/** In the menu of a card: another interview is always possible, so the one that exists is on the card and not here. */
export function ScheduleMenuItem({ item, disabled }: { item: Participation; disabled?: boolean }) {
  const state = useVacancyInterviews();
  if (!state || item.discard) return null;
  return <DropdownMenuItem className="min-h-10" disabled={disabled || state.preparing !== null} onClick={() => void state.schedule(item)}><CalendarPlus aria-hidden="true" />Agendar entrevista</DropdownMenuItem>;
}

/** One quiet line on the card: when it is and what it lacks. */
export function CardInterview({ item }: { item: Participation }) {
  const state = useVacancyInterviews(), next = state?.nextOf(item.id);
  if (!state?.now || !next) return null;
  const when = shortWhen(next, state.now);
  return <button type="button" onClick={() => state.open(next)} aria-label={`Ver la entrevista de ${item.candidate.full_name}, ${when}`}
    className="-mx-1 flex min-h-7 cursor-pointer items-center gap-1.5 rounded-md px-1 text-left text-xs text-foreground outline-none hover:bg-muted focus-visible:pf-focus-outline pointer-coarse:min-h-11">
    <CalendarClock aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" /><span className="shrink-0 font-medium tabular-nums">{capital(when)}</span><Standing interview={next} now={state.now} /></button>;
}

/** In the sheet and in the inbox: the interview they have, or the way to schedule one. */
export function CandidateInterview({ item, disabled }: { item: Participation; disabled?: boolean }) {
  const state = useVacancyInterviews(), next = state?.nextOf(item.id);
  if (!state?.now) return null;
  if (!next) return item.discard ? null : <Button id={`candidate-schedule-${item.id}`} type="button" variant="outline" className="h-10 w-fit max-sm:h-11 max-sm:w-full" disabled={disabled || state.preparing !== null} aria-busy={state.preparing === item.id} onClick={() => void state.schedule(item)}>
    {state.preparing === item.id ? <Spinner aria-hidden="true" data-icon="inline-start" /> : <CalendarPlus aria-hidden="true" data-icon="inline-start" />}Agendar entrevista</Button>;
  const day = dayOf(starts(next));
  return <button type="button" onClick={() => state.open(next)} className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left ring-1 ring-border outline-none ring-inset hover:bg-muted/60 focus-visible:pf-focus-outline">
    <CalendarClock aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold"><span className="sr-only">Entrevista: </span>{capital(longDay(day))}, {clock(minuteOf(starts(next)))}</span><span className="flex min-w-0 text-[13px]"><Standing interview={next} now={state.now} /></span></span>
    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></button>;
}

/** Inside the discard dialog: their interview does not go away on its own, and cancelling it tells other people (E13). */
export function DiscardInterview({ interviews, checked, disabled, onChange }: { interviews: Interview[]; checked: boolean; disabled?: boolean; onChange: (next: boolean) => void }) {
  const id = useId();
  if (interviews.length === 0) return null;
  const [first] = interviews, names = [...new Set(interviews.flatMap(item => item.guests.filter(guest => guest.told).map(guest => guest.me ? "ti" : givenName(guest.name))))];
  return <div className="flex items-start gap-3 rounded-xl p-3 ring-1 ring-border"><Checkbox id={id} className="mt-0.5 size-5 border-control-edge" checked={checked} disabled={disabled} onCheckedChange={value => onChange(value === true)} aria-describedby={`${id}-help`} />
    <div className="min-w-0"><label htmlFor={id} className="block cursor-pointer text-sm font-medium">Cancelar también {interviews.length === 1 ? `su entrevista del ${nearDay(dayOf(starts(first)))} a las ${clock(minuteOf(starts(first)))}` : `sus ${interviews.length} entrevistas`}</label>
      <p id={`${id}-help`} className="mt-0.5 text-sm text-pretty text-muted-foreground">{checked ? names.length > 0 ? `Le avisamos por correo a ${listNames(names)}.` : "Nadie recibe un correo: todavía no salía la invitación." : "Si no, sigue en pie y te lo recordamos en tu bandeja."}</p></div></div>;
}
