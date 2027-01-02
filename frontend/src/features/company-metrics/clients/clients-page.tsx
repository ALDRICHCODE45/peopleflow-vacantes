"use client";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { Briefcase, ChevronRight, Download, Handshake, MessageSquareReply, SearchX } from "lucide-react";
import { DashboardPageContent } from "@/components/dashboard-page-content";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { saveBlob } from "@/features/audit-log/download";
import { CLIENT_PARAM } from "@/features/clients/ui/clients-page";
import { together } from "@/lib/reads/together";
import { cn } from "@/lib/utils";
import { loadClientsReportAction, loadRecruitersAction, loadSummaryAction } from "../actions";
import delivery from "../delivery/delivery.module.css";
import { deliveryPeriod } from "../delivery/query";
import { vacancyTitle } from "../delivery/words";
import { DetailHeading } from "../detail/detail-parts";
import { boardPath } from "../drilldown";
import { MetricsAccessGate } from "../metrics-page";
import { MetricsFailureCard } from "../metrics-workspace";
import { momentLabel, number, plural, requesterLabel } from "../model";
import { mexicoToday, periodDays, periodLabel } from "../period";
import { ProcessFilters } from "../process/process-filters";
import { days } from "../process/words";
import { PeriodControl } from "../recruiter-detail/period-control";
import { Box, COLUMN, LINK, Name, ROW } from "../report-parts";
import { SectionHelp } from "../section";
import { useMetricsUrl } from "../use-metrics-url";
import { useSection } from "../use-section";
import styles from "./clients.module.css";
import { Comparison } from "./comparison";
import { clientsCsv, csvName } from "./csv";
import { Lanes } from "./lanes";
import { clientKey, type ClientFigure, type ClientsReport } from "./model";
import { deliveriesOf, filtersOnly, parseClients, serializeClients, vacanciesOf, type ClientsState } from "./query";
import { against, askedText, ENOUGH, firstOf, headline, MOST, nameOf, percent, reasonsOf, reasonText, waited } from "./words";

type Role = "owner" | "stakeholder";
type Go = (patch: Partial<ClientsState>, mode?: "push" | "replace") => void;
/** From here on a period is long enough to look at its last three months (delivery-time-v1 DT6). */
const LONG = 180, MOST_WAITING = 4;
/** The only one there is opens by itself: this says that somebody closed it. */
const CLOSED = "closed";

/** `/empresa/metricas/clientes`: who asks for vacancies, whether it is more or less, how they answer and how it goes with each one. */
export function ClientsReportPage() {
  return <MetricsAccessGate label="Cargando a tus clientes">{role => <ClientsWorkspace role={role} />}</MetricsAccessGate>;
}

