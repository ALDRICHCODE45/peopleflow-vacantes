"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Briefcase, ChevronRight, Users } from "lucide-react";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { fullest } from "../choice";
import { drilldownHref, type Drilldown } from "../drilldown";
import { Figure } from "../figure";
import { formatMedian, number, personName, plural, requesterLabel, type PipelineSection as PipelineSectionData } from "../model";
import { CHART_ACCENT } from "../palette";
import { processHref } from "../process/query";
import { VacancyWithKind } from "../process-kind";
import { MetricsSection } from "../section";
import type { SectionProps } from "./types";

type Href = (target: Drilldown, count: number) => string | null;
type ColumnFigure = PipelineSectionData["columns"][number];
/** Past these, the columns with fewer people wait behind a button. */
const MOST_COLUMNS = 10;
type TopVacancy = PipelineSectionData["top_vacancies"][number];

/** «Ver el 1 candidato» / «Ver los 48 candidatos»: the accessible name of a drillable figure (rule 16). */
const see = (count: number, singular: string, pluralForm: string, tail = "") => `Ver ${count === 1 ? `el 1 ${singular}` : `los ${number.format(count)} ${pluralForm}`}${tail}`;
/** The stage kinds of a top vacancy's «en proceso» (§4.4 with DD2): active, neither new nor placement, as in the figure. */
const IN_PROCESS_KINDS = "screening,screening_ok,in_process,custom,retired";
const COLUMN_BAR = "color-mix(in oklab, var(--primary) 28%, var(--pf-tint-base))";
// The names are the company's own, up to 40 characters: they take a second line before being cut.
const COLUMN_GRID = "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)_72px_128px_112px]";

/** Rule 7: «foto de hoy» and the stalled threshold are explanations, so they live in the popover. */
function help(threshold: number | undefined) {
  const items: [string, string][] = [
    ["Foto de hoy", "Foto de hoy; no depende del periodo. Cuenta a los candidatos activos de las vacantes abiertas (publicadas, sin cerrar), por la columna en la que están, con los nombres que tú pusiste. Las que se llaman igual en varias vacantes se suman; los descartados no cuentan."],
    ["Llevan ahí", "Mediana de días hábiles desde que la persona entró a su columna actual."],
    ["Detenidos", threshold === undefined ? "Personas que llevan más tiempo del debido en la misma columna. Placement no cuenta."
      : `Detenido = ${plural(threshold, "día hábil", "días hábiles")} o más en la columna, o el tiempo máximo que diga su columna. Placement no cuenta.`],
    ["Vacantes con más candidatos", "Las vacantes abiertas con más candidatos en proceso: activos fuera de Nuevos y Placement."],
  ];
  return <dl className="flex flex-col gap-3">
    {items.map(([term, text]) => <div key={term} className="flex flex-col gap-1"><dt className="font-medium text-foreground">{term}</dt><dd>{text}</dd></div>)}
  </dl>;
}

/** Card frame of artboard 07: one job per card, `p-6`, title 15/600 with at most one muted scope line. */
function PipelineCard({ title, caption, className, children }: { title: string; caption?: ReactNode; className: string; children: ReactNode }) {
  return <Card className={cn("gap-4 p-6", className)}>
    <div className="flex flex-col gap-1">
      <h3 className="text-[15px] leading-[22px] font-semibold">{title}</h3>
      {caption && <p className="text-xs text-muted-foreground">{caption}</p>}
    </div>
    {children}
  </Card>;
}

