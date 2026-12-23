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
import { BoardRays } from "@/components/public-board/board-rays";
import { usePhoneViewport } from "@/components/public-board/phone-viewport";
import { COUNT_PILL, filtersLabel, JobsPhoneChips, JobsPhoneFiltersSheetContent } from "./JobsPhoneFilters";
import { useScrollingDown } from "./use-hide-on-scroll";

export { jobsTotalLabel };

type Pending = { routeKey: string; target: string; submitter: HTMLButtonElement | null; submitterFocused: boolean; link: HTMLAnchorElement | null };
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
  // S11 phones: the section of the near-full sheet a chip opened («Ubicación», «Salario»).
  const [sheetSection, setSheetSection] = React.useState<FilterGroupId | null>(null);
  const phone = usePhoneViewport();
  // S12: where the rays are gone on phones (the count row under the chips), so their fade band is tall and eased.
  const countRowRef = React.useRef<HTMLDivElement>(null);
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
  // Hero (S10): the rays fade out between the title block's bottom and the count's; the phone search row's background
  // appears only once it sticks.
  const heroTitleRef = React.useRef<HTMLDivElement>(null);
  const heroEndRef = React.useRef<HTMLElement | null>(null);
  const setHeroEnd = React.useCallback((node: HTMLElement | null) => { heroEndRef.current = node; }, []);
  const stickSentinelRef = React.useRef<HTMLSpanElement>(null);
  const [searchStuck, setSearchStuck] = React.useState(false);
  const hasHero = query !== undefined;
  React.useEffect(() => {
    const sentinel = stickSentinelRef.current;
    if (!hasHero || !sentinel || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => { if (entry) setSearchStuck(!entry.isIntersecting && entry.boundingClientRect.top < 0); });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasHero]);
  // S11: on phones the stuck search bar hides while scrolling down and comes back (capsule + «Filtros») going up.
  const scrollingDown = useScrollingDown(phone);
  const searchHidden = searchStuck && scrollingDown;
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
    if (pending.submitter) {
      pending.submitter.disabled = false;
      // Browsers drop focus from a button once it is disabled; give it back unless the user moved on.
      if (pending.submitterFocused && document.activeElement === document.body) pending.submitter.focus({ preventScroll: true });
    }
    pending.link?.removeAttribute("aria-busy");
    setPending(null);
  }, [pending, routeKey, transitioning]);

  // The search field stays mounted when the URL's search changes, so it keeps focus; only its text follows the URL,
  // unless the user kept typing after sending the search.
  const urlSearch = query?.q ?? "";
  const searchRef = React.useRef<HTMLInputElement>(null);
  const shownSearch = React.useRef(urlSearch);
  const sentSearch = React.useRef<{ q: string; edited: boolean } | null>(null);
  React.useLayoutEffect(() => {
    if (shownSearch.current === urlSearch) return;
    shownSearch.current = urlSearch;
    const field = searchRef.current;
    const typing = sentSearch.current?.edited && document.activeElement === field;
    if (field && !typing && field.value !== urlSearch) field.value = urlSearch;
    if (sentSearch.current?.q === urlSearch) sentSearch.current = null;
  }, [urlSearch]);

  // A change made while another is still loading builds on the URL already requested.
  const currentUrl = pending?.target ?? routeKey;
  function startNavigation(url: string, kind: NavigationKind, submitter: HTMLButtonElement | null = null, link: HTMLAnchorElement | null = null) {
    if (!link && url === currentUrl) return;
    const submitterFocused = submitter !== null && document.activeElement === submitter;
    if (submitter) submitter.disabled = true;
    link?.setAttribute("aria-busy", "true");
    setPending({ routeKey, target: url, submitter, submitterFocused, link });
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
    const value = new FormData(event.currentTarget).get("q");
    const q = typeof value === "string" ? value : "";
    sentSearch.current = q.trim() === urlSearch ? null : { q: q.trim(), edited: false };
    startNavigation(buildFilterCommitUrl(currentUrl, { q }), "filter", submitterOf(event));
    // On touch screens a focused field keeps the keyboard over the results.
    if (window.matchMedia?.("(pointer: coarse)").matches) searchRef.current?.blur();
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
  // A search is a query or any filter; the sort and the page are not (audit M7, design/ui-audit/README.md #4).
  const searching = Boolean(query.q?.trim()) || sheetCount > 0 || selectedValues(query.work_mode).length > 0;
  const one = total?.count === 1 && !total.capped;
  const countNoun = searching ? (one ? "vacante con tu búsqueda" : "vacantes con tu búsqueda") : one ? "vacante publicada" : "vacantes publicadas";
  // Nothing published and nothing asked: no count line (the empty card says it); the search and chips stay (S13).
  const catalogEmpty = total?.count === 0 && !searching;
  const heroCount = catalogEmpty ? null : count;

  return <div data-jobs-navigation-island onSubmitCapture={handleRootSubmitCapture} onClickCapture={handleRootClickCapture} className="flex flex-col gap-4 lg:gap-5">
    <BoardRays fadeFrom={heroTitleRef} fadeTo={heroEndRef} compactFadeTo={countRowRef} />
    <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
      {/* Hero «Side Rays» (odd/tasks/public-board-chrome.md S10, design/board-signature/04-side-rays.html): unboxed, in the
          marketing site's display style (mono eyebrow, display h1, lead), the search floating, then the count. The rays
          layer above is positioned and comes first, so every box painted over it is positioned (`relative`, or sticky). On
          phones the section dissolves (display: contents) so the search row can stick to the top of the page; it gets its
          background only once it sticks, so at rest the rays run behind it as in the artboard.
          Below 768 px (S11, design/board-mobile/01-compacto-con-marca.html, amended by S13/L31): the mono eyebrow, a 34 px
          display h1 on two lines at 390, the subtitle, the 48 px capsule, the chips row (every state, the empty catalog too)
          and one count line; the rays are a backdrop behind the header, title and search, faded out by the count row (S12:
          eased, no line); the stuck bar hides going down and comes back going up with «Filtros» next to the capsule. */}
      <section aria-labelledby="jobs-title" className="contents lg:flex lg:flex-col lg:items-start lg:pt-2">
        <div ref={heroTitleRef} className="relative flex flex-col items-start gap-4 max-md:gap-3 lg:gap-6">
          <p className="font-mono text-[11px] leading-[1.4] font-semibold tracking-[0.22em] text-(--pf-on-aurora-muted) uppercase lg:text-xs lg:tracking-[0.28em]">Bolsa de trabajo</p>
          <h1 id="jobs-title" className="font-heading text-[40px] leading-[0.98] font-[650] tracking-[-0.035em] text-balance text-foreground max-md:text-[2.125rem] max-md:leading-[1.08] max-md:tracking-[-0.035em] lg:text-[64px] lg:leading-none">Encuentra tu próximo <span className="text-(--pf-text-brand)">trabajo.</span></h1>
          <p className="max-w-[54ch] text-base leading-[1.65] text-(--pf-on-aurora-muted) max-md:leading-normal lg:text-lg">Busca por puesto y lugar; afina con los filtros de abajo.</p>
          {/* Where the phone search row starts sticking (8 px below the title: the island's 16 px gap minus its -8 px). */}
          <span ref={stickSentinelRef} aria-hidden="true" className="pointer-events-none absolute inset-x-0 -bottom-2 h-px lg:hidden" />
        </div>
        <div ref={heroCount ? undefined : setHeroEnd} data-jobs-search-strip="" data-stuck={searchStuck ? "" : undefined} data-hidden={searchHidden ? "" : undefined}
          className={cn("sticky top-0 z-30 -mx-5 -mt-2 flex items-center gap-2 border-b px-5 py-2.5 sm:-mx-8 sm:px-8 lg:relative lg:mx-0 lg:mt-10 lg:self-stretch lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none",
            "max-md:py-2 max-md:transition-transform max-md:duration-200 max-md:ease-out max-md:data-[hidden]:not-focus-within:-translate-y-full motion-reduce:transition-none",
            searchStuck ? "bg-background/92 backdrop-blur-md" : "border-transparent")}>
          <form role="search" data-nav-intent="search" onSubmit={handleSearchSubmit}
            className="flex min-w-0 flex-1 items-center rounded-2xl bg-card ring-1 ring-foreground/5 shadow-sm max-md:rounded-[1.125rem] max-md:shadow-(--pf-shadow-float) lg:rounded-[22px] lg:p-1.5 lg:shadow-(--pf-shadow-float) dark:ring-foreground/10">
            <label htmlFor="jobs-search" className="sr-only">Buscar vacantes</label>
            <InputGroup className="h-auto min-h-11 flex-1 bg-transparent px-1 max-md:min-h-12 max-md:px-2 focus-within:bg-brand-wash lg:min-h-12 lg:px-2">
              <InputGroupAddon><SearchIcon aria-hidden="true" className="size-[18px] text-brand-accent" /></InputGroupAddon>
              <InputGroupInput ref={searchRef} id="jobs-search" name="q" defaultValue={urlSearch} onChange={() => { if (sentSearch.current) sentSearch.current.edited = true; }} placeholder="Puesto o palabra clave" autoComplete="off" enterKeyHint="search" className="min-h-11 text-base max-md:min-h-11.5 lg:min-h-12 lg:text-base" />
            </InputGroup>
            <span aria-hidden="true" className="h-7 w-px shrink-0 bg-border max-lg:hidden" />
            <div className="w-80 shrink-0 max-lg:hidden"><JobsLocationField query={query} geo={geo} onChange={commit} /></div>
            <Button type="submit" className={cn("min-h-12 px-6 max-lg:hidden", BRAND_FOCUS)}><SearchIcon aria-hidden="true" data-icon="inline-start" />Buscar</Button>
          </form>
          {/* On phones only once the bar sticks: at rest «Filtros» is the first chip below. */}
          <SheetTrigger aria-label={filtersLabel(sheetCount)} onClick={() => setSheetSection(null)} render={<Button type="button" variant="outline" className={cn("min-h-11 shrink-0 gap-1.5 px-3.5 lg:hidden", !searchStuck && "max-md:hidden", sheetCount > 0 && "border-brand-selected-edge bg-brand-wash font-semibold text-brand-selected-foreground", BRAND_FOCUS)} />}>
            <SlidersHorizontalIcon aria-hidden="true" className="size-4 text-brand-accent" />Filtros
            {sheetCount > 0 && <span aria-hidden="true" className={COUNT_PILL}>{sheetCount}</span>}
          </SheetTrigger>
        </div>
        <JobsPhoneChips query={query} onCommit={commit} onOpenSheet={section => { setSheetSection(section); setFiltersOpen(true); }} sheetOpen={filtersOpen} />
        {heroCount && <p ref={setHeroEnd} className="relative text-sm text-(--pf-on-aurora-muted) max-md:hidden max-lg:-mt-2 lg:mt-4"><b data-jobs-total className="font-semibold text-foreground tabular-nums">{heroCount}</b> {countNoun}</p>}
      </section>
      {/* Filter bar: modality (both sizes), then the four live group panels (desktop). */}
      <div role="toolbar" aria-label="Filtros" className="flex flex-wrap items-center gap-2 max-md:hidden lg:sticky lg:top-0 lg:z-20 lg:-mx-8 lg:border-b lg:bg-background/94 lg:px-8 lg:py-3 lg:backdrop-blur-md">
        <ModalityControl options={MODALITY_OPTIONS} value={selectedValues(query.work_mode)[0] ?? ""} onChange={mode => commit({ work_mode: mode ? [mode] : [] })} className="max-lg:flex max-lg:w-full" />
        <span aria-hidden="true" className="mx-1 h-7 w-px bg-border max-lg:hidden" />
        <div className="hidden flex-wrap items-center gap-2 lg:flex">
          <JobsGroupPanels query={query} total={total} pending={pending !== null} open={openGroup} onOpenChange={setOpenGroup} onCommit={commit} onClear={group => commit(groupClearPatch(group))} geo={geo} languages={languages} />
        </div>
      </div>
      <JobsAppliedChips chips={chips} onRemove={commit} onClearAll={() => commit(CLEAR_ALL_FILTERS)} />
      {geo.loaders}
      {status}
      {/* S11 phones: the count line 8 px under the chips, the first card 12 px under it (artboard 01). */}
      <div className="flex min-w-0 flex-col gap-4 max-md:-mt-2 max-md:gap-3">
        <div ref={countRowRef} className="flex items-center justify-between gap-3">
          {/* Phones show the count in the heading's place (artboard 03); the heading's name stays the same. */}
          <h2 className={cn("font-heading text-xl font-semibold tracking-tight text-foreground", count && "max-lg:sr-only")}>Vacantes disponibles</h2>
          {count && <p aria-hidden="true" data-jobs-count-line="" className={cn("text-sm text-muted-foreground max-md:whitespace-nowrap lg:hidden", catalogEmpty && "hidden")}><b className="font-semibold text-foreground tabular-nums">{count}</b> {total?.count === 1 && !total.capped ? "vacante" : "vacantes"}</p>}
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
      {phone
        ? <JobsPhoneFiltersSheetContent query={query} draft={draft} onDraft={updateDraft} onApply={applySheet} focusSection={sheetSection} total={total}
          geo={geo} languages={languages} salaryErrors={salaryErrors} profileErrors={profileErrors} />
        : <JobsFiltersSheetContent query={query} draft={draft} onDraft={updateDraft} tab={sheetTab} onTabChange={setSheetTab} onApply={applySheet} onClear={() => updateDraft(CLEAR_GROUPS)}
          geo={geo} languages={languages} salaryErrors={salaryErrors} profileErrors={profileErrors} />}
    </Sheet>
  </div>;
}