function ClientsWorkspace({ role }: { role: Role }) {
  const { search, write } = useMetricsUrl();
  const [today] = useState(mexicoToday);
  const state = useMemo(() => parseClients(new URLSearchParams(search)), [search]);
  const filters = filtersOnly(state), period = deliveryPeriod(filters, today);
  const shown = useSection(() => together(loadClientsReportAction, filters), filters, serializeClients(filters).toString());
  // What can be chosen depends on the period alone: choosing a client never hides the others.
  const only = { from: period.from, to: period.to }, asked = `${only.from}:${only.to}`;
  const team = useSection(input => together(loadRecruitersAction, input), only, asked), summary = useSection(input => together(loadSummaryAction, input), only, asked);
  const go: Go = (patch, mode = "push") => write(serializeClients({ ...state, ...patch }), mode);
  const data = shown.status === "failed" ? null : shown.data;

  return <DashboardPageContent width="screen-2xl" className={cn("min-w-0 gap-5", delivery.page)}>
    <div className="relative"><DetailHeading back={{ href: boardPath(filters), label: "Métricas" }} crumb="Clientes y áreas" title="Quién te pide vacantes" freshness={[data && `Actualizado ${momentLabel(data.as_of)}`, periodLabel(period)].filter(Boolean).join(" · ")}
      actions={<div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto">
        <PeriodControl compact className="max-md:w-full" period={period} today={today} onChange={next => go(next)} />
        {data && data.clients.length > 0 && <Button type="button" variant="outline" disabled={shown.stale} className="min-h-10 gap-2 px-4 @max-2xl/main:absolute @max-2xl/main:top-0 @max-2xl/main:right-0 @max-2xl/main:size-10 @max-2xl/main:p-0"
          onClick={() => saveBlob(new Blob([clientsCsv(data)], { type: "text/csv;charset=utf-8" }), csvName(data.period))}><Download aria-hidden="true" /><span className="@max-2xl/main:sr-only">Descargar</span></Button>}
      </div>} /></div>
    <ProcessFilters main={false} kinds filters={filters} template={filters.template} choices={data?.choices} recruiters={team.data ?? []} requesters={(summary.data?.by_requester ?? []).flatMap(({ requester }) => requester ? [requester] : [])}
      onChange={patch => go({ ...patch, ...("requester_kind" in patch ? { open: undefined } : {}) })} />
    {shown.status === "failed" && shown.failure ? <MetricsFailureCard failure={shown.failure} subject="el reporte de clientes" onRetry={shown.retry} onReset={() => write(new URLSearchParams())} />
      : !data ? <ClientsSkeleton />
        : <div aria-busy={shown.stale || undefined} className={cn("pf-arrive flex min-w-0 flex-col gap-4 transition-opacity motion-reduce:transition-none", shown.stale && "opacity-60")}><Report data={data} state={state} go={go} role={role} /></div>}
  </DashboardPageContent>;
}

const Line = ({ state, children }: { state: string; children: ReactNode }) => <span className="inline-flex items-center gap-2"><span aria-hidden="true" className={cn(styles[state], "h-1.5 w-6 rounded-full bg-(--line)")} />{children}</span>;

