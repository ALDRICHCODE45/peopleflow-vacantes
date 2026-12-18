"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { InfoIcon, SearchIcon, SlidersHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { WORK_MODE_OPTIONS } from "../drafts/ui/draft-labels";
import { useLanguageCatalog } from "@/features/languages/use-language-catalog";
import { buildFilterCommitUrl, jobsSortOf, PAGE_KEYS, selectedValues, type JobsFilterPatch, type JobsQuery } from "../url";
import type { PublicJobsTotal } from "../types";
import { requestJobsPageFocus } from "./JobsPagePosition";
import { JobsNavigationContext, type JobsNavigation } from "./jobs-navigation-context";
import { BRAND_FOCUS, JobsSortSelect, ModalityControl } from "./JobsFilterControls";
import { JobsAppliedChips, conditionChips } from "./JobsAppliedChips";
import { JobsFiltersSheetContent, JobsGroupPanels, jobsTotalLabel } from "./JobsFilterGroups";
import { geoChips, JobsLocationField, useJobsGeo } from "./JobsGeoFilters";
import { hasSalaryFilter, salaryChipValue, validateSalaryFilter, type SalaryErrors, CLEAR_SALARY_FILTER } from "./JobsSalaryFilter";
import { profileChips, validateProfileFilters, type ProfileErrors } from "./JobsProfileFilters";
import { CLEAR_ALL_FILTERS, CLEAR_GROUPS, groupClearPatch, groupOfKey, groupsCount, type FilterGroupId } from "./jobs-filter-groups";

export { jobsTotalLabel };

type Pending = { routeKey: string; target: string; submitter: HTMLButtonElement | null; link: HTMLAnchorElement | null };
/** `page`: a page link or page-size change (focus moves to the new position line); `filter`: a filter, search or sort commit (scroll kept); `plain`: a generic form or link. */
type NavigationKind = "page" | "filter" | "plain";

/** Todas · Presencial · Híbrido · Remoto: «Todas» is no modality filter. */
const modeLabel = (mode: string) => WORK_MODE_OPTIONS.find(option => option.value === mode)!.label;
const MODALITY_OPTIONS = [{ value: "", label: "Todas" }, ...["onsite", "hybrid", "remote"].map(value => ({ value, label: modeLabel(value) }))];

/**
 * URL-owned navigation for /vacantes (artboard 03 «Filtros por grupo en el
 * encabezado»): brand header with search and location, one bar with the
 * modality control and four live group panels, applied chips, and the
 * server-rendered results, which stay mounted during navigation. The island
 * itself stays mounted across navigations so an open panel survives a live
 * apply; the URL remains the only filter state.
 */
