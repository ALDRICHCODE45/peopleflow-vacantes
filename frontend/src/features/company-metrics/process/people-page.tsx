"use client";
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { DashboardPageContent } from "@/components/dashboard-page-content";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Card } from "@/components/ui/card";
import { initials } from "@/lib/initials";
import { together } from "@/lib/reads/together";
import { cn } from "@/lib/utils";
import { loadProcessPeopleAction } from "../actions";
import { instantDay, type Column, type Table } from "../detail/detail-columns";
import { defaultOrder, DetailHeading, FacetSwitch, FilterChipList, Pager, RecordsSkeleton, RecordsTable, rowRange, useCursorPages, type FacetOption } from "../detail/detail-parts";
import { ExportCsvButton } from "../detail/export-button";
import { filterChips } from "../detail/titles";
import { MetricsAccessGate } from "../metrics-page";
import { MetricsFailureCard } from "../metrics-workspace";
import { momentLabel, number, requesterLabel } from "../model";
import { mexicoToday, periodLabel } from "../period";
import { VacancyWithKind } from "../process-kind";
import { effectivePeriod } from "../url-state";
import { useMetricsUrl } from "../use-metrics-url";
import { WHATS, type PeoplePage, type PersonRow, type What } from "./model";
import styles from "./process.module.css";
import { parsePeople, PEOPLE_SORTS, processHref, serializePeople, type PeopleState } from "./query";
import { days, people, reasonLabel, WHAT_LABEL } from "./words";

type Role = "owner" | "stakeholder";
const FATE: Record<PersonRow["outcome"], { label: string; tone: string }> = {
  moved_on: { label: "Siguió", tone: "text-status-success bg-status-success/10" }, moved_back: { label: "Volvió", tone: "text-primary-text bg-primary/10" }, left: { label: "Salió", tone: "text-status-danger bg-status-danger/10" },
  here: { label: "Sigue aquí", tone: "text-foreground bg-muted" }, ended: { label: "Cerró la vacante", tone: "text-foreground bg-muted" }, hired: { label: "Contratada", tone: "text-status-success bg-status-success/10" },
};
/** Where they went, why they left, or where they are inside the column. */
function afterwards({ outcome, to, reason, step, came_back }: PersonRow): string | null {
  if (outcome === "moved_on" || outcome === "moved_back") return to && `a ${to}`;
  if (outcome === "left") return reason && reasonLabel(reason);
  return [step, came_back && outcome === "here" && "regresó de más adelante"].filter(Boolean).join(" · ") || null;
}

const columns = (vacancy: (row: PersonRow) => ReactNode): Column<PersonRow>[] => [
  { id: "candidate", header: "Persona", sort: "candidate", cell: row => { const name = row.candidate.full_name.trim() || "Candidato sin nombre"; return <span className="inline-flex max-w-60 items-center gap-2.5 leading-tight font-semibold whitespace-normal"><span aria-hidden="true" className="grid size-[30px] shrink-0 place-items-center rounded-full bg-muted text-[11.5px]">{initials(name)}</span>{name}</span>; } },
  { id: "vacancy", header: "Vacante", sort: "title", cell: row => <span className="inline-flex max-w-64 flex-col leading-tight whitespace-normal">{vacancy(row)}<span className="text-[13px] text-muted-foreground">{requesterLabel(row.requester)}</span></span> },
  { id: "arrived", header: "Llegó", sort: "arrived_at", cell: row => instantDay(row.arrived_at) },
  { id: "left", header: "Se fue", cell: row => instantDay(row.left_at) },
  { id: "days", header: "Estuvo", sort: "business_days", numeric: true, cell: row => <span className={cn(row.too_long && "font-semibold text-(--hot)")}>{row.business_days === null ? "—" : row.business_days === 0 ? "Menos de un día" : days(row.business_days)}</span> },
  { id: "fate", header: "Qué pasó", cell: row => { const { label, tone } = FATE[row.outcome], more = afterwards(row); return <span className="inline-flex max-w-72 flex-wrap items-center gap-x-2 gap-y-1 py-1.5 whitespace-normal"><span className={cn("inline-flex h-[25px] items-center rounded-lg px-2 text-[13px] font-semibold", tone)}>{label}</span>{more && <span className="text-[13px] text-muted-foreground">{more}</span>}</span>; } },
];

/** `/empresa/metricas/proceso/personas`: who was in a column, how long and where they went. Each page read is recorded. */
export function ProcessPeoplePage() {
  return <MetricsAccessGate label="Cargando a las personas">{role => <PeopleWorkspace role={role} />}</MetricsAccessGate>;
}
function PeopleWorkspace({ role }: { role: Role }) {
  const { search, write } = useMetricsUrl();
  const state = useMemo(() => parsePeople(new URLSearchParams(search)), [search]);
  return <DashboardPageContent width="screen-2xl" className={cn("min-w-0 gap-6", styles.report)}>
    {state ? <People state={state} role={role} go={next => write(serializePeople(next))} />
      : <Card className="p-6"><SectionEmpty icon={SearchX} tone="empty" headingLevel={2} title="No encontramos esta columna" description="El enlace no dice de qué columna son las personas. Vuelve a tu proceso y elige una." primaryAction={{ label: "Ir a tu proceso", href: processHref() }} /></Card>}
  </DashboardPageContent>;
}