function Report({ data, state, go, role }: { data: ClientsReport; state: ClientsState; go: Go; role: Role }) {
  const { clients, total, period } = data, [whole, setWhole] = useState(false);
  const long = periodDays(period) >= LONG, said = headline(data, long), filters = filtersOnly(state);
  const alone = clients.length === 1 ? clientKey(clients[0]) : undefined, opened = state.open ?? alone;
  const toggle = (id: string) => go({ open: id !== opened ? id : alone ? CLOSED : undefined }, "replace");
  // Whoever is open is always in sight, also when it is one of the last.
  const rows = firstOf(clients, whole || clients.slice(MOST).some(one => clientKey(one) === state.open), MOST);
  // With only one there is nobody to compare with, and its own lane already says the rest.
  const answering = alone ? [] : clients.filter(({ answers }) => answers && answers.total > 0), lanes = clients.some(({ vacancies }) => vacancies.length > 0);
  const waiting = data.waiting.length > 0 && <Waiting data={data} role={role} />, why = reasonsOf(alone ? [] : clients), aside = Boolean(waiting) || why.total > 0;

  if (!clients.length) return <Card className="p-6"><SectionEmpty icon={SearchX} tone="empty" headingLevel={3} title="Nadie te pidió vacantes en este periodo" description="Cuando publiques una vacante de un cliente o de un área de tu empresa, aquí vas a ver quién te pide más y cómo le va contigo. Prueba con más meses o quita un filtro."
    {...(state.recruiter_id || state.requester_kind || state.requester_id || state.template ? { primaryAction: { label: "Quitar los filtros", onClick: () => go({ recruiter_id: undefined, requester_kind: undefined, requester_id: undefined, template: undefined, open: undefined }) } } : {})} /></Card>;
  return <>
    <Card className="gap-0 p-0">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-1 px-6 pt-5 max-md:px-[18px]">
        <div className="min-w-64 flex-1">
          <p className="text-lg leading-snug font-medium tracking-tight text-pretty md:text-[19px]">{said.before}<b className="font-semibold text-primary-text">{said.figure}</b>{said.after}</p>
          <p className="mt-1 text-sm text-pretty text-muted-foreground">{total.seats >= total.asked && total.asked > 0 && `${plural(total.asked, "vacante", "vacantes")} para ${plural(total.seats, "puesto", "puestos")}. `}{lanes && "Cada línea es una vacante, desde que se publicó hasta que se cerró. "}{!alone && "Toca a un cliente para ver lo suyo."}</p>
        </div>
        <div className="max-md:-ml-2.5"><SectionHelp title="Cómo se calcula este reporte" section="clientes y áreas" body={<Help />} /></div>
      </div>
      {lanes && <div className="flex flex-wrap gap-x-5 gap-y-2 px-6 pt-4 pb-1 text-[13.5px] text-muted-foreground max-md:px-[18px]"><Line state="filled">Cubierta</Line><Line state="open">Sigue abierta</Line><Line state="closed">Cerrada sin contratar</Line></div>}
      <Lanes clients={rows} period={period} asOf={data.as_of} long={long} opened={opened} onOpen={toggle}>{client => <One client={client} data={data} role={role} filters={filters} />}</Lanes>
      {clients.length > rows.length && <button type="button" className={cn(LINK, "mb-2 self-start px-6")} onClick={() => setWhole(true)}>Ver los {clients.length}<ChevronRight aria-hidden="true" className="size-4" /></button>}
    </Card>

    {/* Two columns of their own, as in the report of the delivery time. On a phone, who owes an answer goes right after the lanes. */}
    <div className={cn("grid gap-4", aside && "@5xl/main:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)] @5xl/main:items-start")}>
      <div className={COLUMN}>
        {answering.length > 0 && <div className="order-2 min-w-0"><Answers clients={answering} usual={total.median_business_days_to_answer ?? 0} /></div>}
        {clients.length > 1 && <div className="order-3 min-w-0"><Comparison clients={clients} answering={answering.length > 0} /></div>}
      </div>
      {aside && <div className={COLUMN}>{waiting && <div className="order-1 min-w-0">{waiting}</div>}
        {why.total > 0 && <div className="order-4 min-w-0"><Box title="Por qué te dicen que no" caption={`${plural(why.total, "vez", "veces")} en este periodo.`}>
          <ul className="grid gap-3.5">{why.reasons.map(({ reason, answers }) => <li key={reason} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-[15px]"><span>{reasonText(reason)}</span><b className="font-semibold tabular-nums">{number.format(answers)}</b>
            <span aria-hidden="true" className="col-span-2 block h-[7px] overflow-hidden rounded-full bg-foreground/10"><span className="pf-fill block h-full rounded-full bg-primary/65" style={{ width: `${answers / why.reasons[0].answers * 100}%` }} /></span></li>)}</ul>
          {why.most && <p className="border-t pt-3 text-[15px] text-pretty">{why.most}</p>}
        </Box></div>}</div>}
    </div>
  </>;
}

const TONE = { less: "text-status-success", more: "text-(--hot)", same: "text-muted-foreground" } as const;

