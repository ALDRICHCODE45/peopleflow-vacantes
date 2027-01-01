"use client";
import { Fragment, useRef, useState } from "react";
import { ArrowRight, Briefcase, ChevronDown, ChevronRight, Columns3, GraduationCap, Info, MapPin, MessageSquareText, RotateCcw, Search, SlidersHorizontal, Sparkles, Tags, UserX, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { plural } from "@/features/employer-vacancies/plural";
import { cn } from "@/lib/utils";
import type { BoardFilterDimension } from "./board-filter-dimensions";
import { activeFilterCount, clearFilters, filterChips, dimensionOptions, optionCount, toggleFilter, type FilterSelection } from "./filters";

type Props<Item> = { toolbar?: React.ReactNode; actions?: React.ReactNode; items: readonly Item[]; dimensions: BoardFilterDimension<Item>[]; selection: FilterSelection; onChange: (selection: FilterSelection) => void; resultCount: number;
  /** Free-text search over the loaded items (name); the board owns the value and keeps it in the URL. */
  search?: { value: string; onChange: (value: string) => void } };

function FilterControl<Item>({ dimension, items, selection, onChange }: Pick<Props<Item>, "items" | "selection" | "onChange"> & { dimension: BoardFilterDimension<Item> }) {
  const [search, setSearch] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const presentation = dimension.presentation;
  const label = presentation?.label ?? dimension.label;
  const selected = dimensionOptions(dimension).filter(option => selection[dimension.key]?.has(option.value));
  const summary = selected.length > 2
    ? plural(selected.length, presentation?.singular ?? "opción", presentation?.plural ?? "opciones")
    : selected.map(option => option.label).join(", ");
  const options = dimension.options.filter(option => option.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const id = `filter-${dimension.key}`;
  const modifiers = dimension.modifiers;
  const minimum = modifiers?.minimum;
  const toggle = modifiers?.toggle;
  const minimumValue = minimum?.options.find(option => selection[dimension.key]?.has(option.value))?.value ?? "any";
  return <Field>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Popover onOpenChange={() => setSearch("")}>
      <PopoverTrigger render={<Button id={id} type="button" variant="outline" aria-label={label} aria-describedby={`${id}-help`} className="h-12 w-full justify-between" />}>
        <span className={cn("truncate", !selected.length && "text-muted-foreground")}>{summary || presentation?.placeholder || "Todas las opciones"}</span>
        <ChevronDown aria-hidden="true" data-icon="inline-end" />
      </PopoverTrigger>
      <PopoverContent initialFocus={searchInput} align="start" aria-label={label} className="max-h-(--available-height) w-(--anchor-width) max-w-[calc(100vw-2rem)] gap-3 overflow-hidden p-2">
        <InputGroup className="h-10 shrink-0">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput ref={searchInput} aria-label="Buscar opciones…" placeholder="Buscar opciones…" value={search} onChange={event => setSearch(event.target.value)} />
        </InputGroup>
        <div className="min-h-0 max-h-64 flex-1 overflow-y-auto px-1">
          <FieldGroup className="gap-3">
            {[...new Set(options.map(option => option.group))].map(group => <FieldSet key={group ?? "options"} className="gap-2">
              <FieldLegend variant="label" className="px-2 text-muted-foreground">{group ?? "Opciones"}</FieldLegend>
              <FieldGroup className="gap-0">
                {options.filter(option => option.group === group).map(option => {
                  const count = optionCount(items, dimension, option.value, selection[dimension.key]);
                  return <Field key={option.value} orientation="horizontal">
                    {/* Menu-like row: rounded highlight with inner padding on hover and when checked.
                        Overrides FieldLabel's default square checked tint, meant for choice cards. */}
                    <FieldLabel className="min-h-11 w-full items-center rounded-lg px-2 transition-colors hover:bg-muted has-data-checked:bg-primary/5" htmlFor={`${id}-${option.value}`}>
                      <Checkbox id={`${id}-${option.value}`} checked={selection[dimension.key]?.has(option.value) ?? false} onCheckedChange={() => onChange(toggleFilter(selection, dimension.key, option.value))} />
                      <span className="min-w-0 flex-1 break-words">{option.label}</span>
                      <span data-slot="option-count" className={cn("tabular-nums", count === 0 ? "text-muted-foreground" : "text-foreground")}>{count}</span>
                    </FieldLabel>
                  </Field>;
                })}
              </FieldGroup>
            </FieldSet>)}
            {!options.length && <p className="py-3 text-sm text-muted-foreground">No se encontraron opciones.</p>}
          </FieldGroup>
        </div>
        {(minimum || toggle) && <>
          <Separator />
          {toggle && <Field orientation="horizontal" className="px-2">
            <Checkbox id={`${id}-ongoing`} checked={selection[dimension.key]?.has(toggle.value) ?? false} onCheckedChange={() => onChange(toggleFilter(selection, dimension.key, toggle.value))} />
            <FieldLabel htmlFor={`${id}-ongoing`}>{toggle.label}</FieldLabel>
          </Field>}
          {minimum && <Field className="px-2">
            <FieldLabel htmlFor={`${id}-minimum`}>{minimum.label}</FieldLabel>
            <Select items={[{ value: "any", label: "Cualquier nivel" }, ...minimum.options]} value={minimumValue} onValueChange={value => {
              const values = new Set(selection[dimension.key]);
              minimum.options.forEach(option => values.delete(option.value));
              if (value && value !== "any") values.add(value);
              onChange({ ...selection, [dimension.key]: values });
            }}>
              <SelectTrigger id={`${id}-minimum`} aria-label={minimum.label} className="min-h-10 w-full"><SelectValue>{minimum.options.find(option => option.value === minimumValue)?.label ?? "Cualquier nivel"}</SelectValue></SelectTrigger>
              <SelectContent><SelectGroup><SelectItem value="any">Cualquier nivel</SelectItem>{minimum.options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectGroup></SelectContent>
            </Select>
          </Field>}
        </>}
        <Separator />
        <p className="shrink-0 px-2 pb-1 text-xs text-muted-foreground">Puedes seleccionar más de una opción.</p>
      </PopoverContent>
    </Popover>
    <FieldDescription id={`${id}-help`}>{presentation?.helper}</FieldDescription>
  </Field>;
}

export function BoardFilters<Item>({ items, dimensions, selection, onChange, resultCount, toolbar, actions, search }: Props<Item>) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const count = activeFilterCount(selection);
  const searching = !!search?.value.trim();
  const sections = [...new Set(dimensions.map(dimension => dimension.presentation?.section.key))];
  return <Sheet open={open} onOpenChange={setOpen}>
    {/* S9: the board's one flat toolbar. Filters (and the order/compare controls) lead; the board actions end the same row, outside the filters group. */}
    {/* Where it does not fit in one row, everything flows in the same rows instead of each group in its own. */}
    <div className="group/bar flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 @max-[67rem]:gap-x-2">
      <div role="group" aria-label="Filtros del pipeline" className="flex min-w-0 flex-1 flex-wrap items-center gap-2 @max-[67rem]:contents">
        {search && <InputGroup className="h-10 w-full sm:w-48 2xl:w-64 sm:@max-[67rem]:min-w-44 sm:@max-[67rem]:flex-1">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" aria-label="Buscar candidato" placeholder="Buscar por nombre…" autoComplete="off" value={search.value} onChange={event => search.onChange(event.target.value)} />
          {search.value && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-sm" aria-label="Borrar búsqueda" onClick={() => search.onChange("")}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
        </InputGroup>}
        <SheetTrigger render={<Button ref={trigger} id="board-filters" type="button" variant="outline" className="min-h-10" />}>
          <SlidersHorizontal aria-hidden="true" data-icon="inline-start" />Filtros{count > 0 && <Badge variant="secondary">{count}</Badge>}
        </SheetTrigger>
        {count > 0 && <>
          <Separator orientation="vertical" />
          <BoardFilterChips dimensions={dimensions} selection={selection} onChange={onChange} onEdit={() => setOpen(true)} />
          <Button type="button" variant="ghost" className="min-h-10 shrink-0" onClick={() => onChange(clearFilters(selection))}><RotateCcw aria-hidden="true" data-icon="inline-start" />Limpiar</Button>
        </>}
        {/* On a phone its pieces go in the same rows as the filters, and share the width. */}
        {toolbar && <div data-pf-board-toolbar="" className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 empty:hidden @max-[67rem]:contents max-sm:[&>*]:flex-1">{toolbar}</div>}
      </div>
      {actions && <>
        {/* The divider sits between two non-empty groups: it shows only while the toolbar (Orden/Comparar/Reintentar) has content. */}
        <Separator orientation="vertical" data-pf-board-divider="" className="hidden h-6 self-center sm:group-has-[[data-pf-board-toolbar]:not(:empty)]/bar:block @max-[67rem]:hidden!" />
        <div data-pf-board-actions="" className="ml-auto flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>*]:flex-1">{actions}</div>
      </>}
    </div>
    {(count > 0 || searching) && <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <p role="status" aria-live="polite" className="text-xs text-muted-foreground"><span aria-hidden="true" className="text-primary">● </span>Vista filtrada · Mostrando {resultCount} de {plural(items.length, "candidato", "candidatos")}</p>
      {count > 0 && <Button type="button" variant="link" className="ml-auto min-h-10" onClick={() => setOpen(true)}>Editar filtros<ChevronRight aria-hidden="true" data-icon="inline-end" /></Button>}
    </div>}
    <SheetContent side="right" showCloseButton={false} finalFocus={trigger} className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
      <SheetHeader className="shrink-0 border-b p-6">
        <div data-slot="filter-icon" className="mb-2 flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><SlidersHorizontal aria-hidden="true" className="size-5" /></div>
        <SheetTitle>Filtrar candidatos</SheetTitle>
        <SheetDescription>Encuentra los perfiles que necesitas dentro de tu pipeline.</SheetDescription>
        <SheetClose render={<Button type="button" variant="ghost" size="icon" className="absolute top-5 right-5 size-10" aria-label="Cerrar filtros" />}><X aria-hidden="true" /></SheetClose>
      </SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <FieldGroup className="gap-7">
          {sections.map((key, index) => {
            const fields = dimensions.filter(dimension => dimension.presentation?.section.key === key);
            const section = fields[0].presentation?.section;
            const Icon = section?.icon ?? SlidersHorizontal;
            return <Fragment key={key ?? "filters"}>
              {index > 0 && <Separator />}
              <section className="flex flex-col gap-5" aria-label={section?.label ?? "Filtros"}>
                <h3 className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Icon aria-hidden="true" className="size-4" />{section?.label ?? "FILTROS"}</h3>
                <FieldGroup className="gap-6">{fields.map(dimension => <FilterControl key={dimension.key} dimension={dimension} items={items} selection={selection} onChange={onChange} />)}</FieldGroup>
              </section>
            </Fragment>;
          })}
          <div className="flex items-start gap-3 rounded-xl bg-muted p-4 text-sm text-muted-foreground">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <p>Las opciones de un mismo filtro se suman. Entre filtros, los candidatos deben cumplir <strong className="font-medium text-foreground">todas las condiciones</strong>.</p>
          </div>
        </FieldGroup>
      </div>
      <p role="status" aria-live="polite" className="sr-only">Mostrando {resultCount} de {plural(items.length, "candidato", "candidatos")}</p>
      <SheetFooter className="shrink-0 gap-4 border-t p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="font-semibold">{plural(resultCount, "candidato coincide", "candidatos coinciden")}</p>
          <p className="text-muted-foreground">{count ? plural(count, "filtro activo", "filtros activos") : "Sin filtros activos"}</p>
        </div>
        <div className="flex items-center justify-between gap-3">
          <Button type="button" variant="ghost" className="min-h-10" disabled={!count} onClick={() => onChange(clearFilters(selection))}><RotateCcw aria-hidden="true" data-icon="inline-start" />Limpiar</Button>
          <Button type="button" className="min-h-10" onClick={() => setOpen(false)}>Ver {plural(resultCount, "candidato", "candidatos")}<ArrowRight aria-hidden="true" data-icon="inline-end" /></Button>
        </div>
      </SheetFooter>
    </SheetContent>
  </Sheet>;
}
const chipIcons = { column: Columns3, substate: Tags, discard: UserX, state: MapPin, municipality: MapPin, skills: Sparkles, experience: Briefcase, education: GraduationCap };

function BoardFilterChips<Item>({ dimensions, selection, onChange, onEdit }: Pick<Props<Item>, "dimensions" | "selection" | "onChange"> & { onEdit: () => void }) {
  return <TooltipProvider><div className="flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-x-auto p-1 [scrollbar-width:thin]" aria-label="Filtros activos">
    {filterChips(dimensions, selection).map(chip => {
      const dimension = dimensions.find(dimension => dimension.key === chip.key)!;
      const value = dimensionOptions(dimension).find(option => option.value === chip.value)!.label;
      const Icon = chip.key.startsWith("screening:") ? MessageSquareText : chipIcons[chip.key as keyof typeof chipIcons] ?? SlidersHorizontal;
      return <div key={`${chip.key}-${chip.value}`} className="flex max-w-[300px] shrink-0 items-center rounded-lg border">
        <Tooltip>
          <TooltipTrigger render={<Button type="button" variant="ghost" className="min-w-0 shrink h-8 gap-1 px-2" aria-label={chip.label} onClick={onEdit} />}>
            <Icon aria-hidden="true" data-icon="inline-start" />
            <span className="min-w-0 truncate text-muted-foreground">{dimension.label}</span><span aria-hidden="true">: </span><span className="min-w-0 truncate">{value}</span>
          </TooltipTrigger>
          <TooltipContent className="break-words">{chip.label}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger render={<Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Quitar filtro ${chip.label}`} onClick={() => onChange(toggleFilter(selection, chip.key, chip.value))} />}><X aria-hidden="true" /></TooltipTrigger>
          <TooltipContent className="break-words">{chip.label}</TooltipContent>
        </Tooltip>
      </div>;
    })}
  </div></TooltipProvider>;
}
