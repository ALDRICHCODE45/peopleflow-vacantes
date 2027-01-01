"use client";
import Link from "next/link";
import { Settings2 } from "lucide-react";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Board, Participation } from "./model";
import { NO_SUBSTATE, stepOptions, stepsFor } from "./substates";

export function SubstateSelect({ board, item, onChange, disabled, describedBy, configHref }: { board: Board; item: Participation; onChange: (id: string, value: string | null) => void; disabled?: boolean; describedBy?: string; configHref?: string }) {
  if (item.discard || board.stages.some(stage => stage.id === item.stage_id && stage.kind === "placement")) return null;
  const options = stepOptions(stepsFor(board, item));
  const id = `candidate-substate-${item.id}`;
  // With no steps there is nothing to choose, only where to make them.
  if (options.length < 2) return configHref ? <Link href={configHref} className="inline-flex min-h-10 items-center gap-1.5 rounded-md text-sm font-medium text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline"><Settings2 aria-hidden="true" className="size-4" />Agregar pasos a esta columna</Link> : null;
  return <FieldGroup className="w-full min-w-0 sm:w-48"><Field>
    <FieldLabel htmlFor={id} className="sr-only">Paso</FieldLabel>
    <Select items={options} value={item.substate_id ?? NO_SUBSTATE} disabled={disabled} onValueChange={value => { if (value !== null) onChange(item.id, value === NO_SUBSTATE ? null : value); }}>
      <SelectTrigger id={id} aria-label="Paso" aria-describedby={describedBy} className="min-h-10 w-full"><SelectValue /></SelectTrigger>
      <SelectContent><SelectGroup>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectGroup></SelectContent>
    </Select>
  </Field></FieldGroup>;
}