/** «74 personas llegaron a Entrevista.» */
function counted(what: What | undefined, total: number, name: string): string {
  const one = total === 1;
  switch (what) {
    case undefined: return `${one ? "llegó" : "llegaron"} a ${name}.`;
    case "moved_on": return `${one ? "siguió" : "siguieron"} adelante desde ${name}.`;
    case "moved_back": return `${one ? "volvió" : "volvieron"} de ${name} a una columna anterior.`;
    case "left": return `${one ? "salió" : "salieron"} del proceso en ${name}.`;
    case "here": return `${one ? "llegó" : "llegaron"} en este periodo y ${one ? "sigue" : "siguen"} en ${name}.`;
    case "ended": return `${one ? "seguía" : "seguían"} en ${name} cuando cerró su vacante.`;
    case "hired": return `${one ? "se contrató" : "se contrataron"}.`;
    case "over_limit": return `${one ? "llegó" : "llegaron"} a tu límite en ${name}, o lo ${one ? "pasó" : "pasaron"}.`;
    case "here_now": return `${one ? "está" : "están"} hoy en ${name}, sin importar cuándo ${one ? "llegó" : "llegaron"}.`;
    case "stalled": return `${one ? "está detenida" : "están detenidas"} hoy en ${name}.`;
  }
}
/** Everybody first; the others only when they have somebody, or are the chosen one. «Siguen aquí» is a part of «Están hoy», so it shows only when it was asked for. */
function options({ facets: { what: counts } }: PeoplePage, chosen?: What): FacetOption[] {
  return [{ value: undefined, label: "Todas", count: counts.all }, ...WHATS.filter(what => what === chosen || (counts[what] > 0 && what !== "here")).map(what => ({ value: what, label: WHAT_LABEL[what], count: counts[what] }))];
}

function People({ state, role, go }: { state: PeopleState; role: Role; go: (next: PeopleState) => void }) {
  const [today] = useState(mexicoToday);
  const query = serializePeople(state), list = useCursorPages(query.toString(), async cursor => {
    const result = await together(loadProcessPeopleAction, { query: Object.fromEntries(query), ...(cursor ? { cursor } : {}) });
    return result.ok ? { ok: true as const, data: { page: result.data } } : result;
  });
  const page = list.data?.page, applied = page?.applied_filters, name = applied?.column.name.trim() || "esta columna";
  const period = effectivePeriod(state, today), sort = state.sort ?? PEOPLE_SORTS[0], order = state.order ?? defaultOrder(sort);
  const { vacancy_id, recruiter_id, requester_kind, requester_id, process_kind } = state;
  const params = Object.fromEntries(Object.entries({ vacancy_id, recruiter_id, requester_kind, requester_id, process_kind }).filter((entry): entry is [string, string] => Boolean(entry[1])));
  const chips = filterChips({ kind: "candidates", params }, applied);
  const back = processHref(state), exported = new URLSearchParams(query);
  exported.delete("view");
  const vacancy = ({ vacancy: { draft_id, title, kind } }: PersonRow) => <VacancyWithKind kind={kind}><Link href={role === "owner" ? `/empresa/vacantes/${draft_id}/pipeline` : processHref({ ...state, vacancy_id: draft_id })}
    className="rounded-sm font-medium text-primary-text underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">{title?.trim() || "Vacante sin título"}</Link></VacancyWithKind>;
  const built = columns(vacancy), table: Table | null = !page ? null : { columns: built as Column<never>[], rows: page.items.map(row => ({ id: row.participation_id, cells: built.map(column => column.cell(row, { vacancy: () => null })) })) };

  return <>
    <DetailHeading back={{ href: back, label: "Tu proceso" }} crumb={applied?.column.name.trim() || "Personas"} title={`Las personas de ${name}`}
      freshness={[page && `Actualizado ${momentLabel(page.as_of)}`, periodLabel(period)].filter(Boolean).join(" · ")}
      actions={<ExportCsvButton href={`/api/company/metrics/process-people/export?${exported}`} fallbackFile="metricas-personas-por-columna.csv" />} />
    <FilterChipList chips={chips} onRemove={chip => go({ ...state, ...Object.fromEntries(chip.remove.map(key => [key, undefined])) })} />
    <Card className="gap-5 p-6" aria-busy={list.pending || undefined}>
      {list.notice && <p role="status" className="text-sm text-muted-foreground">{list.notice}</p>}
      {list.failure && !list.pending ? <MetricsFailureCard failure={list.failure} subject="la lista" onRetry={list.retry} onReset={() => go({ column: state.column, template: state.template })} />
        : !page || !table ? <RecordsSkeleton columns={columns(() => null) as Column<never>[]} />
          : <div className={cn("flex min-w-0 flex-col gap-5 transition-opacity motion-reduce:transition-none", list.stale && "opacity-60")}>
            <p className="text-base" aria-live="polite"><b className="font-semibold tabular-nums">{people(page.total)}</b> {counted(state.what, page.total, name)}</p>
            <FacetSwitch label="Cuáles" options={options(page, state.what)} selected={state.what} onChange={what => go({ ...state, what: what as What | undefined })} />
            {page.items.length === 0 ? <SectionEmpty icon={SearchX} tone="empty" title="Nadie por aquí" description="Ninguna persona coincide con lo que elegiste en este periodo." {...(state.what ? { primaryAction: { label: "Ver a todas", onClick: () => go({ ...state, what: undefined }) } } : {})} />
              : <><RecordsTable table={table} caption={`Las personas de ${name}`} sort={sort} order={order} onSort={(next, way) => go({ ...state, sort: next, order: way })} />
                <Pager range={`${rowRange(list.first, page.items.length)} de ${number.format(page.total)}`} hasPrevious={list.hasPrevious} hasNext={list.hasNext} pending={list.pending} onPrevious={list.previous} onNext={list.next} /></>}
          </div>}
    </Card>
  </>;
}
