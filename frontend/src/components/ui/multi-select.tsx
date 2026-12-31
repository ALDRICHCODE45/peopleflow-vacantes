"use client";

import * as React from "react";
import { CheckIcon, ChevronDownIcon, SearchIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, ComboboxTrigger } from "@/components/ui/combobox";
import { InputGroupAddon } from "@/components/ui/input-group";
import { ignoreEscapeClear } from "@/features/geo/escape-clear";
import { cn } from "@/lib/utils";

export type MultiSelectOption = { value: string; label: string };

export type MultiSelectProps = {
  id?: string;
  /** Accessible name of the field and, in lowercase, of its search box. */
  label: string;
  options: readonly MultiSelectOption[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  searchLabel?: string;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  /** Ids of the help or error text that belongs to the field. */
  describedBy?: string;
  /** Once reached, only selected options stay available. */
  max?: number;
  /** Shows every selected option below the field, each with its own remove button. */
  chips?: boolean;
  icon?: React.ReactNode;
  /** `bare` drops the box, for a field that already sits inside one. */
  variant?: "field" | "bare";
  className?: string;
  contentClassName?: string;
};

const UNKNOWN = "Opción no disponible";
/** True while the catalog loads, after it fails and when it is empty: no search ran. */
const NO_OPTIONS = "Las opciones aún no están disponibles.";
const plural = (count: number) => count === 1 ? "1 seleccionado" : `${count} seleccionados`;

/**
 * The one multi-select: a field with a fixed height, so choosing never moves the
 * form, and a popup with search, checkbox rows and a footer that counts and clears.
 */
export function MultiSelect({ id, label, options, value, onChange, placeholder = "Todas las opciones", searchLabel = `Buscar ${label.toLowerCase()}`, disabled, invalid, required, describedBy, max, chips = false, icon, variant = "field", className, contentClassName }: MultiSelectProps) {
  const summaryId = React.useId();
  const trigger = React.useRef<HTMLButtonElement>(null);
  const search = React.useRef<HTMLInputElement>(null);
  const labels = new Map(options.map(option => [option.value, option.label]));
  // A saved value can be missing from its catalog: it stays selected and can still be removed.
  const unknown = options.length ? value.filter(item => !labels.has(item)) : [];
  const items = [...options.map(option => option.value), ...unknown];
  const name = (item: string) => labels.get(item) ?? UNKNOWN;
  const first = value.length ? labels.get(value[0]) : undefined;
  const summary = !value.length ? placeholder : first ?? (value.length === 1 ? "1 opción" : `${value.length} opciones`);
  const rest = first ? value.length - 1 : 0;
  const full = max !== undefined && value.length >= max;

  return <>
    <Combobox multiple items={items} value={[...value]} onValueChange={ignoreEscapeClear((next: string[]) => onChange(next))} itemToStringLabel={name} disabled={disabled}>
      <ComboboxTrigger ref={trigger} id={id} aria-label={label} aria-invalid={invalid || undefined} aria-required={required || undefined}
        aria-describedby={[value.length ? summaryId : undefined, describedBy].filter(Boolean).join(" ") || undefined}
        render={<button type="button" />}
        className={cn(
          // The wrapper appends its own chevron as the last svg; this field draws one that turns when open.
          "group/multi flex w-full min-w-0 items-center gap-2 text-left text-sm outline-none transition-colors focus-visible:pf-focus-outline disabled:cursor-not-allowed disabled:opacity-50 [&>svg:last-child]:hidden",
          variant === "field" && "h-10 rounded-lg border border-transparent bg-input/50 px-3 hover:bg-input/70 max-lg:h-11 data-popup-open:border-primary aria-invalid:border-destructive",
          className,
        )}>
        {icon}
        <span className={cn("min-w-0 flex-1 truncate", value.length ? "text-foreground" : "text-muted-foreground")}>{summary}</span>
        {rest > 0 && <span className="shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-foreground tabular-nums">+{rest}</span>}
        {variant === "field" && <span className="grid shrink-0 place-items-center text-muted-foreground transition-transform duration-150 group-data-popup-open/multi:rotate-180"><ChevronDownIcon aria-hidden="true" className="size-4" /></span>}
      </ComboboxTrigger>
      <ComboboxContent className={cn("flex min-w-(--anchor-width) flex-col", contentClassName)}>
        <ComboboxInput ref={search} aria-label={searchLabel} placeholder="Buscar…" showTrigger={false} className="h-10! shrink-0"><InputGroupAddon><SearchIcon aria-hidden="true" /></InputGroupAddon></ComboboxInput>
        <ComboboxEmpty className="px-3 py-6">{items.length ? "Sin coincidencias." : NO_OPTIONS}</ComboboxEmpty>
        <ComboboxList className="min-h-0">{(item: string) => {
          const checked = value.includes(item);
          // `stroke-*` on the check, not `text-*`: a highlighted row recolors every descendant.
          // The checkbox replaces the wrapper's trailing check, which is always the last child.
          return <ComboboxItem key={item} value={item} disabled={full && !checked} className="pr-2.5 data-selected:bg-transparent data-highlighted:bg-accent [&>span:nth-child(3)]:hidden">
            <span aria-hidden="true" className={cn("grid size-4 shrink-0 place-items-center rounded-[5px] border transition-colors", checked ? "border-primary bg-primary" : "border-control-edge bg-background")}>
              <CheckIcon className={cn("size-3 stroke-primary-foreground stroke-3 transition-[opacity,scale] duration-100", checked ? "scale-100 opacity-100" : "scale-50 opacity-0")} />
            </span>
            <span className="min-w-0 flex-1 break-words">{name(item)}</span>
          </ComboboxItem>;
        }}</ComboboxList>
        {value.length > 0 && <div className="flex shrink-0 items-center justify-between gap-1 border-t border-border py-1 pr-1 pl-3 text-xs text-muted-foreground">
          <span role="status" className="whitespace-nowrap tabular-nums">{max === undefined ? plural(value.length) : `${value.length} de ${max}`}</span>
          <Button type="button" variant="ghost" size="sm" className="min-h-9 px-2 max-lg:min-h-11" onClick={() => { onChange([]); search.current?.focus(); }}>Limpiar</Button>
        </div>}
      </ComboboxContent>
    </Combobox>
    {value.length > 0 && <span id={summaryId} hidden>{`${plural(value.length)}: ${value.map(name).join(", ")}`}</span>}
    {chips && value.length > 0 && <ul aria-label={`${label}: ${plural(value.length)}`} className="flex min-w-0 flex-wrap gap-1.5">
      {value.map(item => <li key={item} className="flex max-w-full min-w-0 items-center rounded-lg bg-muted pl-2.5 text-xs font-medium text-foreground">
        <span className="min-w-0 truncate" title={name(item)}>{name(item)}</span>
        <button type="button" disabled={disabled} aria-label={`Quitar ${name(item)}`} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:pf-focus-outline disabled:opacity-50 max-lg:size-11"
          onClick={() => { onChange(value.filter(other => other !== item)); trigger.current?.focus(); }}><XIcon aria-hidden="true" className="size-3.5" /></button>
      </li>)}
    </ul>}
  </>;
}