/** What goes with one client, in its own lane. */
function One({ client, data: { total, period, clients }, role, filters }: { client: ClientFigure; data: ClientsReport; role: Role; filters: ReturnType<typeof filtersOnly> }) {
  const { answers, delivery: given, requester } = client, all = vacanciesOf(requester, filters, period);
  const parts = ([["open", "Abiertas hoy", client.open], ["filled", "Cubiertas", client.filled], ["closed", "Cerradas sin contratar", client.closed]] as const).filter(([, , value]) => value > 0);
  const many = clients.length > 1;
  const answer = many && answers && answers.median_business_days !== null && total.median_business_days_to_answer !== null ? against(answers.median_business_days, total.median_business_days_to_answer) : null;
  const gave = many && given.median_business_days !== null && total.median_business_days_to_deliver !== null ? against(given.median_business_days, total.median_business_days_to_deliver) : null;
  const rows: { label: string; value: string; more?: string }[] = [given.median_business_days === null ? { label: "Le entregas en", value: "—", more: "nada entregado" } : { label: "Le entregas en", value: days(given.median_business_days), more: gave ? gave.text : undefined }];
  if (given.deliveries) rows.push({ label: "A tiempo", value: number.format(given.on_time), more: `de ${number.format(given.deliveries)}` });
  rows.push({ label: "Contratados", value: number.format(client.hired) });
  if (client.hired) rows.push({ label: "No se quedaron", value: number.format(client.left), more: `de ${number.format(client.hired)}` });
  if (client.replacements) rows.push({ label: "Reemplazos", value: number.format(client.replacements) });
  return <>
    <div className="grid gap-3 @4xl/main:grid-cols-3">
      <Piece icon={<Briefcase />} title="Qué te pide" text={askedText(client)}>
        {client.asked > 0 && <><span aria-hidden="true" className="mt-1 flex h-3 gap-[3px]">{parts.map(([state, , value]) => <span key={state} className={cn(styles[state], "min-w-1 rounded bg-(--line) first:rounded-l-full last:rounded-r-full")} style={{ flexGrow: value }} />)}</span>
          <dl className="text-[14.5px]">{parts.map(([state, label, value]) => <div key={state} className="flex min-h-[31px] items-center gap-2.5"><dt className="flex flex-1 items-center gap-2.5"><span aria-hidden="true" className={cn(styles[state], "size-[9px] rounded-[3px] bg-(--line)")} />{label}</dt><dd className="font-semibold tabular-nums">{number.format(value)}</dd></div>)}</dl></>}
      </Piece>
      <Piece icon={<MessageSquareReply />} title="Cómo contesta" text={!answers ? "En este periodo no ha contestado sobre candidatos que le mandaras por el portal." : answers.total ? `De ${plural(answers.total, "candidato", "candidatos")} que ya contestó, dijo que sí a ${number.format(answers.yes)}.` : "Todavía no contesta en este periodo."}>
        {answers && <div className="mt-1 grid grid-cols-2 gap-2.5 text-sm text-muted-foreground">
          {answers.median_business_days !== null && <p className="leading-snug"><b className="block text-[23px] leading-tight font-semibold tracking-tight text-foreground">{days(answers.median_business_days)}</b>en contestar{answer && answers.total >= ENOUGH && <span className={cn("block text-[13px]", TONE[answer.tone])}>{answer.text}</span>}</p>}
          {answers.total > 0 && <p className="leading-snug"><b className="block text-[23px] leading-tight font-semibold tracking-tight text-foreground">{percent(answers.yes, answers.total)}%</b>dice que sí</p>}
          {answers.waiting > 0 && <p className="col-span-2">{answers.waiting === 1 ? "1 candidato espera" : `${number.format(answers.waiting)} candidatos esperan`} su respuesta hoy.</p>}
        </div>}
        {answers && answers.reasons.length > 0 && <div className="mt-1 border-t pt-2 text-sm"><h5 className="min-h-7 font-semibold">Cuando dice que no</h5><dl className="text-muted-foreground">{answers.reasons.slice(0, 3).map(({ reason, answers: times }) => <div key={reason} className="flex min-h-7 items-center gap-3"><dt className="flex-1">{reasonText(reason)}</dt><dd className="font-medium text-foreground tabular-nums">{number.format(times)}</dd></div>)}</dl></div>}
      </Piece>
      <Piece icon={<Handshake />} title="Cómo le va contigo">
        <dl className="divide-y text-[14.5px]">{rows.map(({ label, value, more }) => <div key={label} className="flex min-h-[38px] flex-wrap items-center gap-x-3"><dt className="flex-1">{label}</dt><dd className="text-muted-foreground"><b className="font-semibold text-foreground tabular-nums">{value}</b>{more && ` ${more}`}</dd></div>)}</dl>
      </Piece>
    </div>
    <div className="flex flex-wrap gap-x-6 px-1.5 pt-1">
      {all && client.vacancies.length > 0 && <Link href={all} className={LINK}>Ver sus vacantes<ChevronRight aria-hidden="true" className="size-4" /></Link>}
      {given.deliveries > 0 && <Link href={deliveriesOf(requester, filters, period)} className={LINK}>Cuánto tardas en entregarle<ChevronRight aria-hidden="true" className="size-4" /></Link>}
      {role === "owner" && requester?.id && <Link href={`/empresa/clientes?${CLIENT_PARAM}=${requester.id}`} className={LINK}>Abrir su ficha<ChevronRight aria-hidden="true" className="size-4" /></Link>}
    </div>
  </>;
}
const Piece = ({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) => <section className="flex min-w-0 flex-col gap-2 rounded-[20px] border bg-card px-[18px] py-4">
  <h4 className="flex items-center gap-2.5 text-[15.5px] leading-tight font-semibold [&>svg]:size-[18px] [&>svg]:text-primary-text">{icon}{title}</h4>{text && <p className="text-sm text-pretty text-muted-foreground">{text}</p>}{children}</section>;

/** Each dot are the answers that took those days: the bigger, the more. */
function Answers({ clients, usual }: { clients: readonly ClientFigure[]; usual: number }) {
  const [whole, setWhole] = useState(false);
  const all = clients.flatMap(client => client.answers && client.answers.median_business_days !== null ? [{ client, answers: client.answers, median: client.answers.median_business_days, few: client.answers.total < ENOUGH }] : []).sort((one, other) => Number(one.few) - Number(other.few) || one.median - other.median);
  const shown = firstOf(all, whole, MOST), most = Math.max(5, ...all.flatMap(({ answers }) => answers.days.map(one => one.business_days))), at = (value: number) => ({ left: `${value / most * 100}%` });
  return <Box title="Quién contesta rápido y quién te hace esperar" caption="Cada punto son respuestas sobre candidatos que mandaste: más grande, más veces.">
    <ul>{shown.map(({ client, answers, median, few }) => { const { text, tone } = against(median, usual); return <li key={clientKey(client)} className={cn(delivery.row, ROW, "min-h-[52px] grid-cols-[minmax(0,1fr)_auto] @2xl/main:grid-cols-[minmax(110px,190px)_minmax(0,1fr)_132px]")}>
      <Name name={nameOf(client)} detail={`dice que sí al ${percent(answers.yes, answers.total)}%`} />
      <span className="px-3 @max-2xl/main:order-last @max-2xl/main:col-span-2"><span aria-hidden="true" className={delivery.strip} style={{ "--tone": "var(--primary)" } as CSSProperties}><u className="-inset-y-3 @max-2xl/main:inset-y-0.5" style={at(usual)} />{answers.days.map(one => <i key={one.business_days} style={{ ...at(one.business_days), "--size": `${Math.min(26, 8 + 4.5 * Math.sqrt(one.answers - 1))}px` } as CSSProperties} />)}<b style={at(median)} /></span></span>
      <span className={cn("text-right leading-tight tabular-nums", few && "opacity-70")}><span className="block font-semibold">{days(median)}</span>{(few || all.length > 1) && <span className={cn("mt-0.5 block text-[13px]", few ? "text-muted-foreground" : TONE[tone])}>{few ? "pocas para comparar" : text}</span>}</span></li>; })}</ul>
    {all.length > shown.length && <button type="button" className={cn(LINK, "self-start")} onClick={() => setWhole(true)}>Ver los {all.length}<ChevronRight aria-hidden="true" className="size-4" /></button>}
    <p className="flex items-baseline gap-2.5 text-[13.5px] text-muted-foreground"><span aria-hidden="true" className="relative top-0.5 h-3.5 shrink-0 border-l-[1.5px] border-dashed border-muted-foreground" />La raya es lo normal: {days(usual).toLowerCase()}, en días hábiles.</p>
  </Box>;
}

/** Today, whatever the period: whom to call first. */
function Waiting({ data: { waiting, clients }, role }: { data: ClientsReport; role: Role }) {
  const [whole, setWhole] = useState(false), shown = firstOf(waiting, whole, MOST_WAITING);
  return <Box title="Esperas su respuesta" caption="Hoy, los que llevan más tiempo primero.">
    <ul className="divide-y">{shown.map(({ vacancy, requester, candidates, business_days: since }) => {
      const usual = clients.find(one => clientKey(one) === clientKey({ requester }))?.answers?.median_business_days ?? null, { text, late } = waited(since, usual), title = vacancyTitle(vacancy);
      return <li key={`${vacancy.draft_id}:${requester?.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3.5 py-3 text-[13.5px] leading-snug text-muted-foreground first:pt-1">
        <b className="text-[15px] font-semibold text-foreground wrap-anywhere">{requesterLabel(requester)}</b><b className="text-right text-[15px] font-semibold text-foreground">{plural(candidates, "candidato", "candidatos")}</b>
        {role === "owner" ? <Link href={`/empresa/vacantes/${vacancy.draft_id}/pipeline`} className="rounded-sm underline-offset-4 outline-none wrap-anywhere hover:underline focus-visible:ring-2 focus-visible:ring-ring">{title}</Link> : <span className="wrap-anywhere">{title}</span>}
        <span className={cn("max-w-44 text-right", late && "font-semibold text-(--hot)")}>{text}</span></li>;
    })}</ul>
    {waiting.length > shown.length && <button type="button" className={cn(LINK, "self-start")} onClick={() => setWhole(true)}>Ver las {waiting.length}<ChevronRight aria-hidden="true" className="size-4" /></button>}
  </Box>;
}

/** Rule 7: what each figure counts, only when somebody asks. */
function Help() {
  const items: [string, string][] = [
    ["Cuántas te pide", "Las vacantes que se publicaron en el periodo. Un reemplazo no cuenta como una nueva: se dice aparte."],
    ["Las líneas", "También salen las que se publicaron antes y seguían abiertas: su línea empieza en el borde."],
    ["Más o menos", "Los últimos tres meses contra los tres anteriores. En un periodo corto, todo el periodo contra el de antes."],
    ["En cuánto contesta", "Los días hábiles desde que le mandas un candidato por el portal hasta que dice sí o no. Lo normal es el valor de en medio."],
    ["Esperas su respuesta", "Lo que sigue sin contestar hoy, en vacantes abiertas y con el candidato todavía en el proceso."],
    ["Le entregas en", "Lo mismo que en «Cuánto tardas en entregar»: desde que se publica hasta que llega el último candidato que prometiste."],
    ["No se quedaron", "De los contratados en el periodo, los que se fueron y dejaron su lugar libre."],
  ];
  return <dl className="flex max-h-[60dvh] flex-col gap-3 overflow-y-auto">{items.map(([term, text]) => <div key={term} className="flex flex-col gap-0.5"><dt className="font-medium text-foreground">{term}</dt><dd>{text}</dd></div>)}</dl>;
}
/** Rule 15: it has the shape of what is coming. */
function ClientsSkeleton() {
  return <div role="status" aria-label="Cargando a tus clientes" className="flex flex-col gap-4">
    <Card aria-hidden="true" className="gap-5 p-6"><div className="grid gap-2"><Skeleton className="h-6 w-full max-w-xl" /><Skeleton className="h-4 w-full max-w-sm" /></div>{[0, 1, 2, 3, 4].map(row => <div key={row} className="flex items-center gap-4"><Skeleton className="size-[42px] rounded-[14px]" /><Skeleton className="h-4 w-36" /><Skeleton className="h-3 flex-1 rounded-full" /></div>)}</Card>
    <div aria-hidden="true" className="grid gap-4 @5xl/main:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">{[0, 1].map(index => <Card key={index} className="gap-4 p-6"><Skeleton className="h-5 w-52" />{[0, 1, 2, 3].map(row => <Skeleton key={row} className="h-10 w-full" />)}</Card>)}</div>
  </div>;
}
