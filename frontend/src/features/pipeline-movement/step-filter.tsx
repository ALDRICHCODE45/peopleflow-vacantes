"use client";
import { ListFilter, X } from "lucide-react";
import { cn } from "cn";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Participation } from "./model";
import { NO_SUBSTATE, stepOptions } from "./substates";

const ALL = "all";

/** How many there are in a column with steps, which is also where one of them is chosen: it takes no room from the people, whatever the steps are. */
export function StepFilter({ id, name, label, count, steps, items, value, onChange }: { id: string; name: string; /** «6 candidatos» */ label: string; count: string; steps: readonly { id: string; name: string }[]; items: readonly Participation[]; value: string | null; onChange: (value: string | null) => void }) {
  const options = [{ value: ALL, label: "Todos", there: items.length }, ...stepOptions(steps).map(option => ({ ...option, there: items.filter(item => (item.substate_id ?? NO_SUBSTATE) === option.value).length }))];
  return <DropdownMenu>
    <DropdownMenuTrigger render={<button type="button" id={id} title="Ver por paso" aria-label={`Ver por paso en ${name}: ${label}`} className={cn("relative flex h-6 shrink-0 items-center gap-1 rounded-lg px-1.5 text-xs font-medium tabular-nums outline-none after:absolute after:-inset-2 focus-visible:pf-focus-outline", value === null ? "bg-card text-foreground ring-1 ring-border ring-inset hover:bg-brand-selected hover:text-primary-text aria-expanded:bg-brand-selected" : "bg-brand-selected text-primary-text ring-1 ring-brand-selected-edge ring-inset")} />}>
      <ListFilter aria-hidden="true" className="size-3.5" />{count}</DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-max max-w-72 min-w-52">
      <DropdownMenuRadioGroup aria-label={`Ver un paso de ${name}`} value={value ?? ALL} onValueChange={next => onChange(next === ALL ? null : String(next))}>
        {options.map(option => <DropdownMenuRadioItem closeOnClick key={option.value} value={option.value} disabled={!option.there} className="min-h-10 pointer-coarse:min-h-11"><span className="min-w-0 flex-1 truncate">{option.label}</span><span className="text-muted-foreground tabular-nums">{option.there}</span></DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}

/** Only while one is being looked at: which one, and the way back to everybody. */
export function StepSeen({ name, step, count, onClear }: { name: string; step: string; count: string; onClear: () => void }) {
  return <button type="button" aria-label={`Ver a todos en ${name}. Ahora solo «${step}», ${count}`} onClick={onClear} className="group/seen mx-0.5 mb-2.5 flex h-8 shrink-0 items-center gap-2 rounded-lg bg-brand-selected px-2.5 text-left text-xs font-semibold text-primary-text outline-none focus-visible:pf-focus-outline pointer-coarse:h-10">
    <span className="min-w-0 truncate">{step}</span><span className="shrink-0 font-medium tabular-nums opacity-80">{count}</span><X aria-hidden="true" className="ml-auto size-4 shrink-0 opacity-70 group-hover/seen:opacity-100" /></button>;
}
