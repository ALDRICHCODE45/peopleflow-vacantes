"use client";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Download, SearchX, Table2, Waves, X } from "lucide-react";
import { DashboardPageContent } from "@/components/dashboard-page-content";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Mark } from "@/components/motion/mark";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { saveBlob } from "@/features/audit-log/download";
import { useContainerSize } from "@/features/process-templates/map/use-container-size";
import { together } from "@/lib/reads/together";
import { cn } from "@/lib/utils";
import { loadProcessAction, loadRecruitersAction, loadSummaryAction } from "../actions";
import { DetailHeading } from "../detail/detail-parts";
import { boardPath } from "../drilldown";
import { MetricsAccessGate } from "../metrics-page";
import { MetricsFailureCard } from "../metrics-workspace";
import { momentLabel, plural } from "../model";
import { mexicoToday, periodLabel } from "../period";
import { PeriodControl } from "../recruiter-detail/period-control";
import { SectionHelp } from "../section";
import { effectivePeriod, PROCESS_KIND_LABEL } from "../url-state";
import { useMetricsUrl } from "../use-metrics-url";
import { useSection } from "../use-section";
import { ColumnDetail, type HrefOf } from "./column-detail";
import { csvName, reportCsv } from "./csv";
import { EveryProcess } from "./every-process";
import type { ProcessColumn, ProcessReport, ShownReport } from "./model";
import styles from "./process.module.css";
import { ProcessFilters } from "./process-filters";
import { ProcessTable } from "./process-table";
import { EVERY_PROCESS, filtersOnly, parseProcess, peopleHref, processHref, serializeProcess, type PeopleState, type ProcessState } from "./query";
import { River } from "./river";
import { headline, underHeadline } from "./words";

/** Narrower than this the river falls instead of crossing the page. */
const DOWN_BELOW = 760;
/** Nobody chose: the column where people stop, or else the one with more people waiting too long, or the first one. */
const firstToOpen = ({ columns, total }: ProcessReport): ProcessColumn | undefined =>
  columns.find(({ key }) => key === total.slowest?.key) ?? columns.reduce<ProcessColumn | undefined>((most, column) => column.stalled > (most?.stalled ?? 0) ? column : most, undefined) ?? columns[0];

/** `/empresa/metricas/proceso`: the company's own process as a river, with its own names. The role gate of Métricas goes first. */
export function ProcessPage() {
  return <MetricsAccessGate label="Cargando tu proceso"><ProcessWorkspace /></MetricsAccessGate>;
}

function ProcessWorkspace() {
  const { search, write } = useMetricsUrl();
  const [today] = useState(mexicoToday);
  const state = useMemo(() => parseProcess(new URLSearchParams(search)), [search]);
  const filters = filtersOnly(state);
  const shown = useSection(() => together(loadProcessAction, filters), filters, serializeProcess(filters).toString());
  // What can be chosen depends on the period alone: choosing a client never hides the others.
  const period = effectivePeriod(filters, today), only = { from: period.from, to: period.to }, asked = `${only.from}:${only.to}`;
  const team = useSection(input => together(loadRecruitersAction, input), only, asked), summary = useSection(input => together(loadSummaryAction, input), only, asked);
  const go = (patch: Partial<ProcessState>, mode: "push" | "replace" = "push") => write(serializeProcess({ ...state, ...patch }), mode);

  const data = shown.status === "failed" ? null : shown.data;
  const template = state.template ?? data?.template, every = template === EVERY_PROCESS;
  const freshness = [data && `Actualizado ${momentLabel(data.report.as_of)}`, periodLabel(period), data && !shown.stale && plural(data.report.total.vacancies, "vacante", "vacantes")].filter(Boolean).join(" · ");

  return <DashboardPageContent width="screen-2xl" className={cn("min-w-0 gap-5", styles.report)}>
    <div className="relative"><DetailHeading back={{ href: boardPath(filters), label: "Métricas" }} crumb="Tu proceso" title={every ? "Todos tus procesos" : "Tu proceso, columna por columna"} freshness={freshness}
      actions={<div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto">
        <PeriodControl compact className="max-md:w-full" period={period} today={today} onChange={next => go({ ...next, vacancy_id: undefined })} />
        {data && data.report.columns.length > 0 && <Button type="button" variant="outline" className="min-h-10 gap-2 px-4 @max-2xl/main:absolute @max-2xl/main:top-0 @max-2xl/main:right-0 @max-2xl/main:size-10 @max-2xl/main:p-0" disabled={shown.stale}
          onClick={() => saveBlob(new Blob([reportCsv(data.report)], { type: "text/csv;charset=utf-8" }), csvName(data.report.period))}><Download aria-hidden="true" /><span className="@max-2xl/main:sr-only">Descargar</span></Button>}
      </div>} /></div>
    <div className="flex min-w-0 flex-col gap-2.5">
      <ProcessFilters filters={filters} template={template} choices={data?.report.choices} recruiters={team.data ?? []} requesters={(summary.data?.by_requester ?? []).flatMap(({ requester }) => requester ? [requester] : [])}
        onChange={patch => go({ ...patch, ...("template" in patch ? { column: undefined } : {}) })} />
      {filters.process_kind && <span className="inline-flex h-8 items-center self-start rounded-full border bg-card pr-1 pl-3 text-sm">{`Solo ${PROCESS_KIND_LABEL[filters.process_kind].toLowerCase()}`}
        <Button type="button" variant="ghost" size="icon" className="size-7 rounded-full text-muted-foreground" aria-label="Contar todas las vacantes, también los reemplazos" onClick={() => go({ process_kind: undefined })}><X aria-hidden="true" /></Button></span>}
    </div>
    {shown.status === "failed" && shown.failure ? <MetricsFailureCard failure={shown.failure} subject="tu proceso" onRetry={shown.retry} onReset={() => write(new URLSearchParams())} />
      : !data ? <ProcessSkeleton />
        : <div aria-busy={shown.stale || undefined} className={cn("flex min-w-0 flex-col gap-5 transition-opacity motion-reduce:transition-none", shown.stale && "opacity-60")}>
          <Shown data={data} state={{ ...state, template: data.template }} go={go} />
        </div>}
  </DashboardPageContent>;
}