/** «Tu proceso» (`design/process-report/06`, before «Pipeline por etapa»): today's candidates by the columns of the company, and the open vacancies with most of them. */
export function PipelineSection({ state, filters, period }: SectionProps<PipelineSectionData>) {
  const href: Href = (target, count) => drilldownHref(target, { ...filters, ...period }, { count });
  return <MetricsSection title="Tu proceso" subject="tu proceso" state={state} helpFirst
    actions={<Link href={processHref({ ...filters, ...period })} className="inline-flex min-h-10 items-center gap-0.5 rounded-lg px-2 text-sm font-semibold text-primary-text outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">Ver el recorrido completo<ChevronRight aria-hidden="true" className="size-4" /></Link>}
    help={{ title: "Cómo se calcula tu proceso", body: help(state.data?.stalled_threshold_business_days) }}
    skeleton={<PipelineSkeleton />}>
    {data => <div className="grid gap-6 xl:grid-cols-12">
      <Columns columns={data.columns} href={href} />
      <TopVacancies vacancies={data.top_vacancies} href={href} />
    </div>}
  </MetricsSection>;
}

function Columns({ columns, href }: { columns: ColumnFigure[]; href: Href }) {
  const [whole, setWhole] = useState(false);
  const total = columns.reduce((sum, column) => sum + column.candidates, 0);
  const max = Math.max(0, ...columns.map(column => column.candidates));
  // Rule 8: one accent bar, the column holding the most stalled people.
  const hot = columns.reduce<ColumnFigure | null>((top, column) => column.stalled > (top?.stalled ?? 0) ? column : top, null);
  const { shown, hidden } = fullest(columns, MOST_COLUMNS), left = hidden.reduce((sum, column) => sum + column.candidates, 0);
  return <PipelineCard title="Candidatos por columna" className="xl:col-span-8"
    caption={total > 0 && <>Hoy · <Figure href={href({ kind: "candidates", params: {} }, total)} label={see(total, "candidato en vacantes abiertas", "candidatos en vacantes abiertas")}>{number.format(total)}</Figure> {total === 1 ? "candidato" : "candidatos"} en vacantes abiertas</>}>
    {total === 0 ? <SectionEmpty icon={Users} tone="empty" title="Sin candidatos en proceso" description="Aquí verás cuántas personas hay en cada columna de tus vacantes abiertas." />
      : <div>
        <div aria-hidden="true" className={cn(COLUMN_GRID, "pb-2 text-xs font-medium text-muted-foreground")}>
          <span>Columna</span><span className="hidden sm:block" /><span className="text-right">Candidatos</span><span className="hidden text-right sm:block">Llevan ahí</span><span className="text-right">Detenidos</span>
        </div>
        <ul className="flex flex-col divide-y">
          {(whole ? columns : shown).map(column => <ColumnRow key={column.name} column={column} max={max} hot={column === hot} href={href} />)}
        </ul>
        {hidden.length > 0 && <Button type="button" variant="ghost" aria-expanded={whole} className="mt-2 -ml-2 min-h-10 px-2 font-semibold text-primary-text" onClick={() => setWhole(last => !last)}>
          {whole ? "Ver solo las que tienen más gente" : `Ver otras ${number.format(hidden.length)} columnas · ${plural(left, "candidato", "candidatos")}`}</Button>}
      </div>}
  </PipelineCard>;
}

