"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FilterIcon, InfoIcon, MapPinIcon, SearchIcon, BriefcaseBusinessIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel, FieldSet, FieldLegend } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { CONTRACT_TYPE_OPTIONS, PROFESSIONAL_AREA_OPTIONS, WORK_SCHEDULE_OPTIONS } from "../drafts/ui/draft-labels";
import { buildFilterCommitUrl, JOBS_SORTS, jobsSortOf, PAGE_KEYS, selectedValues, type JobsQuery, type JobsFilterPatch, type JobsSort } from "../url";
import { requestJobsPageFocus } from "./JobsPagePosition";
import { JobsNavigationContext, type JobsNavigation } from "./jobs-navigation-context";
import type { PublicJobsTotal } from "../types";
import { JobsGeoFields, JobsFilterChips, useJobsGeo } from "./JobsGeoFilters";
import { CLEAR_SALARY_FILTER, hasSalaryFilter, JobsSalaryFilter, JobsSalaryFilterChip, validateSalaryFilter, type SalaryErrors } from "./JobsSalaryFilter";

import { useLanguageCatalog } from "@/features/languages/use-language-catalog";
import { CLEAR_PROFILE_FILTERS, JobsProfileFilters, JobsProfileFilterChips, validateProfileFilters, type ProfileErrors } from "./JobsProfileFilters";