export function JobsNavigationIsland({ children, routeKey, query, total }: { children: React.ReactNode; routeKey: string; query?: JobsQuery; total?: PublicJobsTotal }) {
  const router = useRouter();
  const [transitioning, startTransition] = React.useTransition();
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [openGroup, setOpenGroup] = React.useState<FilterGroupId | null>(null);
  const [sheetTab, setSheetTab] = React.useState<FilterGroupId>("location");
  const [draft, setDraft] = React.useState<JobsQuery>(query ?? {});
  const [draftRoute, setDraftRoute] = React.useState(routeKey);
  const languages = useLanguageCatalog();
  const [profileErrors, setProfileErrors] = React.useState<ProfileErrors>({});
  const [salaryErrors, setSalaryErrors] = React.useState<SalaryErrors>({});
  if (draftRoute !== routeKey) {
    setDraftRoute(routeKey);
    setDraft(query ?? {});
    setSalaryErrors({});
    setProfileErrors({});
  }
  const geo = useJobsGeo(query ?? {}, draft);
  const updateDraft = (patch: JobsFilterPatch) => setDraft(old => ({ ...old, ...patch }));
  // The sheet shows the tab of the first invalid value, then focuses that field once it is rendered.
  const [invalidFocus, setInvalidFocus] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!invalidFocus) return;
    document.getElementById(`mobile-${invalidFocus}`)?.focus();
    setInvalidFocus(null);
  }, [invalidFocus, sheetTab]);

  React.useEffect(() => {
    if (!pending) return;
    // Done when the route changed, or when a navigation back to the very same
    // URL (no new route key) finished its transition.
    if (pending.routeKey === routeKey && !(pending.target === routeKey && !transitioning)) return;
    if (pending.submitter) pending.submitter.disabled = false;
    pending.link?.removeAttribute("aria-busy");
    setPending(null);
  }, [pending, routeKey, transitioning]);

  // A change made while another is still loading builds on the URL already requested.
  const currentUrl = pending?.target ?? routeKey;
  function startNavigation(url: string, kind: NavigationKind, submitter: HTMLButtonElement | null = null, link: HTMLAnchorElement | null = null) {
    if (!link && url === currentUrl) return;
    if (submitter) submitter.disabled = true;
    link?.setAttribute("aria-busy", "true");
    setPending({ routeKey, target: url, submitter, link });
    if (kind === "page") requestJobsPageFocus();
    startTransition(() => kind === "plain" ? router.push(url) : router.push(url, { scroll: false }));
  }
  const commit = (patch: JobsFilterPatch) => startNavigation(buildFilterCommitUrl(currentUrl, patch), "filter");
  const navigation: JobsNavigation = { navigate: url => startNavigation(url, "page"), pending: pending !== null };
  function submitterOf(event: React.SyntheticEvent): HTMLButtonElement | null {
    return event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter as HTMLButtonElement | null : null;
  }
  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = new FormData(event.currentTarget).get("q");
    startNavigation(buildFilterCommitUrl(currentUrl, { q: typeof q === "string" ? q : "" }), "filter", submitterOf(event));
  }
  function applySheet() {
    const salary = validateSalaryFilter(draft);
    const profile = validateProfileFilters(draft);
    setSalaryErrors(salary);
    setProfileErrors(profile);
    const firstInvalidKey = Object.keys({ ...salary, ...profile })[0];
    if (firstInvalidKey) {
      setSheetTab(groupOfKey(firstInvalidKey) ?? sheetTab);
      setInvalidFocus(firstInvalidKey);
      return;
    }
    const patch: JobsFilterPatch = Object.fromEntries(Object.entries(draft).filter(([key]) => !PAGE_KEYS.includes(key)));
    // A salary emptied in the draft clears its units too.
    startNavigation(buildFilterCommitUrl(currentUrl, hasSalaryFilter(draft) ? patch : { ...patch, ...CLEAR_SALARY_FILTER }), "filter");
    setFiltersOpen(false);
  }
  function handleRootSubmitCapture(event: React.FormEvent<HTMLDivElement>) {
    const form = event.target as HTMLFormElement;
    if (form.dataset.navIntent) return;
    event.preventDefault();
    const action = form.getAttribute("action");
    if (action) startNavigation(action, "plain", submitterOf(event));
  }
  function handleRootClickCapture(event: React.MouseEvent<HTMLDivElement>) {
    const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
    const href = anchor?.getAttribute("href");
    if (!anchor || !href || (query && anchor.dataset.jobsPageLink === undefined)) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || anchor.target || anchor.hasAttribute("download")) return;
    event.preventDefault();
    startNavigation(href, anchor.dataset.jobsPageLink !== undefined ? "page" : "plain", null, anchor);
  }
  // A filter change dims the results under a thin progress bar; page links show their own spinner (JobsResults).
  const replacingResults = Boolean(pending && !pending.link);
  // The one live region: «Cargando vacantes» while a navigation runs, then the new count.
  const status = <p role="status" aria-live="polite" className="sr-only">{pending ? "Cargando vacantes" : total ? jobsTotalLabel(total) : ""}</p>;
  if (query === undefined) return <div onSubmitCapture={handleRootSubmitCapture} onClickCapture={handleRootClickCapture}>{status}<JobsNavigationContext.Provider value={navigation}>{children}</JobsNavigationContext.Provider></div>;

  const excludesLegacy = Boolean(query.work_schedule || query.contract_type || query.professional_area || selectedValues(query.state).length || selectedValues(query.municipality).length || selectedValues(query.language).length || hasSalaryFilter(query));
  const sheetCount = groupsCount(query);
  const salaryValue = salaryChipValue(query);
  const chips = [
    ...geoChips(query, geo),
    ...conditionChips(query),
    ...(salaryValue ? [{ id: "salary", name: "Salario", value: salaryValue, patch: CLEAR_SALARY_FILTER }] : []),
    ...profileChips(query, languages),
  ];
  const count = total ? (total.capped ? `${total.count}+` : String(total.count)) : null;
  const countNoun = total?.count === 1 && !total.capped ? "vacante con tu búsqueda" : "vacantes con tu búsqueda";

  return <div data-jobs-navigation-island onSubmitCapture={handleRootSubmitCapture} onClickCapture={handleRootClickCapture} className="flex flex-col gap-4 lg:gap-5">
    <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
      {/* Brand header (S1): the screen's one tinted card. On phones the box dissolves (display: contents) so the
          search row can stick to the top of the page while the title becomes a compact tinted card. */}
      <section aria-labelledby="jobs-title" className="contents lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-x-10 lg:gap-y-6 lg:rounded-[24px] lg:px-8 lg:py-7 lg:pf-brand-surface">
        <div className="flex flex-col gap-1 rounded-[22px] px-4 pt-4 pb-4 max-lg:pf-brand-surface lg:p-0">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-brand-accent"><span aria-hidden="true" className="size-1.5 rounded-full bg-brand-accent" />Bolsa de trabajo</p>
          <h1 id="jobs-title" className="mt-1 font-heading text-[22px] leading-7 font-semibold tracking-tight text-foreground lg:text-[30px] lg:leading-[38px]">Encuentra tu próximo trabajo</h1>
          <p className="mt-0.5 text-[15px] leading-6 text-muted-foreground max-lg:hidden">Busca por puesto y lugar; afina con los filtros de abajo.</p>
          {count && <p className="text-[13px] leading-[18px] text-muted-foreground lg:hidden"><b className="font-semibold text-primary-text tabular-nums">{count}</b> {countNoun}</p>}
        </div>
        {count && <p className="hidden justify-items-end gap-0.5 text-right lg:grid">
          <b data-jobs-total className="text-[40px] leading-[44px] font-semibold tracking-tight text-primary-text tabular-nums">{count}</b>
          <span className="text-[13px] leading-[18px] text-muted-foreground">{countNoun}</span>
        </p>}
        <div className="sticky top-0 z-30 -mx-5 flex items-center gap-2 border-b bg-background/92 px-5 py-2.5 sm:-mx-8 sm:px-8 backdrop-blur-md lg:static lg:col-span-2 lg:m-0 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <form role="search" data-nav-intent="search" onSubmit={handleSearchSubmit}
            className="flex min-w-0 flex-1 items-center rounded-2xl bg-card ring-1 ring-foreground/5 shadow-sm lg:rounded-[22px] lg:p-1.5 dark:ring-foreground/10">
            {/* Uncontrolled field: remount when the URL's search changes (e.g. browser Back),
                otherwise defaultValue keeps showing a search that no longer applies. */}
            <label htmlFor="jobs-search" className="sr-only">Buscar vacantes</label>
            <InputGroup className="h-auto min-h-11 flex-1 bg-transparent px-1 focus-within:bg-brand-wash has-[[data-slot=input-group-control]:focus-visible]:border-brand-ring has-[[data-slot=input-group-control]:focus-visible]:ring-brand-ring-halo lg:min-h-12 lg:px-2">
              <InputGroupAddon><SearchIcon aria-hidden="true" className="size-[18px] text-brand-accent" /></InputGroupAddon>
              <InputGroupInput key={query.q ?? ""} id="jobs-search" name="q" defaultValue={query.q ?? ""} placeholder="Puesto o palabra clave" autoComplete="off" enterKeyHint="search" className="min-h-11 text-base lg:min-h-12 lg:text-base" />
            </InputGroup>
            <span aria-hidden="true" className="h-7 w-px shrink-0 bg-border max-lg:hidden" />
            <div className="w-80 shrink-0 max-lg:hidden"><JobsLocationField query={query} geo={geo} onChange={commit} /></div>
            <Button type="submit" className={cn("min-h-12 px-6 max-lg:hidden", BRAND_FOCUS)}><SearchIcon aria-hidden="true" data-icon="inline-start" />Buscar</Button>
          </form>
          <SheetTrigger aria-label={`Filtros${sheetCount ? ` (${sheetCount})` : ""}`} render={<Button type="button" variant="outline" className={cn("min-h-11 shrink-0 gap-1.5 rounded-2xl px-3.5 lg:hidden", sheetCount > 0 && "border-brand-selected-edge bg-brand-wash font-semibold text-brand-selected-foreground", BRAND_FOCUS)} />}>
            <SlidersHorizontalIcon aria-hidden="true" className="size-4 text-brand-accent" />Filtros
            {sheetCount > 0 && <span aria-hidden="true" className="inline-grid h-5 min-w-5 place-items-center rounded-full bg-brand-solid px-1.5 text-xs font-semibold tabular-nums text-brand-solid-foreground">{sheetCount}</span>}
          </SheetTrigger>
        </div>
      </section>
      {/* Filter bar: modality (both sizes), then the four live group panels (desktop). */}
      <div role="toolbar" aria-label="Filtros" className="flex flex-wrap items-center gap-2 lg:sticky lg:top-0 lg:z-20 lg:-mx-8 lg:border-b lg:bg-background/94 lg:px-8 lg:py-3 lg:backdrop-blur-md">
        <ModalityControl options={MODALITY_OPTIONS} value={selectedValues(query.work_mode)[0] ?? ""} onChange={mode => commit({ work_mode: mode ? [mode] : [] })} className="max-lg:flex max-lg:w-full" />
        <span aria-hidden="true" className="mx-1 h-7 w-px bg-border max-lg:hidden" />
        <div className="hidden flex-wrap items-center gap-2 lg:flex">
          <JobsGroupPanels query={query} total={total} pending={pending !== null} open={openGroup} onOpenChange={setOpenGroup} onCommit={commit} onClear={group => commit(groupClearPatch(group))} geo={geo} languages={languages} />
        </div>
      </div>
      <JobsAppliedChips chips={chips} onRemove={commit} onClearAll={() => commit(CLEAR_ALL_FILTERS)} />
      {geo.loaders}
      {status}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          {/* Phones show the count in the heading's place (artboard 03); the heading's name stays the same. */}
          <h2 className={cn("font-heading text-xl font-semibold tracking-tight text-foreground", count && "max-lg:sr-only")}>Vacantes disponibles</h2>
          {count && <p aria-hidden="true" className="text-sm text-muted-foreground lg:hidden"><b className="font-semibold text-foreground tabular-nums">{count}</b> {total?.count === 1 && !total.capped ? "vacante" : "vacantes"}</p>}
          {/* Only a response that carries `total` comes from a backend that sorts; without it the sort control would offer orders the listing cannot apply. */}
          {total !== undefined && total.count > 0 && <JobsSortSelect value={jobsSortOf(query)} onChange={sort => commit({ sort })} />}
        </div>
        {excludesLegacy && <p role="note" className="flex items-start gap-2 text-sm text-muted-foreground"><InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />Algunas vacantes del catálogo anterior no tienen este dato y no aparecen con este filtro.</p>}
        <div data-jobs-results aria-busy={pending ? true : undefined} className="relative min-w-0">
          {replacingResults && <div data-jobs-progress aria-hidden="true" className="absolute inset-x-0 -top-2.5 h-[3px] overflow-hidden rounded-full bg-brand-selected">
            <div className="pf-progress-bar h-full w-2/5 rounded-full bg-brand-solid" />
          </div>}
          <div className={cn("flex min-w-0 flex-col gap-2 transition-opacity duration-150 motion-reduce:transition-none", replacingResults && "opacity-50")}><JobsNavigationContext.Provider value={navigation}>{children}</JobsNavigationContext.Provider></div>
        </div>
      </div>
      <JobsFiltersSheetContent query={query} draft={draft} onDraft={updateDraft} tab={sheetTab} onTabChange={setSheetTab} onApply={applySheet} onClear={() => updateDraft(CLEAR_GROUPS)}
        geo={geo} languages={languages} salaryErrors={salaryErrors} profileErrors={profileErrors} />
    </Sheet>
  </div>;
}