function ColumnRow({ column, max, hot, href }: { column: ColumnFigure; max: number; hot: boolean; href: Href }) {
  const { name } = column;
  const badge = "inline-flex h-[22px] items-center rounded-md border px-2 text-xs font-medium whitespace-nowrap";
  return <li className={cn(COLUMN_GRID, "min-h-14 py-2")}>
    <span className="leading-tight font-medium wrap-anywhere">{name}{column.kind === "retired" && <span className="block text-xs font-normal text-muted-foreground">Ya no está en el proceso</span>}</span>
    <span aria-hidden="true" className="hidden h-3 overflow-hidden rounded-full bg-muted sm:block">
      <span className="pf-fill block h-full rounded-full" style={{ width: `${max > 0 ? (column.candidates / max) * 100 : 0}%`, background: hot ? CHART_ACCENT : COLUMN_BAR }} />
    </span>
    <Figure href={href({ kind: "candidates", params: { column_name: name } }, column.candidates)} label={see(column.candidates, "candidato", "candidatos", ` en ${name}`)}
      className="text-right text-xl font-semibold tabular-nums">{number.format(column.candidates)}</Figure>
    <span className="hidden text-right text-sm text-muted-foreground tabular-nums sm:block">{formatMedian(column.median_business_days_in_stage)}</span>
    <span className="justify-self-end">
      {/* Stalled never counts in placement (§4.4). */}
      {column.kind === "placement" ? <span className="text-xs text-muted-foreground">No aplica</span>
        : column.stalled > 0
          ? <Figure href={href({ kind: "candidates", params: { column_name: name, stalled: "true" } }, column.stalled)} label={see(column.stalled, "candidato detenido", "candidatos detenidos", ` en ${name}`)}
            className={cn(badge, "border-status-danger/40 bg-status-danger/10 text-status-danger")}>{plural(column.stalled, "detenido", "detenidos")}</Figure>
          : <span className={cn(badge, "bg-muted text-muted-foreground")}>Al día</span>}
    </span>
  </li>;
}

function TopVacancies({ vacancies, href }: { vacancies: TopVacancy[]; href: Href }) {
  return <PipelineCard title="Vacantes con más candidatos" className="xl:col-span-4" caption={vacancies.length > 0 && plural(vacancies.length, "vacante abierta", "vacantes abiertas")}>
    {vacancies.length === 0 ? <SectionEmpty icon={Briefcase} tone="empty" title="Sin vacantes con candidatos en proceso" description="Aquí verás las vacantes abiertas con más candidatos activos." />
      : <ul className="flex flex-col divide-y">
        {vacancies.map(row => {
          const title = row.vacancy.title?.trim() || "Vacante sin título";
          const meta = [requesterLabel(row.requester), row.responsible ? personName(row.responsible) : "Sin responsable"].join(" · ");
          return <li key={row.vacancy.draft_id} className="flex min-h-14 items-center justify-between gap-4 py-2">
            <div className="flex min-w-0 flex-col">
              <VacancyWithKind kind={row.vacancy.kind} className="max-w-full">
                <span className={cn("min-w-0 truncate font-medium", !row.vacancy.title?.trim() && "text-muted-foreground")}>{title}</span>
              </VacancyWithKind>
              <span className="truncate text-xs text-muted-foreground">{meta}</span>
            </div>
            <span className="shrink-0 whitespace-nowrap tabular-nums">
              <Figure href={href({ kind: "candidates", params: { vacancy_id: row.vacancy.draft_id, stage_kind: IN_PROCESS_KINDS } }, row.in_process)}
                label={see(row.in_process, "candidato", "candidatos", ` en proceso de ${title}`)} className="font-semibold">{number.format(row.in_process)}</Figure>
              <span className="text-muted-foreground"> en proceso</span>
            </span>
          </li>;
        })}
      </ul>}
  </PipelineCard>;
}

/** Rule 15: the skeleton mirrors the two cards. */
function PipelineSkeleton() {
  return <div aria-hidden="true" className="grid gap-6 xl:grid-cols-12">
    <Card className="gap-4 p-6 xl:col-span-8">
      <div className="flex flex-col gap-2"><Skeleton className="h-5 w-40" /><Skeleton className="h-3 w-56" /></div>
      <div className="flex flex-col gap-4">{[0, 1, 2, 3, 4, 5].map(row => <Skeleton key={row} className="h-10 w-full" />)}</div>
    </Card>
    <Card className="gap-4 p-6 xl:col-span-4">
      <div className="flex flex-col gap-2"><Skeleton className="h-5 w-48" /><Skeleton className="h-3 w-28" /></div>
      <div className="flex flex-col gap-4">{[0, 1, 2, 3, 4].map(row => <Skeleton key={row} className="h-10 w-full" />)}</div>
    </Card>
  </div>;
}