/** URL-owned navigation; server-rendered results remain mounted during navigation. */
export function JobsNavigationIsland({ children, routeKey, query, total }: { children: React.ReactNode; routeKey: string; query?: JobsQuery; total?: PublicJobsTotal }) {
  const router = useRouter();
  const [, startTransition] = React.useTransition();
  const [pending, setPending] = React.useState<{ routeKey: string; submitter: HTMLButtonElement | null; link: HTMLAnchorElement | null } | null>(null);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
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

  React.useEffect(() => {
    if (!pending || pending.routeKey === routeKey) return;
    if (pending.submitter) pending.submitter.disabled = false;
    pending.link?.removeAttribute("aria-busy");
    setPending(null);
  }, [pending, routeKey]);

  function startNavigation(url: string, submitter: HTMLButtonElement | null, link: HTMLAnchorElement | null, pageChange = false) {
    if (!link && url === routeKey) return;
    if (submitter) submitter.disabled = true;
    link?.setAttribute("aria-busy", "true");
    setPending({ routeKey, submitter, link });
    // A page link (or a page-size change) scrolls to the results and focuses
    // its position line (JobsPagePosition), not the top of the page.
    const pageLink = pageChange || link?.dataset.jobsPageLink !== undefined;
    if (pageLink) requestJobsPageFocus();
    startTransition(() => pageLink ? router.push(url, { scroll: false }) : router.push(url));
  }
  const navigation: JobsNavigation = { navigate: url => startNavigation(url, null, null, true), pending: pending !== null };
  function submitterOf(event: React.SyntheticEvent): HTMLButtonElement | null {
    return event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter as HTMLButtonElement | null : null;
  }
  function handleOwnedSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const patch: JobsFilterPatch = form.dataset.navIntent === "search" ? {} : { ...draft };
    for (const [key, value] of new FormData(form).entries()) {
      if (typeof value === "string" && !PAGE_KEYS.includes(key)) patch[key as keyof JobsFilterPatch] = value;
    }
    if (form.dataset.navIntent !== "search") {
      const salary = validateSalaryFilter(patch);
      const profile = validateProfileFilters(patch);
      const errors = { ...salary, ...profile };
      setSalaryErrors(salary);
      setProfileErrors(profile);
      const firstInvalidKey = Object.keys(errors)[0];
      if (firstInvalidKey) {
        form.querySelector<HTMLInputElement>(`[name="${firstInvalidKey}"]`)?.focus();
        return;
      }
    }
    startNavigation(buildFilterCommitUrl(routeKey, patch), submitterOf(event), null);
    if (form.dataset.navIntent === "mobile-filters") setFiltersOpen(false);
  }
  function handleRootSubmitCapture(event: React.FormEvent<HTMLDivElement>) {
    const form = event.target as HTMLFormElement;
    if (form.dataset.navIntent) return;
    event.preventDefault();
    const action = form.getAttribute("action");
    if (action) startNavigation(action, submitterOf(event), null);
  }
  function handleRootClickCapture(event: React.MouseEvent<HTMLDivElement>) {
    const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
    const href = anchor?.getAttribute("href");
    if (!anchor || !href || (query && anchor.dataset.jobsPageLink === undefined)) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || anchor.target || anchor.hasAttribute("download")) return;
    event.preventDefault();
    startNavigation(href, null, anchor);
  }
  // Announced only; the visible cue is the spinner centered over the results.
  const replacingResults = Boolean(pending && !pending.link);
  const status = <p role="status" aria-live="polite" className="sr-only">{pending ? "Cargando vacantes" : ""}</p>;
  if (query === undefined) return <div onSubmitCapture={handleRootSubmitCapture} onClickCapture={handleRootClickCapture}>{status}<JobsNavigationContext.Provider value={navigation}>{children}</JobsNavigationContext.Provider></div>;

  const excludesLegacy = Boolean(query.work_schedule || query.contract_type || query.professional_area || selectedValues(query.state).length || selectedValues(query.municipality).length || selectedValues(query.language).length || hasSalaryFilter(query));
  const activeCount = Object.entries(query).filter(([key]) => !PAGE_KEYS.includes(key) && key !== "sort" && !key.startsWith("salary_")).reduce((total, [, value]) => total + selectedValues(value).length, 0) + Number(hasSalaryFilter(query));
  const draftCount = Object.entries(draft).filter(([key]) => !PAGE_KEYS.includes(key) && key !== "sort" && key !== "q" && !key.startsWith("salary_")).reduce((total, [, value]) => total + selectedValues(value).filter(Boolean).length, 0) + Number(hasSalaryFilter(draft));
  const filterFields = (idPrefix: string) => <FieldGroup className="gap-4">
    <FieldSet><FieldLegend variant="label"><MapPinIcon aria-hidden="true" className="inline size-4" /> Ubicación y modalidad</FieldLegend><FieldGroup><JobsGeoFields idPrefix={idPrefix} query={draft} onChange={updateDraft} geo={geo} /></FieldGroup></FieldSet>
    <Separator />
    <FieldSet><FieldLegend variant="label"><BriefcaseBusinessIcon aria-hidden="true" className="inline size-4" /> Condiciones</FieldLegend><FieldGroup><FilterFields idPrefix={idPrefix} query={draft} onChange={updateDraft} /></FieldGroup></FieldSet>
    <Separator />
    <JobsSalaryFilter idPrefix={idPrefix} query={draft} onChange={updateDraft} errors={salaryErrors} />
    <Separator />
    <JobsProfileFilters idPrefix={idPrefix} query={draft} onChange={updateDraft} languages={languages} errors={profileErrors} />
    <p className="text-sm text-muted-foreground">Las opciones de un mismo filtro se suman. Entre filtros, las vacantes deben cumplir ambas condiciones.</p>
  </FieldGroup>;
  return <div data-jobs-navigation-island onSubmitCapture={handleRootSubmitCapture} onClickCapture={handleRootClickCapture} className="flex flex-col gap-6 md:-mx-[7px]">
    <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
      <Card>
        <CardContent>
          <form data-nav-intent="search" onSubmit={handleOwnedSubmit} className="flex flex-col gap-3 md:flex-row md:items-end">
            <FieldGroup className="md:flex-row">
              {/* Uncontrolled field: remount when the URL's search changes (e.g. browser Back),
                  otherwise defaultValue keeps showing a search that no longer applies. */}
              <ComposedSearchField key={query.q ?? ""} icon={SearchIcon} id="jobs-search" label="Buscar vacantes" name="q" defaultValue={query.q ?? ""} placeholder="Puesto o palabra clave" />
            </FieldGroup>
            <Button type="submit" size="lg" className="min-h-10 w-full md:w-auto"><SearchIcon aria-hidden="true" data-icon="inline-start" />Buscar</Button>
          </form>
        </CardContent>
      </Card>
      {/* The live region stays mounted for announcements but shares the quick-filter row. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <ToggleGroup multiple value={QUICK_FILTERS.filter((item) => item.isActive(query)).map((item) => item.label)} variant="outline" aria-label="Filtros rápidos" className="max-w-full flex-wrap">
          {QUICK_FILTERS.map((item) => <ToggleGroupItem key={item.label} value={item.label} className="min-h-10" onClick={(event) => startNavigation(buildFilterCommitUrl(routeKey, item.patch), event.currentTarget, null)}>{item.label}</ToggleGroupItem>)}
        </ToggleGroup>
        {status}
      </div>
      <JobsFilterChips query={query} geo={geo} onRemove={patch => startNavigation(buildFilterCommitUrl(routeKey, patch), null, null)}>
        <JobsProfileFilterChips query={query} languages={languages} onRemove={patch => startNavigation(buildFilterCommitUrl(routeKey, patch), null, null)} />
        <JobsSalaryFilterChip query={query} onRemove={patch => startNavigation(buildFilterCommitUrl(routeKey, patch), null, null)} />
      </JobsFilterChips>
      {geo.loaders}
      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <div className="hidden w-full shrink-0 md:sticky md:top-24 md:block md:w-60">
          <form data-nav-intent="filters" onSubmit={handleOwnedSubmit} aria-label="Filtros">
            <Card>
              <CardHeader className="border-b"><CardTitle><h2>Filtros</h2></CardTitle></CardHeader>
              <CardContent>
                {filterFields("desktop-")}
              </CardContent>
              <CardFooter className="flex-col items-stretch gap-2">
                <Button type="submit" className="min-h-10">Aplicar filtros</Button>
                <Link href="/vacantes" className={cn(buttonVariants({ variant: "ghost" }), "min-h-10")}>Limpiar filtros</Link>
              </CardFooter>
            </Card>
          </form>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">Vacantes disponibles</h2>
              {total && <span data-jobs-total className="text-sm tabular-nums text-muted-foreground">{jobsTotalLabel(total)}</span>}
            </div>
            <SheetTrigger render={<Button variant="outline" className="h-11 md:hidden">Filtros{activeCount ? ` (${activeCount})` : ""}</Button>} />
          </div>
          {/* Only a response that carries `total` comes from a backend that sorts; without it the sort control would offer orders the listing cannot apply. */}
          {total !== undefined && total.count > 0 && <ToggleGroup variant="segmented" aria-label="Ordenar vacantes" className="h-11! max-sm:grid max-sm:w-full max-sm:grid-cols-3" value={[jobsSortOf(query)]} onValueChange={(values: string[]) => { const sort = values[0] as JobsSort | undefined; if (sort) startNavigation(buildFilterCommitUrl(routeKey, { sort }), null, null); }}>
            {JOBS_SORTS.map(sort => <ToggleGroupItem key={sort} value={sort} className="max-sm:px-2">{SORT_LABELS[sort]}</ToggleGroupItem>)}
          </ToggleGroup>}
          {excludesLegacy && <p role="note" className="flex items-start gap-2 text-sm text-muted-foreground"><InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />Algunas vacantes del catálogo anterior no tienen este dato y no aparecen con este filtro.</p>}
          <div data-jobs-results aria-busy={pending ? true : undefined} className="relative min-w-0">
            <div className={cn("flex min-w-0 flex-col gap-2 transition-opacity motion-reduce:transition-none", replacingResults && "opacity-50")}><JobsNavigationContext.Provider value={navigation}>{children}</JobsNavigationContext.Provider></div>
            {/* Sticky so a long list still shows it mid-viewport; never blocks the results.
                Page links show their own spinner instead (JobsResults). */}
            {replacingResults && <div data-jobs-results-pending className="pointer-events-none absolute inset-0 flex items-start justify-center">
              <div className="sticky top-1/2 mt-16 rounded-full bg-card p-3 shadow-sm ring-1 ring-foreground/5 dark:ring-foreground/10">
                <Spinner aria-hidden="true" className="size-6 text-muted-foreground" />
              </div>
            </div>}
          </div>
        </div>
      </div>
      <SheetContent side="right" showCloseButton={false} className="gap-0">
        <SheetHeader className="border-b"><FilterIcon aria-hidden="true" /><SheetTitle>Filtrar vacantes</SheetTitle><SheetDescription>Elige dónde y cómo quieres trabajar.</SheetDescription></SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-6">
          <form id="mobile-job-filters" data-nav-intent="mobile-filters" onSubmit={handleOwnedSubmit} className="flex flex-col gap-4">{filterFields("mobile-")}</form>
        </div>
        <SheetFooter className="border-t">
          <p role="status" className="text-sm text-muted-foreground">{draftCount === 1 ? "1 valor seleccionado" : `${draftCount} valores seleccionados`}. Aplica los filtros para consultar los resultados.</p>
          <Button type="submit" form="mobile-job-filters" className="min-h-10">Aplicar filtros</Button>
          <Link href="/vacantes" className={cn(buttonVariants({ variant: "ghost" }), "min-h-10")}>Limpiar filtros</Link>
          <SheetClose render={<Button variant="outline" className="h-11 w-full">Cerrar filtros</Button>} />
        </SheetFooter>
      </SheetContent>
    </Sheet>
  </div>;
}