function Shown({ data: { report, template }, state, go }: { data: ShownReport; state: ProcessState; go: (patch: Partial<ProcessState>, mode?: "push" | "replace") => void }) {
  const href: HrefOf = (column, what) => peopleHref({ ...state, column: column.key, ...(what ? { what } : {}) });
  if (report.columns.length === 0) {
    const narrowed = state.vacancy_id || state.recruiter_id || state.requester_kind || state.requester_id || state.process_kind, elsewhere = template !== EVERY_PROCESS && report.choices.processes.length > 0;
    return <Card className="p-6"><SectionEmpty icon={SearchX} tone="empty" headingLevel={3} title={narrowed ? "Este proceso no tiene vacantes con esos filtros" : "Todavía no hay vacantes publicadas"}
      description={narrowed ? "Quita un filtro o mira los otros procesos." : "En cuanto publiques una, aquí vas a ver a tu gente pasar por sus columnas."}
      {...(elsewhere ? { primaryAction: { label: "Ver todos tus procesos", onClick: () => go({ template: EVERY_PROCESS, column: undefined }) } } : narrowed ? { primaryAction: { label: "Quitar los filtros", onClick: () => go({ vacancy_id: undefined, recruiter_id: undefined, requester_kind: undefined, requester_id: undefined, process_kind: undefined }) } } : {})} /></Card>;
  }
  if (template === EVERY_PROCESS) return <EveryProcess report={report} href={href} processHref={one => processHref({ ...state, template: one, vacancy_id: state.vacancy_id, column: undefined })} />;
  return <OneProcess report={report} state={state} href={href} go={go} />;
}

