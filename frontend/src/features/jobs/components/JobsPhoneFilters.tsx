"use client";

import * as React from "react";
import { CheckIcon, ChevronDownIcon, SlidersHorizontalIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SheetClose, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { useLanguageCatalog } from "@/features/languages/use-language-catalog";
import { cn } from "@/lib/utils";
import { WORK_MODE_OPTIONS } from "../drafts/ui/draft-labels";
import type { PublicJobsTotal } from "../types";
import { buildJobsFilterApiSearch, JOBS_SORTS, jobsSortOf, selectedValues, type JobsFilterPatch, type JobsQuery, type JobsSort } from "../url";
import { conditionChips, type AppliedChip } from "./JobsAppliedChips";
import { BRAND_FOCUS } from "./JobsFilterControls";
import { JobsGroupFields, jobsTotalLabel } from "./JobsFilterGroups";
import { geoChips, type JobsGeo } from "./JobsGeoFilters";
import { profileChips, validateProfileFilters, type ProfileErrors } from "./JobsProfileFilters";
import { CLEAR_SALARY_FILTER, hasSalaryFilter, salaryChipValue, validateSalaryFilter, type SalaryErrors } from "./JobsSalaryFilter";
import { CLEAR_ALL_FILTERS, FILTER_GROUPS, filterGroup, groupButtonLabel, groupCount, groupsCount, type FilterGroupId } from "./jobs-filter-groups";

/**
 * /vacantes below 768 px (odd/tasks/public-board-chrome.md S11, artboard design/board-mobile/01-compacto-con-marca.html):
 * the scrolling chips row under the search and the near-full filters sheet. From 768 px up the board keeps S2's segmented
 * modality, the group panels and the tabbed sheet (JobsFilterGroups.tsx).
 */

type Languages = ReturnType<typeof useLanguageCatalog>;
const MODES = (["onsite", "hybrid", "remote"] as const).map(value => ({ value, label: WORK_MODE_OPTIONS.find(option => option.value === value)!.label }));
const SORT_LABELS: Record<JobsSort, string> = { recent: "Recientes", salary_desc: "Mayor salario", salary_asc: "Menor salario" };

/** A 44 px pill; pressed / active / checked take the selected tint (Catalog filters rule 6). */
export const PHONE_CHIP = cn(
  "group/pchip inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted motion-reduce:transition-none",
  "aria-pressed:border-brand-selected-edge aria-pressed:bg-brand-selected aria-pressed:font-semibold aria-pressed:text-brand-selected-foreground",
  "aria-checked:border-brand-selected-edge aria-checked:bg-brand-selected aria-checked:font-semibold aria-checked:text-brand-selected-foreground",
  "data-[active]:border-brand-selected-edge data-[active]:bg-brand-selected data-[active]:font-semibold data-[active]:text-brand-selected-foreground",
  BRAND_FOCUS,
);
const CHECK = <CheckIcon aria-hidden="true" className="hidden size-3.5 stroke-3 group-aria-pressed/pchip:block group-aria-checked/pchip:block" />;
export const COUNT_PILL = "inline-grid h-5 min-w-5 place-items-center rounded-full bg-brand-solid px-1.5 text-xs font-semibold tabular-nums text-brand-solid-foreground";

/** «Filtros (n)»: the same name for every trigger of the sheet (chips row and sticky bar). */
export function filtersLabel(count: number) {
  return `Filtros${count ? ` (${count})` : ""}`;
}

/**
 * «Filtros (n)» · Presencial · Híbrido · Remoto · Ubicación ▾ · Salario ▾ in one row that scrolls sideways (never
 * fixed-width segments: nothing overflows at 360 px with large text). Modality is single-select over today's `work_mode`
 * parameter, without «Todas»: none pressed is every modality, pressing the pressed chip removes it. Ubicación and Salario
 * open the sheet at their section.
 *
 * The chips open the sheet through the island's state, not as more `SheetTrigger`s: extra Base UI triggers in this hidden
 * row (from 768 px up) made a desktop group-panel commit jump the page to the top (tests/e2e/vacantes.spec.ts, numbered
 * pager). Focus returns to the chip that opened it (Base UI returns focus to the element focused before opening).
 */
export function JobsPhoneChips({ query, onCommit, onOpenSheet, sheetOpen, rowRef }: {
  query: JobsQuery;
  onCommit: (patch: JobsFilterPatch) => void;
  onOpenSheet: (section: FilterGroupId | null) => void;
  sheetOpen: boolean;
  rowRef?: React.Ref<HTMLDivElement>;
}) {
  const count = groupsCount(query);
  const mode = selectedValues(query.work_mode)[0] ?? "";
  return <div ref={rowRef} role="group" aria-label="Filtros rápidos"
    className="relative -mx-5 -mt-3 -mb-1 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] after:block after:w-3 after:shrink-0 sm:-mx-8 sm:px-8 md:hidden [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,#000_calc(100%-1.5rem),transparent)]">
    <button type="button" aria-label={filtersLabel(count)} aria-haspopup="dialog" aria-expanded={sheetOpen} onClick={() => onOpenSheet(null)} data-active={count > 0 ? "" : undefined} className={PHONE_CHIP}>
      <SlidersHorizontalIcon aria-hidden="true" className="size-4 text-brand-accent" />Filtros
      {count > 0 && <span aria-hidden="true" className={COUNT_PILL}>{count}</span>}
    </button>
    <span aria-hidden="true" className="h-6 w-px shrink-0 self-center bg-border" />
    {MODES.map(option => {
      const on = mode === option.value;
      return <button key={option.value} type="button" aria-pressed={on} className={PHONE_CHIP} onClick={() => onCommit({ work_mode: on ? [] : [option.value] })}>{CHECK}{option.label}</button>;
    })}
    {(["location", "salary"] as const).map(id => {
      const group = filterGroup(id);
      const active = groupCount(group, query);
      return <button key={id} type="button" aria-label={groupButtonLabel(group, active)} aria-haspopup="dialog" aria-expanded={sheetOpen} onClick={() => onOpenSheet(id)} data-active={active ? "" : undefined} className={PHONE_CHIP}>
        {group.label}<ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
      </button>;
    })}
  </div>;
}

/** The draft as the URL would apply it: a salary emptied in the draft clears its units too (same rule as the apply). */
function normalizedDraft(draft: JobsQuery): JobsQuery {
  return hasSalaryFilter(draft) ? draft : { ...draft, ...CLEAR_SALARY_FILTER };
}

/** Applied values of the draft, modality first («Modalidad: Presencial»), then the board's own applied chips. */
function draftChips(draft: JobsQuery, geo: JobsGeo, languages: Languages): AppliedChip[] {
  const salary = salaryChipValue(draft);
  return [
    ...selectedValues(draft.work_mode).map(value => ({ id: `mode-${value}`, name: "Modalidad", value: MODES.find(option => option.value === value)?.label ?? null, patch: { work_mode: [] } })),
    ...geoChips(draft, geo),
    ...conditionChips(draft),
    ...(salary ? [{ id: "salary", name: "Salario", value: salary, patch: CLEAR_SALARY_FILTER }] : []),
    ...profileChips(draft, languages),
  ];
}

const SECTION_HEADING = "text-[0.9375rem] leading-[1.375rem] font-semibold text-foreground outline-none";

/**
 * Near-full sheet (under the 56 px header): applied filters, «Ordenar», «Modalidad» and the four groups stacked, with a
 * fixed «Limpiar» + «Ver N vacantes». Batch: everything edits the draft and only the primary button navigates. The count is
 * the list's own total while the draft equals what is applied; any change reads «Ver vacantes» (the API has no count-only
 * read). Base UI's modal dialog: page scroll locked, focus trapped, Escape closes and returns focus to the trigger.
 */
export function JobsPhoneFiltersSheetContent({ query, draft, onDraft, onApply, focusSection, total, geo, languages, salaryErrors, profileErrors }: {
  query: JobsQuery;
  draft: JobsQuery;
  onDraft: (patch: JobsFilterPatch) => void;
  onApply: () => void;
  focusSection: FilterGroupId | null;
  total?: PublicJobsTotal;
  geo: JobsGeo;
  languages: Languages;
  salaryErrors: SalaryErrors;
  profileErrors: ProfileErrors;
}) {
  const sections = React.useRef<Partial<Record<FilterGroupId, HTMLHeadingElement | null>>>({});
  React.useEffect(() => {
    if (!focusSection) return;
    // After the sheet's own initial focus.
    const frame = requestAnimationFrame(() => {
      const heading = sections.current[focusSection];
      heading?.scrollIntoView?.({ block: "start" });
      heading?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusSection]);
  const chips = draftChips(draft, geo, languages);
  // Canonical URLs drop values they cannot apply (e.g. reversed salary bounds), so only a valid draft can match.
  const valid = !Object.keys({ ...validateSalaryFilter(draft), ...validateProfileFilters(draft) }).length;
  const unchanged = valid && buildJobsFilterApiSearch(normalizedDraft(draft)) === buildJobsFilterApiSearch(query);
  const apply = unchanged && total ? `Ver ${jobsTotalLabel(total)}` : "Ver vacantes";
  const sort = jobsSortOf(draft);
  const mode = selectedValues(draft.work_mode)[0] ?? "";
  const sortable = total !== undefined && total.count > 0;
  const applied = groupsCount(draft) + (mode ? 1 : 0);

  return <SheetContent side="bottom" presentation="edge" showCloseButton={false} className="gap-0 rounded-t-3xl data-[side=bottom]:h-[calc(100dvh-3.5rem)]">
    <div aria-hidden="true" className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border" />
    <SheetHeader className="flex-row items-center justify-between gap-3 border-b px-5 py-1.5">
      <SheetTitle className="text-lg font-semibold">Filtros</SheetTitle>
      <SheetClose render={<Button variant="ghost" size="icon" className={cn("size-11 shrink-0", BRAND_FOCUS)} />} aria-label="Cerrar filtros"><XIcon aria-hidden="true" /></SheetClose>
    </SheetHeader>
    {chips.length > 0 && <div role="group" aria-label="Filtros aplicados" className="flex shrink-0 items-center gap-2 overflow-x-auto border-b px-5 py-2 [scrollbar-width:none]">
      {chips.map(chip => {
        const value = chip.value ?? "Nombre no disponible";
        return <span key={chip.id} className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-brand-selected pl-3 text-[0.8125rem] whitespace-nowrap text-brand-selected-foreground">
          <span className="opacity-85">{chip.name}:</span><b className="ml-1 font-semibold">{value}</b>
          <button type="button" aria-label={`Quitar ${chip.name}: ${value}`} onClick={() => onDraft(chip.patch)} className={cn("grid size-11 shrink-0 place-items-center rounded-xl", BRAND_FOCUS)}><XIcon aria-hidden="true" className="size-3.5" /></button>
        </span>;
      })}
    </div>}
    {/* Every control of the shared group fields is a 44 px target here (S11), whatever its size from 768 px up. */}
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [&_[aria-controls$=-list]]:min-h-11 [&_[data-slot=input-group-button]]:size-11 [&_[data-slot=input-group-control]]:min-h-11 [&_[data-slot=input-group]]:min-h-11">
      {sortable && <section aria-labelledby="pf-sheet-sort" className="border-b px-5 py-3">
        <h3 id="pf-sheet-sort" className={cn(SECTION_HEADING, "mb-2")}>Ordenar</h3>
        <div role="radiogroup" aria-labelledby="pf-sheet-sort" className="flex flex-wrap gap-2">
          {JOBS_SORTS.map(value => <button key={value} type="button" role="radio" aria-checked={sort === value} tabIndex={sort === value ? 0 : -1} className={PHONE_CHIP}
            onClick={() => onDraft({ sort: value })}
            onKeyDown={event => {
              const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
              if (step === undefined) return;
              event.preventDefault();
              const next = JOBS_SORTS[(JOBS_SORTS.indexOf(sort) + step + JOBS_SORTS.length) % JOBS_SORTS.length];
              onDraft({ sort: next });
              (event.currentTarget.parentElement?.querySelectorAll<HTMLElement>("[role=radio]")[JOBS_SORTS.indexOf(next)])?.focus();
            }}>{CHECK}{SORT_LABELS[value]}</button>)}
        </div>
      </section>}
      <section aria-labelledby="pf-sheet-mode" className="border-b px-5 py-3">
        <h3 id="pf-sheet-mode" className={cn(SECTION_HEADING, "mb-2")}>Modalidad</h3>
        <div role="group" aria-labelledby="pf-sheet-mode" className="flex flex-wrap gap-2">
          {MODES.map(option => {
            const on = mode === option.value;
            return <button key={option.value} type="button" aria-pressed={on} className={PHONE_CHIP} onClick={() => onDraft({ work_mode: on ? [] : [option.value] })}>{CHECK}{option.label}</button>;
          })}
        </div>
      </section>
      {FILTER_GROUPS.map(group => <section key={group.id} aria-labelledby={`pf-sheet-${group.id}`} className="scroll-mt-2 border-b px-5 py-4 last:border-b-0">
        <h3 ref={node => { sections.current[group.id] = node; }} id={`pf-sheet-${group.id}`} tabIndex={-1} className={cn(SECTION_HEADING, "mb-3")}>{group.label}</h3>
        <JobsGroupFields group={group.id} idPrefix="mobile-" query={draft} onChange={onDraft} geo={geo} languages={languages} live={false} salaryErrors={salaryErrors} profileErrors={profileErrors} />
      </section>)}
    </div>
    <SheetFooter className="mt-0 flex-row items-center gap-2 border-t bg-popover px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <Button type="button" variant="ghost" className={cn("min-h-12 px-4", BRAND_FOCUS)} disabled={applied === 0} onClick={() => onDraft(CLEAR_ALL_FILTERS)}>Limpiar</Button>
      <Button type="button" className={cn("min-h-12 flex-1 text-base", BRAND_FOCUS)} onClick={onApply}>{apply}</Button>
    </SheetFooter>
  </SheetContent>;
}
