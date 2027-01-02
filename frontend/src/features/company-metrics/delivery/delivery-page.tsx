"use client";
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUp, ChevronRight, Download, Flag, Pause, SearchX, Send, UserRound, X } from "lucide-react";
import { DashboardPageContent } from "@/components/dashboard-page-content";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MemberFace } from "@/features/avatars/ui/member-face";
import { saveBlob } from "@/features/audit-log/download";
import { together } from "@/lib/reads/together";
import { cn } from "@/lib/utils";
import { loadDeliveryTimeAction, loadRecruitersAction, loadSummaryAction } from "../actions";
import { instantDay } from "../detail/detail-columns";
import { DetailHeading } from "../detail/detail-parts";
import { boardPath } from "../drilldown";
import { MetricsAccessGate } from "../metrics-page";
import { MetricsFailureCard } from "../metrics-workspace";
import { momentLabel, number, personName, plural, requesterLabel } from "../model";
import { mexicoToday, periodDays, periodLabel } from "../period";
import { ProcessFilters } from "../process/process-filters";
import { days } from "../process/words";
import { PeriodControl } from "../recruiter-detail/period-control";
import { SectionHelp } from "../section";
import { useMetricsUrl } from "../use-metrics-url";
import { useSection } from "../use-section";
import { csvName, deliveryCsv } from "./csv";
import styles from "./delivery.module.css";
import { DotsChart, Strip, TONES } from "./dots-chart";
import { KINDS, type Delivery, type DeliveryTime, type Kind } from "./model";
import { deliveryPeriod, filtersOnly, MOST_COMPARED, parseDelivery, serializeDelivery, type DeliveryState } from "./query";
import { topOf } from "./scale";
import { against, counted, ENOUGH, firstShare, headline, KIND_LABEL, kindName, kindOf, leftText, load, namesOf, vacancyTitle } from "./words";

type Role = "owner" | "stakeholder";
type Go = (patch: Partial<DeliveryState>, mode?: "push" | "replace") => void;
const toned = (value?: string) => (value ? { "--tone": value } : { "--tone": TONES[0] }) as CSSProperties;
/** From here on a period is long enough to look at its last three months (contract DT6). */
const LONG = 180;
const LINK = "inline-flex min-h-11 items-center gap-0.5 rounded-md text-sm font-semibold text-primary-text outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

/** `/empresa/metricas/entregas`: how long the team takes to deliver a vacancy, who takes less and more, and which vacancies. */
export function DeliveryPage() {
  return <MetricsAccessGate label="Cargando el tiempo de entrega">{role => <DeliveryWorkspace role={role} />}</MetricsAccessGate>;
}

function DeliveryWorkspace({ role }: { role: Role }) {
  const { search, write } = useMetricsUrl();
  const [today] = useState(mexicoToday);
  const state = useMemo(() => parseDelivery(new URLSearchParams(search)), [search]);
  const filters = filtersOnly(state), period = deliveryPeriod(filters, today);
  const shown = useSection(() => together(loadDeliveryTimeAction, filters), filters, serializeDelivery(filters).toString());
  // What can be chosen depends on the period alone: choosing a client never hides the others.
  const only = { from: period.from, to: period.to }, asked = `${only.from}:${only.to}`;
  const team = useSection(input => together(loadRecruitersAction, input), only, asked), summary = useSection(input => together(loadSummaryAction, input), only, asked);
  const go: Go = (patch, mode = "push") => write(serializeDelivery({ ...state, ...patch }), mode);
  const data = shown.status === "failed" ? null : shown.data;

  return <DashboardPageContent width="screen-2xl" className={cn("min-w-0 gap-5", styles.page)}>
    <div className="relative"><DetailHeading back={{ href: boardPath(filters), label: "Métricas" }} crumb="Tiempo de entrega" title="Cuánto tardas en entregar" freshness={[data && `Actualizado ${momentLabel(data.as_of)}`, periodLabel(period)].filter(Boolean).join(" · ")}
      actions={<div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto">
        <PeriodControl compact className="max-md:w-full" period={period} today={today} onChange={next => go(next)} />
        {data && data.deliveries.length > 0 && <Button type="button" variant="outline" disabled={shown.stale} className="min-h-10 gap-2 px-4 @max-2xl/main:absolute @max-2xl/main:top-0 @max-2xl/main:right-0 @max-2xl/main:size-10 @max-2xl/main:p-0"
          onClick={() => saveBlob(new Blob([deliveryCsv(data)], { type: "text/csv;charset=utf-8" }), csvName(data.period))}><Download aria-hidden="true" /><span className="@max-2xl/main:sr-only">Descargar</span></Button>}
      </div>} /></div>
    <ProcessFilters main={false} filters={filters} template={filters.template} choices={data?.choices} recruiters={team.data ?? []} requesters={(summary.data?.by_requester ?? []).flatMap(({ requester }) => requester ? [requester] : [])}
      onChange={patch => go({ ...patch, ...("recruiter_id" in patch ? { who: undefined } : {}) })} />
    {shown.status === "failed" && shown.failure ? <MetricsFailureCard failure={shown.failure} subject="el tiempo de entrega" onRetry={shown.retry} onReset={() => write(new URLSearchParams())} />
      : !data ? <DeliverySkeleton />
        : <div aria-busy={shown.stale || undefined} className={cn("flex min-w-0 flex-col gap-4 transition-opacity motion-reduce:transition-none", shown.stale && "opacity-60")}><Report data={data} state={state} go={go} role={role} /></div>}
  </DashboardPageContent>;
}