function OneProcess({ report, state, href, go }: { report: ProcessReport; state: ProcessState; href: HrefOf; go: (patch: Partial<ProcessState>, mode?: "push" | "replace") => void }) {
  const frame = useRef<HTMLDivElement>(null), { width } = useContainerSize(frame);
  const down = width > 0 && width < DOWN_BELOW, table = state.view === "table" && !down;
  const { columns, total } = report;
  const chosen = columns.find(({ key }) => key === state.column) ?? (down ? undefined : firstToOpen(report));
  const said = headline(report);
  const next = chosen && columns[columns.indexOf(chosen) + 1]?.name;
  const detail = (bare: boolean) => chosen && <ColumnDetail key={chosen.key} column={chosen} next={next} vacancies={total.vacancies} bare={bare} state={{ ...state, column: chosen.key } satisfies PeopleState} />;
  return <div ref={frame} className="flex min-w-0 flex-col gap-4">
    {/* Until its size is known nothing is drawn: a phone would see the wide river for an instant. */}
    {width > 0 && <>
      <Card className="gap-0 overflow-hidden p-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 pt-5 pb-1 max-md:px-[18px]">
          <div className="min-w-64 flex-1">
            <p className="text-lg leading-snug font-medium tracking-tight text-pretty md:text-[19px]">{said.before}{said.strong && <b className="font-semibold text-(--hot)">{said.strong}</b>}{said.after}</p>
            <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{underHeadline(total)}</p>
          </div>
          <div className="flex items-center gap-2 max-md:-ml-2.5"><SectionHelp title="Cómo se calcula tu proceso" section="tu proceso" body={<Help />} />
            {!down && <div role="group" aria-label="Cómo verlo" className="relative flex rounded-xl border bg-card p-0.5"><Mark className="rounded-lg bg-primary/10" />
              <View on={!table} icon={<Waves aria-hidden="true" />} onClick={() => go({ view: undefined }, "replace")}>Recorrido</View><View on={table} icon={<Table2 aria-hidden="true" />} onClick={() => go({ view: "table" }, "replace")}>Tabla</View>
            </div>}</div>
        </div>
        {table ? <ProcessTable report={report} href={href} />
          : <River columns={columns} picked={chosen?.key} down={down} onPick={key => go({ column: down && key === chosen?.key ? undefined : key }, "replace")} opened={down ? detail(true) : undefined} />}
      </Card>
      {!table && !down && chosen && <Card className="gap-0 p-0">{detail(false)}</Card>}
    </>}
  </div>;
}
function View({ on, icon, onClick, children }: { on: boolean; icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return <Button type="button" variant="ghost" aria-pressed={on} onClick={onClick} className={cn("min-h-9 gap-1.5 rounded-lg px-3 text-muted-foreground", on && "bg-primary/10 font-semibold text-primary-text hover:bg-primary/15 hover:text-primary-text")}>{icon}{children}</Button>;
}

/** Rule 7: what each figure counts, only when somebody asks. */
function Help() {
  const items: [string, string][] = [
    ["Llegaron", "Cada persona cuenta una vez por columna y vacante, con la última vez que llegó en el periodo."],
    ["Siguieron, volvieron o salieron", "Qué pasó después: siguió a cualquier columna de más adelante, regresó a una anterior o salió del proceso. Con las que siguen ahí suman las que llegaron."],
    ["Tardan", "Los días hábiles que pasa ahí la mitad de la gente que ya se fue de la columna. Se pone naranja cuando pasa de tu límite."],
    ["Están hoy y detenidas", "Es la foto de hoy de las vacantes abiertas; no depende del periodo. Detenida es quien ya lleva ahí los días de tu límite, o más."],
    ["Lo que pusiste a trabajar", "Cada entrevista, evaluación, visto bueno y automatización cuenta todas las veces que pasó, también si la misma persona regresó."],
    ["Columnas que cambiaste", "Si renombraste una, aquí aparece con su nombre nuevo. Si quitaste una y alguien llegó a ella en el periodo, aparece como «ya no está»."],
  ];
  return <dl className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto">{items.map(([term, text]) => <div key={term} className="flex flex-col gap-0.5"><dt className="font-medium text-foreground">{term}</dt><dd>{text}</dd></div>)}</dl>;
}

/** Rule 15: it has the shape of what is coming. */
function ProcessSkeleton() {
  return <div role="status" aria-label="Cargando tu proceso" className="flex flex-col gap-4">
    <Card aria-hidden="true" className="gap-6 p-6"><div className="grid gap-2"><Skeleton className="h-6 w-full max-w-xl" /><Skeleton className="h-4 w-full max-w-md" /></div>
      <div className="grid grid-cols-3 gap-6 md:grid-cols-6">{[0, 1, 2, 3, 4, 5].map(index => <div key={index} className={cn("grid justify-items-center gap-6", index > 2 && "max-md:hidden")}><Skeleton className="h-7 w-14" /><Skeleton className="size-[50px] rounded-[17px]" /><Skeleton className="h-4 w-20" /><Skeleton className="h-9 w-16" /></div>)}</div></Card>
    <Card aria-hidden="true" className="grid gap-3.5 p-6 md:grid-cols-3">{[0, 1, 2].map(index => <Skeleton key={index} className="h-60 rounded-[20px]" />)}</Card>
  </div>;
}
