"use client";
import { ChevronDown, SearchIcon } from "lucide-react";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, ComboboxTrigger } from "@/components/ui/combobox";
import { InputGroupAddon } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import { FacetSwitch } from "./detail/detail-parts";
import { number } from "./model";

export type Option = { value: string; label: string; hint?: string };
/** The option that chooses nothing. */
export const ANY = "any";
/** With fewer there is nothing to look for. */
const ENOUGH_TO_SEARCH = 8;

/** One choice that says what is chosen, with a search when the list is long. `strong`: it always stands out, chosen or not. */
export function Choice({ label, search, options, value, strong = false, onChange }: { label: string; search: string; options: Option[]; value: string; strong?: boolean; onChange: (value: string) => void }) {
  const current = options.find(option => option.value === value) ?? options[0];
  return <Combobox items={options} value={current} onValueChange={next => { if (next && next.value !== value) onChange(next.value); }} itemToStringLabel={option => option.label} isItemEqualToValue={(one, other) => one.value === other.value}>
    <ComboboxTrigger render={<button type="button" />} aria-label={`${label}: ${current.label}`}
      className={cn("group/choice inline-flex h-11 max-w-72 min-w-0 shrink-0 items-center gap-2 rounded-xl border bg-card px-3.5 text-sm font-medium outline-none hover:bg-muted focus-visible:pf-focus-outline data-popup-open:border-primary [&>svg:last-child]:hidden",
        (strong || value !== ANY) && "border-brand-selected-edge bg-brand-selected font-semibold text-brand-selected-foreground hover:bg-brand-selected")}>
      <span className="truncate">{current.label}</span>
      <span className="grid shrink-0 place-items-center text-muted-foreground transition-transform group-data-popup-open/choice:rotate-180 motion-reduce:transition-none"><ChevronDown aria-hidden="true" className="size-4" /></span>
    </ComboboxTrigger>
    <ComboboxContent className="flex w-max max-w-[min(var(--available-width),24rem)] min-w-[max(var(--anchor-width),14rem)] flex-col">
      {options.length > ENOUGH_TO_SEARCH && <ComboboxInput aria-label={search} placeholder="Buscar…" showTrigger={false} className="h-10! shrink-0"><InputGroupAddon><SearchIcon aria-hidden="true" /></InputGroupAddon></ComboboxInput>}
      <ComboboxEmpty className="px-3 py-6">Sin coincidencias.</ComboboxEmpty>
      <ComboboxList className="min-h-0">{(option: Option) => <ComboboxItem key={option.value} value={option}><span className="flex min-w-0 flex-1 flex-col"><span className="wrap-anywhere">{option.label}</span>{option.hint && <span className="text-[13px] font-normal text-muted-foreground">{option.hint}</span>}</span></ComboboxItem>}</ComboboxList>
    </ComboboxContent>
  </Combobox>;
}

/** What is chosen although the list no longer brings it: it is never shown as if nothing were chosen. */
export const withChosen = (options: Option[], value: string, label: string) => options.some(option => option.value === value) ? options : [...options, { value, label }];

/** More columns than this do not fit in one line. */
const MOST_IN_LINE = 6;
/** The candidates of one column or of all of them, with the names of the company: in a line when they are few, in a list when they are many. */
export function ColumnSwitch({ columns, selected, onChange }: { columns: { name: string; candidates: number }[]; selected?: string; onChange: (name: string | undefined) => void }) {
  const total = columns.reduce((sum, { candidates }) => sum + candidates, 0);
  if (columns.length <= MOST_IN_LINE) return <FacetSwitch label="Columna" selected={selected} onChange={onChange} options={[{ value: undefined, label: "Todas", count: total }, ...columns.map(({ name, candidates }) => ({ value: name, label: name, count: candidates }))]} />;
  const people = (count: number) => `${number.format(count)} ${count === 1 ? "candidato" : "candidatos"}`;
  const options = [{ value: ANY, label: "Todas las columnas", hint: people(total) }, ...columns.map(({ name, candidates }) => ({ value: name, label: name, hint: people(candidates) }))];
  return <Choice label="Columna" search="Buscar una columna" value={selected ?? ANY} options={selected ? withChosen(options, selected, selected) : options} onChange={value => onChange(value === ANY ? undefined : value)} />;
}

/** The fullest columns, in the order of the process, and how many people are in the ones left out. */
export function fullest<C extends { candidates: number }>(columns: readonly C[], most: number): { shown: C[]; hidden: C[] } {
  if (columns.length <= most + 1) return { shown: [...columns], hidden: [] };
  const kept = new Set([...columns].sort((one, other) => other.candidates - one.candidates).slice(0, most));
  return { shown: columns.filter(column => kept.has(column)), hidden: columns.filter(column => !kept.has(column)) };
}
