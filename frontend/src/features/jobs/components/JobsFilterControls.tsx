"use client";

import * as React from "react";
import { ArrowDownUpIcon, CheckIcon, ChevronDownIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { JOBS_SORTS, type JobsSort } from "../url";

/** «Brand purple» rule 6: every catalog control focuses with the purple outline. */
/** design/system.md «Brand purple» rule 6: the shared 2 px outline (`--ring` is the brand ring since audit #6). It used to
 * spell out `outline-2 … outline-brand-ring`, which a control with `outline-none` (Button) turned back into no outline. */
export const BRAND_FOCUS = "focus-visible:pf-focus-outline";

type Option = { value: string; label: string };

/**
 * Radio semantics with a roving tab stop: the checked item (or the first)
 * takes Tab; arrow keys move and select, Home and End jump.
 */
function rovingKeyDown(event: React.KeyboardEvent<HTMLElement>, options: readonly Option[], value: string, onChange: (value: string) => void) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  const index = Math.max(0, options.findIndex(option => option.value === value));
  const next = step !== undefined ? (index + step + options.length) % options.length : event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : undefined;
  if (next === undefined) return;
  event.preventDefault();
  const radios = event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]");
  radios[next]?.focus();
  onChange(options[next].value);
}

/**
 * Modality: one single-choice segmented control (S2). The checked item is the
 * solid brand fill with a check, so it never reads as hover (`bg-muted`).
 */
export function ModalityControl({ options, value, onChange, className }: { options: readonly Option[]; value: string; onChange: (value: string) => void; className?: string }) {
  const checked = options.some(option => option.value === value) ? value : options[0].value;
  return <div role="radiogroup" aria-label="Modalidad" onKeyDown={event => rovingKeyDown(event, options, checked, onChange)}
    className={cn("inline-flex min-h-11 max-w-full gap-0.5 rounded-xl bg-card p-1 ring-1 ring-inset ring-border", className)}>
    {options.map(option => {
      const on = option.value === checked;
      return <button key={option.value || "all"} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => { if (!on) onChange(option.value); }}
        className={cn("group/seg inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-3.5 text-sm font-medium text-foreground/80 transition-colors hover:bg-muted hover:text-foreground max-lg:min-h-10 max-lg:flex-1 max-lg:px-2",
          "aria-checked:bg-brand-solid aria-checked:font-semibold aria-checked:text-brand-solid-foreground aria-checked:shadow-sm aria-checked:hover:bg-brand-solid aria-checked:hover:text-brand-solid-foreground dark:aria-checked:ring-1 dark:aria-checked:ring-brand-selected-edge", BRAND_FOCUS)}>
        <CheckIcon aria-hidden="true" className="hidden size-3.5 stroke-3 group-aria-checked/seg:block" />{option.label}
      </button>;
    })}
  </div>;
}

const chipClass = cn("group/chip inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-card px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted max-lg:min-h-11",
  "aria-checked:border-brand-selected-edge aria-checked:bg-brand-selected aria-checked:font-semibold aria-checked:text-brand-selected-foreground aria-pressed:border-brand-selected-edge aria-pressed:bg-brand-selected aria-pressed:font-semibold aria-pressed:text-brand-selected-foreground", BRAND_FOCUS);
const chipCheck = <CheckIcon aria-hidden="true" className="hidden size-3.5 stroke-3 group-aria-checked/chip:block group-aria-pressed/chip:block" />;

function FieldCaption({ id, children }: { id: string; children: React.ReactNode }) {
  return <span id={id} className="text-sm font-medium text-foreground">{children}</span>;
}

/** Single choice as radio chips (Jornada, Tipo de contrato). `""` is the «Todas/Todos» option. */
export function ChoiceChips({ id, label, options, value, onChange }: { id: string; label: string; options: readonly Option[]; value: string; onChange: (value: string) => void }) {
  const checked = options.some(option => option.value === value) ? value : options[0].value;
  return <div className="flex flex-col gap-2">
    <FieldCaption id={`${id}-label`}>{label}</FieldCaption>
    <div role="radiogroup" aria-labelledby={`${id}-label`} className="flex flex-wrap gap-2" onKeyDown={event => rovingKeyDown(event, options, checked, onChange)}>
      {options.map(option => {
        const on = option.value === checked;
        return <button key={option.value || "all"} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} className={chipClass} onClick={() => { if (!on) onChange(option.value); }}>{chipCheck}{option.label}</button>;
      })}
    </div>
  </div>;
}

