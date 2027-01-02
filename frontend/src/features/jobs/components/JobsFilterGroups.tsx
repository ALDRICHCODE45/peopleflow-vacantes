"use client";

import * as React from "react";
import { BanknoteIcon, BriefcaseBusinessIcon, ChevronDownIcon, MapPinIcon, UserRoundIcon, XIcon, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { useLanguageCatalog } from "@/features/languages/use-language-catalog";
import { cn } from "@/lib/utils";
import type { PublicJobsTotal } from "../types";
import type { JobsFilterPatch, JobsQuery } from "../url";
import { CONDITION_FIELDS } from "./JobsAppliedChips";
import { BRAND_FOCUS, ChoiceChips, ChoiceRadioList } from "./JobsFilterControls";
import { JobsGeoFields, type JobsGeo } from "./JobsGeoFilters";
import { JobsProfileFields, type ProfileErrors } from "./JobsProfileFilters";
import { JobsSalaryFields, type SalaryErrors } from "./JobsSalaryFilter";
import { FILTER_GROUPS, groupButtonLabel, groupCount, groupsCount, type FilterGroup, type FilterGroupId } from "./jobs-filter-groups";

type Languages = ReturnType<typeof useLanguageCatalog>;
const ICONS: Record<FilterGroupId, LucideIcon> = { location: MapPinIcon, conditions: BriefcaseBusinessIcon, salary: BanknoteIcon, profile: UserRoundIcon };

/** «137 vacantes», «1 vacante»; a capped count reads «1000+ vacantes». */
export function jobsTotalLabel(total: PublicJobsTotal): string {
  if (total.capped) return `${total.count}+ vacantes`;
  return total.count === 1 ? "1 vacante" : `${total.count} vacantes`;
}

type FieldsProps = {
  idPrefix: string;
  query: JobsQuery;
  onChange: (patch: JobsFilterPatch) => void;
  geo: JobsGeo;
  languages: Languages;
  live: boolean;
  salaryErrors?: SalaryErrors;
  profileErrors?: ProfileErrors;
};

/** One group's real fields, shared by the desktop panel (live) and the phone sheet tab (draft). */
export function JobsGroupFields({ group, idPrefix, query, onChange, geo, languages, live, salaryErrors, profileErrors }: FieldsProps & { group: FilterGroupId }) {
  if (group === "location") return <JobsGeoFields idPrefix={idPrefix} query={query} onChange={onChange} geo={geo} />;
  if (group === "salary") return <JobsSalaryFields idPrefix={idPrefix} query={query} onChange={onChange} errors={salaryErrors} live={live} />;
  if (group === "profile") return <JobsProfileFields idPrefix={idPrefix} query={query} onChange={onChange} languages={languages} errors={profileErrors} live={live} />;
  const [schedule, contract, area] = CONDITION_FIELDS;
  const options = (field: (typeof CONDITION_FIELDS)[number]) => [{ value: "", label: field.all }, ...field.options];
  return <div className="grid gap-6 sm:grid-cols-2">
    <div className="flex min-w-0 flex-col gap-4">
      {[schedule, contract].map(field => <ChoiceChips key={field.key} id={`${idPrefix}${field.key}`} label={field.label} options={options(field)} value={(query[field.key] as string | undefined) ?? ""} onChange={value => onChange({ [field.key]: value })} />)}
    </div>
    <div className="flex min-w-0 flex-col gap-4">
      <ChoiceRadioList id={`${idPrefix}${area.key}`} label={area.label} options={options(area)} value={query.professional_area ?? ""} onChange={value => onChange({ professional_area: value })} moreLabel={count => `Ver ${count} áreas más`} />
    </div>
  </div>;
}

/**
 * The four group buttons of the desktop bar. Each shows its name and a solid
 * count (never its values, which live in the applied chips) and opens a panel
 * of up to 600 px that applies every change live through the island.
 */
export function JobsGroupPanels({ query, total, pending, open, onOpenChange, onCommit, onClear, geo, languages }: {
  query: JobsQuery;
  total?: PublicJobsTotal;
  pending: boolean;
  open: FilterGroupId | null;
  onOpenChange: (group: FilterGroupId | null) => void;
  onCommit: (patch: JobsFilterPatch) => void;
  onClear: (group: FilterGroup) => void;
  geo: JobsGeo;
  languages: Languages;
}) {
  return <>
    {FILTER_GROUPS.map(group => {
      const count = groupCount(group, query);
      const Icon = ICONS[group.id];
      return <Popover key={group.id} open={open === group.id} onOpenChange={next => onOpenChange(next ? group.id : null)}>
        <PopoverTrigger aria-label={groupButtonLabel(group, count)} render={<button type="button" className={cn(
          "group/trigger inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-card px-2.5 text-sm font-medium text-foreground transition-[color,background-color,box-shadow] hover:bg-muted data-popup-open:ring-4 data-popup-open:ring-brand-ring-halo",
          count > 0 && "border-brand-selected-edge bg-brand-selected font-semibold text-brand-selected-foreground hover:bg-brand-selected", BRAND_FOCUS)} />}>
          <Icon aria-hidden="true" className="size-4 text-brand-accent" />
          {group.label}
          {count > 0 && <span aria-hidden="true" className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-brand-solid px-1.5 text-xs font-semibold tabular-nums text-brand-solid-foreground">{count}</span>}
          <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground transition-transform group-data-popup-open/trigger:rotate-180" />
        </PopoverTrigger>
        <PopoverContent align="start" sideOffset={8} className="max-h-[min(70dvh,640px)] w-[min(600px,calc(100vw-2rem))] gap-4 overflow-y-auto">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-0.5">
              <PopoverTitle>{group.label}</PopoverTitle>
              <PopoverDescription className="text-xs">{group.description}</PopoverDescription>
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label="Cerrar" className={cn("size-10 shrink-0 bg-secondary", BRAND_FOCUS)} onClick={() => onOpenChange(null)}><XIcon aria-hidden="true" /></Button>
          </div>
          <JobsGroupFields group={group.id} idPrefix="panel-" query={query} onChange={onCommit} geo={geo} languages={languages} live />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-brand-accent" />
              <span>{pending ? "Actualizando…" : total ? `Se aplica al momento · ${jobsTotalLabel(total)}` : "Se aplica al momento"}</span>
            </p>
            <Button type="button" variant="ghost" className={cn("min-h-10", BRAND_FOCUS)} disabled={count === 0} onClick={() => onClear(group)}>Limpiar {group.label.toLowerCase()}</Button>
          </div>
        </PopoverContent>
      </Popover>;
    })}
  </>;
}

/**
 * Phone «Filtros» bottom sheet: the same four groups as tabs, one at a time.
 * Batch: choices edit the draft and the pinned «Ver vacantes» applies it. There
 * is no count preview, because the API has no count-only read.
 */
export function JobsFiltersSheetContent({ query, draft, onDraft, tab, onTabChange, onApply, onClear, geo, languages, salaryErrors, profileErrors }: {
  query: JobsQuery;
  draft: JobsQuery;
  onDraft: (patch: JobsFilterPatch) => void;
  tab: FilterGroupId;
  onTabChange: (tab: FilterGroupId) => void;
  onApply: () => void;
  onClear: () => void;
  geo: JobsGeo;
  languages: Languages;
  salaryErrors: SalaryErrors;
  profileErrors: ProfileErrors;
}) {
  const applied = groupsCount(query);
  return <SheetContent side="bottom" showCloseButton={false} className="h-[min(92dvh,760px)] gap-0 sm:mx-auto sm:max-w-xl">
    <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-border" />
    <SheetHeader className="flex-row items-start justify-between gap-3 px-4 pt-3 pb-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        <SheetTitle className="text-lg font-semibold">Filtros</SheetTitle>
        <SheetDescription className="text-xs">{applied === 0 ? "Sin filtros aplicados" : applied === 1 ? "1 aplicado" : `${applied} aplicados`} · La lista cambia al pulsar «Ver vacantes».</SheetDescription>
      </div>
      <SheetClose render={<Button variant="ghost" size="icon" className={cn("size-11 shrink-0 bg-secondary", BRAND_FOCUS)} />} aria-label="Cerrar filtros"><XIcon aria-hidden="true" /></SheetClose>
    </SheetHeader>
    <Tabs value={tab} onValueChange={value => onTabChange(value as FilterGroupId)} className="min-h-0 flex-1 gap-0">
      <TabsList mark={false} aria-label="Grupos de filtros" className="grid h-auto! w-full shrink-0 grid-cols-2 gap-2 bg-transparent px-4 pt-1 pb-3">
        {FILTER_GROUPS.map(group => {
          const count = groupCount(group, draft);
          return <TabsTrigger key={group.id} value={group.id} className={cn("min-h-11 rounded-xl border-border! bg-card text-foreground hover:bg-muted dark:text-foreground data-active:border-brand-selected-edge! data-active:bg-brand-selected data-active:font-semibold data-active:text-brand-selected-foreground data-active:shadow-none dark:data-active:bg-brand-selected dark:data-active:text-brand-selected-foreground", BRAND_FOCUS)}>
            {group.label}{count > 0 && <span className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-brand-selected px-1.5 text-xs font-semibold tabular-nums text-brand-selected-foreground">{count}</span>}
          </TabsTrigger>;
        })}
      </TabsList>
      {FILTER_GROUPS.map(group => <TabsContent key={group.id} value={group.id} className="min-h-0 overflow-y-auto border-t px-4 py-4">
        <JobsGroupFields group={group.id} idPrefix="mobile-" query={draft} onChange={onDraft} geo={geo} languages={languages} live={false} salaryErrors={salaryErrors} profileErrors={profileErrors} />
      </TabsContent>)}
    </Tabs>
    <SheetFooter className="mt-0 flex-row items-center gap-2 border-t px-4 py-3">
      <Button type="button" variant="ghost" className={cn("min-h-11 px-4", BRAND_FOCUS)} onClick={onClear}>Limpiar</Button>
      <Button type="button" className={cn("min-h-11 flex-1", BRAND_FOCUS)} onClick={onApply}>Ver vacantes</Button>
    </SheetFooter>
  </SheetContent>;
}
