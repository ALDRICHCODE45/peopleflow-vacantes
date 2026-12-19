import Link from "next/link";
import { Briefcase, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, FileTextIcon, SearchXIcon, type LucideIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { StateCard } from "@/components/feedback/state-card";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type { listJobs } from "../api/listJobs";
import { buildJobsUrl, PAGE_KEYS, parseJobsQuery, selectedValues, type JobsQuery } from "../url";
import { CONTRACT_TYPE_OPTIONS, PROFESSIONAL_AREA_OPTIONS, SENIORITY_OPTIONS, WORK_MODE_OPTIONS, WORK_SCHEDULE_OPTIONS } from "../drafts/ui/draft-labels";
import { jobsFirstPageQuery, jobsPageNumber, jobsPageUrl, jobsPagination, type JobsPaginationView } from "../pagination";
import { CLEAR_ALL_FILTERS } from "./jobs-filter-groups";
import { JobsLoadError } from "./jobs-load-error";
import { JobsPagePosition, JobsPageResetNotice } from "./JobsPagePosition";
import { JobsPerPageSelect } from "./JobsPerPageSelect";
import { VacancyCard } from "./VacancyCard";
import { MARKETING_SITE_URL } from "@/lib/marketing-site";
import { TALENT_UPLOAD_URL } from "@/lib/talent-site";
import { VacancyPermissionsProvider } from "@/features/employer-vacancies/vacancy-permissions";

type ListJobsResult = Awaited<ReturnType<typeof listJobs>>;

/** Notices the page can attach to the results; `invalid-page`: a page link the backend rejected was answered with page 1. */
export type JobsResultsNotice = "invalid-page";
export const INVALID_PAGE_NOTICE = "Ese enlace de resultados ya no era válido; te mostramos la primera página.";

export function JobsResults({ result, query, notice }: { result: ListJobsResult; query: JobsQuery; notice?: JobsResultsNotice }) {
  const content = <JobsResultsContent result={result} query={query} />;
  if (!notice) return content;
  return <><JobsPageResetNotice href={buildJobsUrl(query)} text={INVALID_PAGE_NOTICE} />{content}</>;
}

function JobsResultsContent({ result, query }: { result: ListJobsResult; query: JobsQuery }) {
  if (!result.ok && result.error.kind === "status" && result.error.status === 400 && result.envelope) {
    const invalidFilter = result.envelope.code === "invalid_filter" || !PAGE_KEYS.some(key => query[key as keyof JobsQuery] !== undefined);
    return <StateCard role="alert" icon={SearchXIcon} tone="error"
      title={invalidFilter ? "No se pudieron aplicar los filtros" : "No se pudo continuar la búsqueda"}
      description={invalidFilter ? "Uno o más filtros ya no son válidos. Quítalos para volver a consultar las vacantes." : "Este enlace de resultados ya no es válido. Vuelve al inicio de la búsqueda conservando tus filtros."}
      primaryAction={{ href: invalidFilter ? "/vacantes" : buildJobsUrl(jobsFirstPageQuery(query)), label: invalidFilter ? "Quitar filtros" : "Volver al inicio de la búsqueda" }} />;
  }
  if (!result.ok) return <JobsLoadError />;
  if (result.data.items.length === 0) {
    // Past the end without a total to find the last page (with one, the page redirects there).
    if (jobsPageNumber(query) > 1) return <StateCard icon={SearchXIcon} tone="empty" title="No hay más vacantes en esta búsqueda"
      description="Vuelve al inicio de la búsqueda conservando tus filtros."
      primaryAction={{ href: jobsPageUrl(query, 1), label: "Volver al inicio de la búsqueda" }} />;
    // Use the same normalization as the public URL: whitespace, empty arrays and
    // salary units without an amount are not active filters.
    const active = parseJobsQuery(buildJobsUrl(query).split("?")[1] ?? "");
    const dimensions = [
      { key: "work_mode", subject: "la modalidad", options: WORK_MODE_OPTIONS },
      { key: "work_schedule", subject: "la jornada", options: WORK_SCHEDULE_OPTIONS },
      { key: "contract_type", subject: "el tipo de contrato", options: CONTRACT_TYPE_OPTIONS },
      { key: "professional_area", subject: "el área", options: PROFESSIONAL_AREA_OPTIONS },
      { key: "seniority", subject: "el nivel", options: SENIORITY_OPTIONS },
      // Geographic/language names require catalogs not available in this server
      // component. Name those active filters without exposing opaque codes.
      { key: "state", subject: "el filtro de estado" },
      { key: "municipality", subject: "el filtro de municipio" },
      { key: "applicant_country", subject: "el filtro de país de residencia" },
      { key: "language", subject: "el filtro de idiomas" },
      { key: "years_of_experience", subject: "el filtro de experiencia" },
      { key: "education_level", subject: "el filtro de estudios" },
      { key: "salary_min", subject: "el filtro de salario mínimo" },
      { key: "salary_max", subject: "el filtro de salario máximo" },
    ] as const;
    const filters = dimensions.flatMap(dimension => {
      const values = selectedValues(active[dimension.key]);
      if (!values.length) return [];
      const labels = "options" in dimension ? values.map(value => dimension.options.find(option => option.value === value)?.label).filter(Boolean) : [];
      return [`${dimension.subject}${labels.length ? ` ${labels.map(label => `«${label}»`).join(", ")}` : ""}`];
    }).join(" y ");
    if (!active.q && !filters) return <>
      <StateCard icon={Briefcase} tone="empty" title="Todavía no hay vacantes publicadas" className="max-md:hidden"
        description="Las oportunidades aparecerán aquí cuando las empresas las publiquen. No hay ninguna disponible por ahora; puedes volver al inicio de PeopleFlow."
        primaryAction={{ href: MARKETING_SITE_URL, label: "Ir al inicio" }}
        // S6 / L14 Q3: without vacancies today, leave the CV in Talento PeopleFlow (no account) to be contacted later.
        secondaryAction={{ href: TALENT_UPLOAD_URL, label: "Deja tu CV" }} />
      <PhoneEmptyCatalog />
    </>;
    const description = `${active.q ? `No encontramos vacantes para «${active.q}»${filters ? ` con ${filters}` : ""}` : `No hay vacantes que coincidan con ${filters}`}. Limpia los filtros para consultar el catálogo.`;
    // S11 (artboard 01 frame e): «Limpiar filtros» keeps the search and, like «Limpiar todo» in the applied row, clears every
    // filter but never the order or the page size. With only a search there is no filter to clear: the full catalog.
    const clearFilters = filters ? buildJobsUrl({ ...active, ...CLEAR_ALL_FILTERS }) : "/vacantes";
    // S11 phones: 44 px actions and «Deja tu CV» after «Limpiar filtros»; from 768 px up the second action never shows.
    return <StateCard icon={SearchXIcon} tone="empty" title="Sin resultados" description={description}
      className="max-md:[&_[data-slot=button]]:min-h-11 md:[&_[data-slot=empty-content]_a:nth-of-type(2)]:hidden"
      primaryAction={{ href: clearFilters, label: "Limpiar filtros" }} secondaryAction={{ href: TALENT_UPLOAD_URL, label: "Deja tu CV" }} />;
  }
  const pagination = jobsPagination({ query, itemCount: result.data.items.length, nextCursor: result.data.next_cursor, total: result.data.total });
  return <>
    {/* Keyed by the URL: the island stays mounted across navigations, so the line remounts (and may take focus) per page. */}
    {pagination.pageCount > 1 && <JobsPagePosition key={buildJobsUrl(query)}>{pagination.rangeLabel ? `${pagination.pageLabel} · ${pagination.rangeLabel}` : pagination.pageLabel}</JobsPagePosition>}
    {/* S3: one permissions read per page for a recruiter; the cards it can manage show «Editar». */}
    <VacancyPermissionsProvider jobs={result.data.items.flatMap(job => "source" in job ? [{ id: job.id, source: job.source }] : [])}>
      <ul aria-label="Listado de vacantes" className="flex flex-col gap-4">{result.data.items.map((job) => <VacancyCard key={job.id} job={job} />)}</ul>
    </VacancyPermissionsProvider>
    {/* Always shown with results, like any table pager: a single page shows page 1 with every arrow disabled. */}
    <JobsPagination view={pagination} />
  </>;
}

/**
 * S11 empty catalog below 768 px (artboard design/board-mobile/01 frame d): a one-line title, one support line and two
 * 44 px actions, «Deja tu CV» first (the only thing a visitor can do today) and «Ir al inicio». No alerts: the product has
 * none.
 */
function PhoneEmptyCatalog() {
  return <section data-phone-state="" aria-labelledby="jobs-empty-phone" className="flex flex-col items-center gap-3 rounded-3xl bg-card px-5 py-7 text-center shadow-sm ring-1 ring-foreground/5 md:hidden dark:ring-foreground/10">
    <span aria-hidden="true" className="grid size-10 place-items-center rounded-2xl bg-muted text-foreground"><Briefcase className="size-5" /></span>
    <h2 id="jobs-empty-phone" className="font-heading text-xl font-semibold tracking-tight text-balance">Aún no hay vacantes</h2>
    <p className="max-w-80 text-sm leading-relaxed text-muted-foreground">Deja tu CV sin registrarte y podrán contactarte cuando aparezca una vacante para tu perfil.</p>
    <div className="mt-1 flex w-full flex-col gap-2">
      <Link href={TALENT_UPLOAD_URL} className={cn(buttonVariants(), "min-h-11 w-full")}><FileTextIcon aria-hidden="true" data-icon="inline-start" />Deja tu CV</Link>
      <Link href={MARKETING_SITE_URL} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 w-full")}>Ir al inicio</Link>
    </div>
  </section>;
}

const pageSpinner = <Spinner aria-hidden="true" className="hidden group-aria-busy/page:block" />;
// 44 px targets on phones, the tables' compact size from sm up.
const arrowSize = "size-11 sm:size-9";

/** One arrow: a real link when the direction applies, a disabled button (never a link) when it does not. */
function PageArrow({ href, label, icon: Icon, rel }: { href: string | null; label: string; icon: LucideIcon; rel?: "prev" | "next" }) {
  if (!href) return <Button variant="outline" size="icon" disabled aria-label={label} className={arrowSize}><Icon aria-hidden="true" /></Button>;
  return <Link href={href} rel={rel} aria-label={label} data-jobs-page-link="true" className={cn(buttonVariants({ variant: "outline", size: "icon" }), "group/page", arrowSize)}>
    {pageSpinner}<Icon aria-hidden="true" className="group-aria-busy/page:hidden" />
  </Link>;
}

/**
 * Classic numbered pager (the tables' controls: «Mostrando a–b de N», page
 * size, first/previous/next/last arrows) with the page numbers between the
 * arrows. Every page is a real, server-rendered link the island intercepts
 * for focus and scroll. Phones show «Página X de Y» instead of the numbers.
 */
function JobsPagination({ view }: { view: JobsPaginationView }) {
  return <nav aria-label="Paginación de vacantes" className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:justify-start">
      {view.rangeLabel && <span className="text-sm tabular-nums text-muted-foreground">{view.rangeLabel}</span>}
      <JobsPerPageSelect value={view.pageSize} sizes={view.sizes} />
    </div>
    <div className="flex items-center justify-between gap-1 sm:justify-end">
      <div className="flex items-center gap-1">
        <PageArrow href={view.firstHref} label="Primera página" icon={ChevronsLeft} />
        <PageArrow href={view.previousHref} label="Página anterior" icon={ChevronLeft} rel="prev" />
      </div>
      <span className="text-sm font-medium tabular-nums text-foreground sm:hidden">{view.pageLabel}</span>
      <ul aria-label="Páginas" className="hidden items-center gap-1 sm:flex">
        {view.items.map(item => "gap" in item
          ? <li key={item.key} className="flex h-9 min-w-9 items-center justify-center text-sm text-muted-foreground">…</li>
          : <li key={item.page}>
            <Link href={item.href} aria-label={`Página ${item.page}`} aria-current={item.current ? "page" : undefined} data-jobs-page-link="true"
              className={cn(buttonVariants({ variant: item.current ? "default" : "ghost" }), "group/page h-9 min-w-9 px-2 tabular-nums")}>
              <span className="group-aria-busy/page:hidden">{item.page}</span>{pageSpinner}
            </Link>
          </li>)}
      </ul>
      <div className="flex items-center gap-1">
        <PageArrow href={view.nextHref} label="Página siguiente" icon={ChevronRight} rel="next" />
        <PageArrow href={view.lastHref} label="Última página" icon={ChevronsRight} />
      </div>
    </div>
  </nav>;
}