/** Multiple choice as pressed chips (Seniority): Tab and Space, like checkboxes. */
export function ToggleChips({ id, label, options, value, onChange, helper }: { id: string; label: string; options: readonly Option[]; value: readonly string[]; onChange: (value: string[]) => void; helper?: string }) {
  return <div className="flex flex-col gap-2">
    <FieldCaption id={`${id}-label`}>{label}</FieldCaption>
    <div role="group" aria-labelledby={`${id}-label`} aria-describedby={helper ? `${id}-help` : undefined} className="flex flex-wrap gap-2">
      {options.map(option => {
        const on = value.includes(option.value);
        return <button key={option.value} type="button" aria-pressed={on} className={chipClass} onClick={() => onChange(on ? value.filter(item => item !== option.value) : [...value, option.value])}>{chipCheck}{option.label}</button>;
      })}
    </div>
    {helper && <p id={`${id}-help`} className="text-xs text-muted-foreground">{helper}</p>}
  </div>;
}

/** Single choice as radio rows (Área profesional): the first `limit` and «Ver N áreas más». */
export function ChoiceRadioList({ id, label, options, value, onChange, limit = 5, moreLabel }: { id: string; label: string; options: readonly Option[]; value: string; onChange: (value: string) => void; limit?: number; moreLabel: (count: number) => string }) {
  const checked = options.some(option => option.value === value) ? value : options[0].value;
  const [expanded, setExpanded] = React.useState(() => options.findIndex(option => option.value === checked) >= limit);
  const shown = expanded ? options : options.slice(0, limit);
  return <div className="flex flex-col gap-2">
    <FieldCaption id={`${id}-label`}>{label}</FieldCaption>
    <div role="radiogroup" aria-labelledby={`${id}-label`} id={`${id}-list`} className="flex flex-col gap-0.5" onKeyDown={event => rovingKeyDown(event, shown, checked, onChange)}>
      {shown.map(option => {
        const on = option.value === checked;
        return <button key={option.value || "all"} type="button" role="radio" aria-checked={on} tabIndex={on || (!shown.some(item => item.value === checked) && option === shown[0]) ? 0 : -1} onClick={() => { if (!on) onChange(option.value); }}
          className={cn("group/row flex min-h-10 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-sm text-foreground transition-colors hover:bg-muted max-lg:min-h-11 aria-checked:bg-brand-selected aria-checked:font-semibold aria-checked:text-brand-selected-foreground", BRAND_FOCUS)}>
          <span aria-hidden="true" className="grid size-[18px] shrink-0 place-items-center rounded-full ring-[1.5px] ring-control-edge ring-inset group-aria-checked/row:bg-brand-solid group-aria-checked/row:ring-0 dark:group-aria-checked/row:bg-brand-selected-foreground">
            <span className="size-1.5 rounded-full group-aria-checked/row:bg-brand-solid-foreground dark:group-aria-checked/row:bg-card" />
          </span>
          {option.label}
        </button>;
      })}
    </div>
    {options.length > limit && <button type="button" aria-expanded={expanded} aria-controls={`${id}-list`} onClick={() => setExpanded(open => !open)}
      className={cn("inline-flex min-h-10 items-center gap-1.5 self-start rounded-xl px-2.5 text-sm font-semibold text-brand-accent hover:underline hover:underline-offset-4", BRAND_FOCUS)}>
      {expanded ? "Ver menos" : moreLabel(options.length - limit)}<ChevronDownIcon aria-hidden="true" className={cn("size-4 transition-transform", expanded && "rotate-180")} />
    </button>}
  </div>;
}

const SORT_LABELS: Record<JobsSort, string> = { recent: "Recientes", salary_desc: "Mayor salario", salary_asc: "Menor salario" };
const SORT_ITEMS = JOBS_SORTS.map(sort => ({ value: sort, label: SORT_LABELS[sort] }));

/** «Ordenar: Recientes ▾» (Catalog filters rule 9): a compact select that changes live. */
export function JobsSortSelect({ value, onChange }: { value: JobsSort; onChange: (sort: JobsSort) => void }) {
  return <div className="flex items-center">
    <Label htmlFor="jobs-sort" className="sr-only">Ordenar vacantes</Label>
    <Select value={value} items={SORT_ITEMS} onValueChange={(next: string | null) => { if (next && next !== value) onChange(next as JobsSort); }}>
      {/* S11 phones: the quiet «Orden: Recientes ▾» at the end of the one count line. */}
      <SelectTrigger id="jobs-sort" className={cn("min-h-11 gap-2 bg-card ring-1 ring-border max-md:gap-1.5 max-md:bg-transparent max-md:px-2 max-md:ring-0 lg:min-h-10", BRAND_FOCUS)}>
        <ArrowDownUpIcon aria-hidden="true" className="size-4 text-brand-accent" />
        <span aria-hidden="true" className="text-muted-foreground"><span className="md:hidden">Orden:</span><span className="max-md:hidden">Ordenar:</span></span>
        <SelectValue className="font-semibold" />
      </SelectTrigger>
      <SelectContent className="min-w-max"><SelectGroup>
        {SORT_ITEMS.map(item => <SelectItem key={item.value} value={item.value} className="min-h-10">{item.label}</SelectItem>)}
      </SelectGroup></SelectContent>
    </Select>
  </div>;
}
