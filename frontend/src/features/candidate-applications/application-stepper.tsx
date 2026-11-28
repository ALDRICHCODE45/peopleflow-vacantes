"use client";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type StepState = "done" | "current" | "error" | "todo";
/** One stepper entry: `status` is the visible word under the name («Listo», «En curso», «Pendiente», «2 por responder»). */
export type StepItem = { name: string; state: StepState; status: string; onSelect?: () => void };

const COLUMNS = { 3: "grid-cols-3", 4: "grid-cols-4" } as const;

/**
 * Real stepper of design/application-flow/02 (design/system.md has none; deviation 1 of its self-check): names and states
 * of every step, the current one marked with `aria-current="step"`, finished steps as buttons back to them. Desktop is a
 * card with a dot, the name and the state; the phone keeps the same list as segmented bars with the name below and the
 * state for assistive technology only.
 */
export function ApplicationStepper({ steps }: { steps: StepItem[] }) {
  const index = steps.findIndex(step => step.state === "current" || step.state === "error");
  const current = index >= 0 ? steps[index] : undefined;
  return <nav aria-label="Pasos de la postulación" className="flex min-w-0 flex-col gap-2 lg:rounded-[22px] lg:bg-card lg:p-2 lg:shadow-sm lg:ring-1 lg:ring-foreground/5 lg:dark:ring-foreground/10">
    {/* The list already names the current step; this phone row repeats it visually, so it stays out of the tree. */}
    {current && <div aria-hidden="true" className="flex items-baseline justify-between gap-2 lg:hidden">
      <span className="font-heading text-[15px] leading-[22px] font-semibold">{current.name}</span>
      <span className="text-xs text-muted-foreground">Paso {index + 1} de {steps.length}</span>
    </div>}
    <ol className={cn("grid min-w-0 gap-1 lg:flex lg:gap-0", COLUMNS[steps.length as 3 | 4] ?? "grid-cols-4")}>
      {steps.map((step, position) => <StepEntry key={step.name} step={step} position={position} />)}
    </ol>
  </nav>;
}

function StepEntry({ step, position }: { step: StepItem; position: number }) {
  const { name, state, status, onSelect } = step;
  const done = state === "done", active = state === "current" || state === "error", error = state === "error";
  const tile = cn("flex min-h-11 w-full min-w-0 flex-1 flex-col items-stretch justify-start gap-1 rounded-2xl text-left lg:min-h-14 lg:flex-row lg:items-center lg:gap-2.5 lg:px-3 lg:py-2",
    active && "lg:bg-primary/8 lg:ring-1 lg:ring-inset lg:ring-primary/30");
  const body = <>
    <span aria-hidden="true" className={cn("h-1 w-full rounded-full bg-border lg:hidden", (done || active) && "bg-selection", error && "bg-destructive")} />
    <span aria-hidden="true" className={cn("hidden size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums lg:grid",
      done || state === "current" ? "bg-selection text-selection-foreground" : error ? "bg-destructive/10 text-status-danger ring-1 ring-inset ring-destructive/40" : "bg-muted text-muted-foreground")}>
      {done ? <Check className="size-3.5 stroke-[3]" /> : error ? "!" : position + 1}
    </span>
    <span className="flex min-w-0 flex-col">
      <span data-step-name className={cn("truncate text-[11px] leading-[14px] font-medium lg:text-sm lg:leading-5", state === "todo" && "text-muted-foreground", active && "font-semibold text-foreground lg:font-medium", error && "max-lg:text-status-danger")}>{name}</span>
      <span className={cn("truncate text-xs leading-4 text-muted-foreground max-lg:sr-only", error && "font-medium text-status-danger")}>{status}</span>
    </span>
  </>;
  return <li aria-current={active ? "step" : undefined} data-state={state} className="flex min-w-0 items-center lg:flex-[1.2] lg:first:flex-1">
    {position > 0 && <span aria-hidden="true" className={cn("mx-1 hidden h-0.5 w-6 shrink-0 rounded-full bg-border lg:block", (done || active) && "bg-selection")} />}
    {done && onSelect
      ? <Button variant="ghost" onClick={onSelect} aria-label={`${name}, listo. Volver a este paso`} className={cn(tile, "h-auto border-0 p-0 font-normal whitespace-normal lg:p-2 lg:px-3")}>{body}</Button>
      : <div className={tile}>{body}</div>}
  </li>;
}