function Report({ data, state, go, role }: { data: DeliveryTime; state: DeliveryState; go: Go; role: Role }) {
  const [opened, setOpened] = useState<string | null>(null), chart = useRef<HTMLDivElement>(null);
  const { total, people, deliveries } = data, period = data.period;
  const compared = (state.who ?? []).flatMap(id => people.filter(({ person }) => person.user_id === id)).map(one => ({ ...one, id: one.person.user_id }));
  const picked = deliveries.find(one => one.vacancy.draft_id === opened && (!compared.length || one.people.some(id => compared.some(person => person.id === id)))) ?? null;
  const team = total.median_business_days ?? 0, { most } = topOf(Math.max(1, ...deliveries.map(one => one.business_days)));
  const alone = state.recruiter_id ? people.find(({ person }) => person.user_id === state.recruiter_id) : undefined;
  const said = headline(data, alone ? personName(alone.person) : undefined, periodDays(period) >= LONG);
  const compare = (id: string) => { const who = state.who ?? [], next = who.includes(id) ? who.filter(one => one !== id) : [...who, id].slice(-MOST_COMPARED); go({ who: next.length ? next : undefined }, "replace"); };
  const without = total.without_goal > 0 && (total.without_goal === 1 ? "Otra vacante no tiene meta de entrega, así que no se puede contar." : `Otras ${number.format(total.without_goal)} vacantes no tienen meta de entrega, así que no se pueden contar.`);
  const waiting = data.pending.length > 0 && <Waiting data={data} role={role} />;

  if (!said) return <>
    <Card className="p-6"><SectionEmpty icon={SearchX} tone="empty" headingLevel={3} title="No se entregó ninguna vacante en este periodo" description={without || "Cuando llegue el último candidato que prometiste en una vacante, aquí vas a ver cuánto tardó. Prueba con más meses o quita un filtro."}
      {...(state.recruiter_id || state.requester_kind || state.requester_id || state.template || state.process_kind ? { primaryAction: { label: "Quitar los filtros", onClick: () => go({ recruiter_id: undefined, requester_kind: undefined, requester_id: undefined, template: undefined, process_kind: undefined, who: undefined }) } } : {})} /></Card>
    {waiting}
  </>;
  return <>
    <Card ref={chart} className="scroll-mt-4 gap-0 p-0">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-1 px-6 pt-5 max-md:px-[18px]">
        <div className="min-w-64 flex-1">
          <p className="text-lg leading-snug font-medium tracking-tight text-pretty md:text-[19px]">{said.before}<b className="font-semibold text-primary-text">{said.figure}</b>{said.after}</p>
          <p className="mt-1 text-sm text-pretty text-muted-foreground">{counted(total.deliveries)}. {total.deliveries === 1 ? "Toca el punto para verla." : "Cada punto es una: tócalo para verla."}{without && ` ${without}`}</p>
        </div>
        <div className="max-md:-ml-2.5"><SectionHelp title="Cómo se calcula el tiempo de entrega" section="tiempo de entrega" body={<Help />} /></div>
      </div>
      <div className="flex min-h-12 flex-wrap items-center gap-x-5 gap-y-2 px-6 pt-3 text-[13.5px] text-muted-foreground max-md:px-[18px]">
        {compared.length > 0 ? <>
          {compared.map(({ id, person, median_business_days: median }, index) => <Button key={id} type="button" variant="ghost" onClick={() => compare(id)} aria-label={`Dejar de ver a ${personName(person)}`} style={toned(TONES[index])}
            className="h-9 gap-2 rounded-full pr-2 pl-3 font-semibold text-foreground shadow-[inset_0_0_0_1.5px_var(--tone)]"><span aria-hidden="true" className="size-2.5 rounded-full bg-(--tone)" />{`${personName(person)}, ${days(median).toLowerCase()}`}<X aria-hidden="true" className="text-muted-foreground" /></Button>)}
          {compared.length < MOST_COMPARED && people.length > 1 && <span>Elige a otra persona abajo para compararlas.</span>}
          {deliveries.some(one => one.business_days_late !== null && one.people.some(id => compared.some(person => person.id === id))) && <Key className="size-2.5 bg-(--hot-band)">Entregada tarde</Key>}
        </> : <><Key className="h-[3px] w-5">Lo normal en ese momento</Key><Key className="size-2.5 opacity-50">Entregada a tiempo</Key>{total.on_time < total.deliveries && <Key className="size-2.5 bg-(--hot-band)">Entregada tarde</Key>}</>}
      </div>
      <div className="px-4 pt-1 pb-4"><DotsChart data={data} period={period} compared={compared} picked={picked} onPick={one => setOpened(one?.vacancy.draft_id ?? null)} /></div>
      {picked && <One delivery={picked} names={data.names} role={role} onClose={() => setOpened(null)} />}
    </Card>

    {/* Two columns of their own, so a short card never has to be as tall as the one beside it. On a phone, what is waiting goes second. */}
    <div className="grid gap-4 @5xl/main:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)] @5xl/main:items-start">
      <div className={COLUMN}>
      {!alone && <Box title="Quién tarda menos y quién más" caption={people.length > 1 ? "Toca a una o dos personas para verlas arriba y compararlas." : undefined}>
        <div>{[...people].sort((one, other) => Number(one.deliveries < ENOUGH) - Number(other.deliveries < ENOUGH)).map(one => {
          const id = one.person.user_id, index = compared.findIndex(person => person.id === id), name = personName(one.person);
          return <button key={id} type="button" aria-pressed={index >= 0} onClick={() => compare(id)} style={toned(index >= 0 ? TONES[index] : undefined)}
            className={cn(styles.row, ROW, "@2xl/main:grid-cols-[32px_minmax(110px,220px)_minmax(0,1fr)_132px] outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring")}>
            <MemberFace id={id} name={name} className="size-8" /><Name name={name} detail={`${load(one)}${one.person.former_member ? ". Ya no está en tu equipo" : ""}`} />
            <span className="@max-2xl/main:order-last @max-2xl/main:col-span-3"><Strip all={deliveries.filter(delivery => delivery.people.includes(id))} median={one.median_business_days} team={team} most={most} tone={TONES[Math.max(0, index)]} /></span>
            <Usual median={one.median_business_days} team={team} few={one.deliveries < ENOUGH} alone={people.length === 1} /></button>;
        })}</div>
        {compared.length > 0 && <Button type="button" className="sticky bottom-4 z-10 min-h-11 self-center rounded-full px-5 shadow-lg" onClick={() => chart.current?.scrollIntoView?.({ block: "start", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}><ArrowUp aria-hidden="true" />Ver en la gráfica</Button>}
        <p className="mt-2.5 flex items-baseline gap-2.5 text-[13.5px] text-pretty text-muted-foreground"><span aria-hidden="true" className="relative top-0.5 h-3.5 shrink-0 border-l-[1.5px] border-dashed border-muted-foreground" />
          <span>La raya es lo normal de todo tu equipo: {days(team).toLowerCase()}.{people.length > 1 && " Ojo con qué vacantes lleva cada quien: unas tardan más que otras."}</span></p>
      </Box>}
      <div className="order-3 min-w-0"><Kinds data={data} kind={state.by ?? KINDS[0]} team={team} most={most} onKind={by => go({ by: by === KINDS[0] ? undefined : by }, "replace")} /></div>
      </div>
      <div className={COLUMN}>{waiting && <div className="order-2 min-w-0">{waiting}</div>}<div className="order-4 min-w-0"><Path total={total} /></div></div>
    </div>
  </>;
}

const COLUMN = "contents @5xl/main:flex @5xl/main:min-w-0 @5xl/main:flex-col @5xl/main:gap-4";
const ROW = "-mx-2.5 grid w-[calc(100%+20px)] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 rounded-2xl px-2.5 py-2 text-left min-h-[58px]";
const Key = ({ className, children }: { className: string; children: ReactNode }) => <span className="inline-flex items-center gap-2"><span aria-hidden="true" className={cn("rounded-full bg-primary", className)} />{children}</span>;
const Name = ({ name, detail }: { name: string; detail: string }) => <span className="min-w-0 leading-tight"><span className="block text-[15px] font-semibold wrap-anywhere">{name}</span><span className="mt-0.5 block text-[13px] text-muted-foreground">{detail}</span></span>;
function Usual({ median, team, few, alone = false }: { median: number; team: number; few: boolean; alone?: boolean }) {
  const { text, tone } = against(median, team);
  return <span className={cn("text-right leading-tight tabular-nums", few && "opacity-70")}><span className="block font-semibold">{days(median)}</span>
    {few ? <span className="mt-0.5 block text-[13px] text-muted-foreground">pocas para comparar</span> : !alone && <span className={cn("mt-0.5 block text-[13px]", tone === "less" ? "text-status-success" : tone === "more" ? "text-(--hot)" : "text-muted-foreground")}>{text}</span>}</span>;
}
function Box({ title, caption, action, children }: { title: string; caption?: string; action?: ReactNode; children: ReactNode }) {
  return <Card className="gap-3 p-[22px]"><header className="flex flex-wrap items-center gap-x-4 gap-y-2.5"><div className="min-w-52 flex-1"><h3 className="text-[17px] leading-snug font-semibold tracking-tight">{title}</h3>{caption && <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{caption}</p>}</div>{action}</header>{children}</Card>;
}

/** What happened with one delivery, under the chart where its dot was touched. */
function One({ delivery, names, role, onClose }: { delivery: Delivery; names: DeliveryTime["names"]; role: Role; onClose: () => void }) {
  const title = vacancyTitle(delivery.vacancy), { business_days_late: late, stopped_business_days: stopped } = delivery;
  const step = (icon: ReactNode, label: string, at: string, took?: number) => <li className="flex items-center gap-2.5 text-sm text-muted-foreground [&>svg]:size-[18px] [&>svg]:text-primary-text">{icon}<span className="leading-tight">{label}<b className="mt-0.5 block text-[15px] font-semibold text-foreground">{instantDay(at)}</b></span>{took !== undefined && <span className="ml-auto rounded-lg bg-brand-selected px-2 py-1 text-[13px] font-semibold text-brand-selected-foreground @2xl/main:ml-0">{days(took)}</span>}</li>;
  return <section aria-label={title} className={cn(styles.opened, "relative mx-5 mb-5 grid gap-x-8 gap-y-3.5 rounded-[20px] bg-background py-4 pr-5 pl-5 max-md:mx-3 @5xl/main:grid-cols-[minmax(0,1fr)_auto_auto] @5xl/main:items-center @5xl/main:pr-14")}>
    <div className="min-w-0 @max-5xl/main:pr-9"><h3 className="leading-snug font-semibold wrap-anywhere">{title}</h3><p className="text-sm text-muted-foreground">{requesterLabel(delivery.requester)} · {namesOf(delivery.people, names)}</p>
      <p className="mt-2 flex flex-wrap items-center gap-2"><span className={cn("inline-flex h-[26px] items-center rounded-lg px-2.5 text-[13px] font-semibold", late === null ? "bg-status-success/10 text-status-success" : "bg-(--hot-band)/20 text-(--hot)")}>{late === null ? "A tiempo" : `${plural(late, "día", "días")} tarde`}</span>
        {stopped > 0 && <span className="inline-flex h-[26px] items-center gap-1.5 rounded-lg bg-muted px-2.5 text-[13px] font-medium"><Pause aria-hidden="true" className="size-3.5" />{plural(stopped, "día en pausa, no cuenta", "días en pausa, no cuentan")}</span>}</p></div>
    <ol className="flex flex-wrap gap-x-7 gap-y-3 max-md:grid">
      {step(<Send aria-hidden="true" />, "Se publicó", delivery.published_at)}{delivery.target > 1 && step(<UserRound aria-hidden="true" />, "Primer candidato", delivery.first_at, delivery.business_days_to_first)}{step(<Flag aria-hidden="true" />, `Entregada, ${number.format(delivery.target)} de ${number.format(delivery.target)}`, delivery.delivered_at, delivery.business_days)}
    </ol>
    {role === "owner" && <Link href={`/empresa/vacantes/${delivery.vacancy.draft_id}/pipeline`} className={cn(LINK, "justify-self-start")}>Abrir la vacante<ChevronRight aria-hidden="true" className="size-4" /></Link>}
    <Button type="button" variant="ghost" size="icon" aria-label="Cerrar" onClick={onClose} className="absolute top-2 right-2 size-10 rounded-xl text-muted-foreground"><X aria-hidden="true" /></Button>
  </section>;
}

const MOST_ROWS = 8;
function Kinds({ data, kind, team, most, onKind }: { data: DeliveryTime; kind: Kind; team: number; most: number; onKind: (kind: Kind) => void }) {
  const [whole, setWhole] = useState(false);
  const all = [...data.kinds[kind]].sort((one, other) => Number(one.deliveries < ENOUGH) - Number(other.deliveries < ENOUGH)), shown = whole || all.length <= MOST_ROWS + 1 ? all : all.slice(0, MOST_ROWS);
  return <Box title="Qué vacantes tardan más" caption={`La raya es lo normal: ${days(team).toLowerCase()}.`} action={<div role="group" aria-label="Agrupar por" className="flex max-w-full rounded-xl border bg-card p-0.5 max-md:w-full">{KINDS.map(one => <Button key={one} type="button" variant="ghost" aria-pressed={one === kind} onClick={() => { onKind(one); setWhole(false); }}
    className={cn("min-h-9 rounded-lg px-3 text-muted-foreground max-md:flex-1 max-md:px-1.5", one === kind && "bg-primary/10 font-semibold text-primary-text hover:bg-primary/15 hover:text-primary-text")}>{KIND_LABEL[one]}</Button>)}</div>}>
    <ul>{shown.map(one => <li key={one.id} className={cn(styles.row, ROW, "min-h-[52px] grid-cols-[minmax(0,1fr)_auto] @2xl/main:grid-cols-[minmax(110px,190px)_minmax(0,1fr)_132px]")}>
      <Name name={kindName(kind, one)} detail={plural(one.deliveries, "entrega", "entregas")} />
      <span className="@max-2xl/main:order-last @max-2xl/main:col-span-2"><Strip all={data.deliveries.filter(delivery => kindOf(kind, delivery) === one.id)} median={one.median_business_days} team={team} most={most} /></span>
      <Usual median={one.median_business_days} team={team} few={one.deliveries < ENOUGH} alone={all.length === 1} /></li>)}</ul>
    {all.length > shown.length && <button type="button" className={cn(LINK, "self-start")} onClick={() => setWhole(true)}>{`Ver ${kind === "area" || kind === "template" ? "las" : "los"} ${all.length}`}<ChevronRight aria-hidden="true" className="size-4" /></button>}
  </Box>;
}

/** Where the time goes: until the first one, and until the last one promised. */
function Path({ total }: { total: DeliveryTime["total"] }) {
  const all = total.median_business_days ?? 0, first = Math.min(total.median_business_days_to_first ?? 0, all), at = all > 0 ? Math.min(0.78, Math.max(0.06, first / all)) * 100 : 50;
  return <Box title="En qué se va el tiempo" caption="Una vacante normal, de principio a fin.">
    <dl className="relative h-[146px] text-sm text-muted-foreground">
      <div className="absolute top-0 h-[66px] border-l-2 border-primary pl-2.5 whitespace-nowrap" style={{ left: `${at}%` }}><dd className="text-[21px] leading-tight font-semibold tracking-tight text-foreground">{days(first)}</dd><dt>Llega el primero</dt></div>
      <span aria-hidden="true" className="absolute inset-x-0 top-[62px] h-3 rounded-full" style={{ background: `linear-gradient(90deg, var(--primary) ${at}%, color-mix(in oklab, var(--primary) 36%, var(--card)) ${at}%)` }} />
      <span className="absolute top-[86px] left-0">Se publica</span>
      <div className="absolute top-[84px] right-0 text-right"><dd className="text-[21px] leading-tight font-semibold tracking-tight text-foreground">{days(all)}</dd><dt>Entregada</dt></div>
    </dl>
    <p className="text-[15px] text-pretty">{firstShare(first, all)}</p>
    <ul className="border-t pt-2 text-[15px]">{([["A tiempo", total.on_time, `de ${number.format(total.deliveries)}`], [total.stopped === 1 ? "Estuvo en pausa" : "Estuvieron en pausa", total.stopped, "esos días no cuentan"]] as const).filter(([, value], index) => index === 0 || value > 0).map(([label, value, more]) =>
      <li key={label} className="flex min-h-9 items-center gap-3"><span className="flex-1">{label}</span><span className="text-muted-foreground"><b className="font-semibold text-foreground tabular-nums">{number.format(value)}</b> {more}</span></li>)}</ul>
  </Box>;
}

const MOST_WAITING = 4;
/** Today, whatever the period: the ones that have been out the longest first. */
function Waiting({ data: { pending, names }, role }: { data: DeliveryTime; role: Role }) {
  const [whole, setWhole] = useState(false), shown = whole || pending.length <= MOST_WAITING + 1 ? pending : pending.slice(0, MOST_WAITING);
  return <Box title="Todavía sin entregar" caption="Hoy, las que llevan más tiempo primero.">
    <ul className="divide-y">{shown.map(one => { const title = vacancyTitle(one.vacancy); return <li key={one.vacancy.draft_id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3.5 gap-y-2 py-3 text-sm first:pt-1">
      <div className="min-w-0 leading-snug">{role === "owner" ? <Link href={`/empresa/vacantes/${one.vacancy.draft_id}/pipeline`} className="block rounded-sm text-[15px] font-semibold underline-offset-4 outline-none wrap-anywhere hover:underline focus-visible:ring-2 focus-visible:ring-ring">{title}</Link> : <b className="block text-[15px] font-semibold wrap-anywhere">{title}</b>}
        <span className="text-[13.5px] text-muted-foreground">{requesterLabel(one.requester)} · {namesOf(one.people, names)}</span></div>
      <div className="text-right leading-snug"><b className="block text-[15px] font-semibold">{one.stopped ? "En pausa" : one.business_days === 0 ? "Publicada hoy" : `Lleva ${days(one.business_days)}`}</b><span className={cn("text-[13.5px] text-muted-foreground", one.business_days_left < 0 && "font-semibold text-(--hot)")}>{leftText(one.business_days_left)}</span></div>
      <div className="col-span-2 flex items-center gap-3 text-[13.5px] whitespace-nowrap text-muted-foreground">{`${number.format(one.delivered)} de ${number.format(one.target)} ${one.target === 1 ? "entregado" : "entregados"}`}<span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/10"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(1, one.delivered / Math.max(1, one.target)) * 100}%` }} /></span></div>
    </li>; })}</ul>
    {pending.length > shown.length && <button type="button" className={cn(LINK, "self-start")} onClick={() => setWhole(true)}>Ver las {number.format(pending.length)}<ChevronRight aria-hidden="true" className="size-4" /></button>}
  </Box>;
}

/** Rule 7: what each figure counts, only when somebody asks. */
function Help() {
  const items: [string, string][] = [
    ["Cuándo está entregada", "Cuando llega el último candidato que prometiste a la columna de entrega. No hace falta que alguien se contrate."],
    ["Cuántos días", "Los días hábiles desde que se publicó hasta ese momento. Los fines de semana, los festivos y los días en pausa no cuentan."],
    ["Lo normal", "El valor de en medio: la mitad de las vacantes tardó menos y la otra mitad más. Así una sola muy larga no lo mueve."],
    ["La línea", "Lo normal de las entregas alrededor de cada momento, para ver si sube o baja."],
    ["De quién es", "De quien era responsable cuando se entregó. En un equipo compartido cuenta para todos."],
    ["Entregada tarde", "Después de la fecha meta que tenía la vacante."],
  ];
  return <dl className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto">{items.map(([term, text]) => <div key={term} className="flex flex-col gap-0.5"><dt className="font-medium text-foreground">{term}</dt><dd>{text}</dd></div>)}</dl>;
}
/** Rule 15: it has the shape of what is coming. */
function DeliverySkeleton() {
  return <div role="status" aria-label="Cargando el tiempo de entrega" className="flex flex-col gap-4">
    <Card aria-hidden="true" className="gap-5 p-6"><div className="grid gap-2"><Skeleton className="h-6 w-full max-w-xl" /><Skeleton className="h-4 w-full max-w-sm" /></div><Skeleton className="h-64 w-full rounded-2xl" /></Card>
    <div aria-hidden="true" className="grid gap-4 @5xl/main:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">{[0, 1].map(index => <Card key={index} className="gap-4 p-6"><Skeleton className="h-5 w-52" />{[0, 1, 2, 3].map(row => <Skeleton key={row} className="h-10 w-full" />)}</Card>)}</div>
  </div>;
}