function ComposedSearchField({ icon: Icon, id, label, name, defaultValue, placeholder }: { icon: typeof SearchIcon; id: string; label: string; name: "q"; defaultValue: string; placeholder: string }) {
  return <Field className="min-w-0 flex-1" data-jobs-composed-field>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <InputGroup className="min-h-10"><InputGroupInput id={id} name={name} defaultValue={defaultValue} placeholder={placeholder} className="min-h-10" /><InputGroupAddon><Icon aria-hidden="true" /></InputGroupAddon></InputGroup>
  </Field>;
}

const SORT_LABELS: Record<JobsSort, string> = { recent: "Recientes", salary_desc: "Mayor salario", salary_asc: "Menor salario" };

/** «137 vacantes», «1 vacante»; a capped count reads «1000+ vacantes». */
export function jobsTotalLabel(total: PublicJobsTotal): string {
  if (total.capped) return `${total.count}+ vacantes`;
  return total.count === 1 ? "1 vacante" : `${total.count} vacantes`;
}

/** Quick chips are the modality only; the schedule («Jornada») lives in the filter panel. */
const QUICK_FILTERS = [
  { label: "Todas", patch: { ...CLEAR_SALARY_FILTER, ...CLEAR_PROFILE_FILTERS, q: "", state: [], municipality: [], applicant_country: "", work_mode: [], work_schedule: "", contract_type: "", professional_area: "" }, isActive: (query: JobsQuery) => Object.keys(query).every(key => key === "sort" || PAGE_KEYS.includes(key)) },
  { label: "Presencial", patch: { work_mode: "onsite" }, isActive: (query: JobsQuery) => selectedValues(query.work_mode).includes("onsite") },
  { label: "Híbrido", patch: { work_mode: "hybrid" }, isActive: (query: JobsQuery) => selectedValues(query.work_mode).includes("hybrid") },
  { label: "Remoto", patch: { work_mode: "remote" }, isActive: (query: JobsQuery) => selectedValues(query.work_mode).includes("remote") },
] satisfies { label: string; patch: JobsFilterPatch; isActive: (query: JobsQuery) => boolean }[];

