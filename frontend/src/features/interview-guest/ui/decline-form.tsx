"use client";

import { useId, useState } from "react";
import { cn } from "cn";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Textarea } from "@/components/ui/textarea";
import { calendarDay, dayParts } from "@/features/client-portal/dates";
import { workingDays } from "@/features/client-portal/model";
import { buzz } from "@/features/client-portal/ui/hooks";
import { InlineError } from "@/features/client-portal/ui/sheets";
import { FARTHEST_DAY, MAX_DAYS, MAX_NOTE, PARTS, ZONE, type Part } from "../model";

export type Draft = { days: string[]; part: Part | null; note: string };
export const EMPTY: Draft = { days: [], part: null, note: "" };

const OFFERED = 6;
const CHIP = "rounded-2xl bg-card text-center text-muted-foreground ring-1 ring-border outline-none ring-inset transition-[scale,background-color,box-shadow] duration-150 focus-visible:pf-focus-outline motion-safe:active:scale-[.95] motion-reduce:transition-none";
const ON = "bg-brand-selected text-brand-selected-foreground ring-2 ring-primary";
const LABEL = "mb-2.5 block text-[15px] font-semibold";

/** When they can. Nothing here is required: saying no is enough. */
export function DeclineForm({ draft, onDraft, now }: { draft: Draft; onDraft: (next: Draft) => void; now: string }) {
  const id = useId();
  const today = calendarDay(new Date(now), ZONE);
  const [problem, setProblem] = useState<string | null>(null);
  const offered = [...new Set([...draft.days, ...workingDays(today, OFFERED)])].sort();
  const toggle = (day: string) => {
    if (!draft.days.includes(day) && draft.days.length >= MAX_DAYS) return setProblem(`Con ${MAX_DAYS} días basta. Quita uno para elegir otro.`);
    setProblem(null);
    buzz(6);
    onDraft({ ...draft, days: draft.days.includes(day) ? draft.days.filter(entry => entry !== day) : [...draft.days, day].sort() });
  };
  const another = (day: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    const away = (Date.parse(day) - Date.parse(today)) / 86_400_000;
    if (away < 0 || away > FARTHEST_DAY) return setProblem("Elige un día de los próximos seis meses.");
    if (draft.days.includes(day)) return setProblem(null);
    toggle(day);
  };

  return <>
    <div role="group" aria-labelledby={`${id}-days`} className="mt-6">
      <span id={`${id}-days`} className={LABEL}>Días</span>
      <div className="grid grid-cols-3 gap-2 @md:grid-cols-6">{offered.map(day => {
        const { weekday, number, month, full } = dayParts(day), on = draft.days.includes(day);
        return <button key={day} type="button" aria-pressed={on} aria-label={full} onClick={() => toggle(day)} className={cn(CHIP, "min-h-18 py-1.5 text-sm leading-tight", on && ON)}>
          <span className="block capitalize">{weekday}</span><span className={cn("block text-[19px] font-semibold", !on && "text-foreground")}>{number}</span><span className="block text-xs">{month}</span></button>;
      })}</div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2"><span id={`${id}-other`} className="text-[15px] text-muted-foreground">Otro día</span>
        <DatePickerField id={`${id}-date`} value="" onChange={another} aria-labelledby={`${id}-other`} className="min-h-12 flex-1 rounded-2xl text-base" /></div>
      {problem && <div className="mt-2"><InlineError>{problem}</InlineError></div>}
    </div>
    <div role="group" aria-labelledby={`${id}-part`} className="mt-6">
      <span id={`${id}-part`} className={LABEL}>Horario</span>
      <div className="grid grid-cols-3 gap-2">{PARTS.map(({ value, label }) => {
        const on = draft.part === value;
        return <button key={value} type="button" aria-pressed={on} onClick={() => { buzz(6); onDraft({ ...draft, part: on ? null : value }); }} className={cn(CHIP, "min-h-12 px-1 text-[15px] leading-tight font-medium text-foreground", on && ON)}>{label}</button>;
      })}</div>
    </div>
    <label htmlFor={`${id}-note`} className={cn(LABEL, "mt-6")}>Algo más <span className="font-normal text-muted-foreground">Opcional</span></label>
    <Textarea id={`${id}-note`} maxLength={MAX_NOTE} value={draft.note} onChange={event => onDraft({ ...draft, note: event.target.value })} placeholder="Ese día trabajo hasta las 6" className="max-h-52 min-h-24 resize-none rounded-2xl bg-input/55 px-4 py-3.5 text-base leading-snug md:text-base" />
  </>;
}
