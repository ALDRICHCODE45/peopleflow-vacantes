"use client";
import { ChevronDown } from "lucide-react";
import { cn } from "cn";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Participation } from "./model";
import { NO_SUBSTATE, stepOptions } from "./substates";

/** Where somebody is inside their column, and the way to change it without opening anything else. */
export function StepChip({ item, steps, disabled, onChange }: { item: Participation; steps: readonly { id: string; name: string }[]; disabled: boolean; onChange?: (id: string, step: string | null) => void }) {
  const now = steps.find(step => step.id === item.substate_id)?.name, name = item.candidate.full_name;
  const look = cn("inline-flex min-h-7.5 max-w-full items-center gap-1 self-start rounded-lg px-2.5 text-xs font-medium", now ? "bg-brand-selected font-semibold text-primary-text" : "text-muted-foreground ring-1 ring-border ring-inset");
  if (!onChange) return now ? <span className={look}><span className="truncate">{now}</span></span> : null;
  return <DropdownMenu>
    <DropdownMenuTrigger disabled={disabled} render={<button type="button" id={`candidate-step-${item.id}`} aria-label={`Paso de ${name}: ${now ?? "sin paso"}`} className={cn(look, "pr-1.5 outline-none hover:ring-1 hover:ring-brand-selected-edge hover:ring-inset focus-visible:pf-focus-outline disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:min-h-10")} />}>
      <span className="truncate">{now ?? "Sin paso"}</span><ChevronDown aria-hidden="true" className="size-3.5 shrink-0" /></DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="w-max max-w-72 min-w-44" onClick={event => event.stopPropagation()}>
      <DropdownMenuRadioGroup aria-label={`Paso de ${name}`} value={item.substate_id ?? NO_SUBSTATE} onValueChange={value => onChange(item.id, value === NO_SUBSTATE ? null : String(value))}>
        {stepOptions(steps).map(option => <DropdownMenuRadioItem closeOnClick key={option.value} value={option.value} className="min-h-10 pointer-coarse:min-h-11">{option.label}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}