const FILTERS = [
  { key: "work_schedule", label: "Jornada", options: WORK_SCHEDULE_OPTIONS },
  { key: "contract_type", label: "Tipo de contrato", options: CONTRACT_TYPE_OPTIONS },
  { key: "professional_area", label: "Área profesional", options: PROFESSIONAL_AREA_OPTIONS },
] as const;

function FilterFields({ idPrefix, query, onChange }: { idPrefix: string; query: JobsQuery; onChange: (patch: JobsFilterPatch) => void }) {
  return <>
    {FILTERS.map(({ key, label, options }) => {
      const items = [{ value: null, label: "Todas las opciones" }, ...options];
      return <Field key={key}>
        <FieldLabel htmlFor={`${idPrefix}${key}`}>{label}</FieldLabel>
        <Select name={key} value={query[key] || null} onValueChange={value => onChange({ [key]: value ?? "" })} items={items}>
          <SelectTrigger id={`${idPrefix}${key}`} className="min-h-10 w-full"><SelectValue placeholder="Todas las opciones" /></SelectTrigger>
          <SelectContent className="min-w-max"><SelectGroup>{items.map((item) => <SelectItem key={item.label} value={item.value} className="min-h-10">{item.label}</SelectItem>)}</SelectGroup></SelectContent>
        </Select>
      </Field>;
    })}
  </>;
}
