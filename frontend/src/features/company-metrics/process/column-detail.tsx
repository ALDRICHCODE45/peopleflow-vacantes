"use client";
import { useId, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, ListOrdered } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { initials } from "@/lib/initials";
import { together } from "@/lib/reads/together";
import { cn } from "@/lib/utils";
import { loadProcessPeopleAction } from "../actions";
import { Figure } from "../figure";
import { number, plural } from "../model";
import { useSection } from "../use-section";
import type { ProcessColumn, What } from "./model";
import { peopleHref, serializePeople, type PeopleState } from "./query";
import { days, fateOf, finished, iconOf, isClients, isLast, limitText, people, piecesOf, reasonLabel, type Row, type Tone } from "./words";

const TONE: Record<Tone, string> = {
  good: "color-mix(in oklab, var(--status-success) 74%, var(--card))", bad: "color-mix(in oklab, var(--status-danger) 74%, var(--card))",
  moved: "var(--primary)", quiet: "color-mix(in oklab, var(--muted-foreground) 42%, var(--card))",
};
/** Five reasons are enough to understand; the others are still counted. */
const MOST_REASONS = 5;
export type HrefOf = (column: ProcessColumn, what?: What) => string;

function Box({ icon, title, detail, flows = false, children }: { /** One of several that fall in columns, each as tall as it needs. */ flows?: boolean; icon?: ReactNode; title: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return <section className={cn("flex min-w-0 flex-col rounded-[20px] bg-background p-[18px]", flows && "mb-3.5 break-inside-avoid last:mb-0")}>
    <h4 className="flex items-center gap-2 text-[15px] leading-snug font-semibold [&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:text-primary-text">{icon}<span className="min-w-0 wrap-anywhere">{title}</span></h4>
    {detail && <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{detail}</p>}
    {children}
  </section>;
}
/** How a total splits: one bar, and each part with its word and its figure. */
function Split({ rows }: { rows: (Row & { href?: string })[] }) {
  if (!rows.length) return null;
  return <>
    <div aria-hidden="true" className="mt-4 mb-2.5 flex h-3 gap-[3px] overflow-hidden rounded-full">{rows.map(({ label, value, tone }) => <span key={label} className="min-w-1 rounded-[3px]" style={{ flex: `${value} 0 0`, background: TONE[tone] }} />)}</div>
    <ul>{rows.map(({ label, value, tone, href }) => <li key={label} className="flex min-h-[31px] items-center gap-2.5 text-sm">
      <span aria-hidden="true" className="size-[9px] shrink-0 rounded-[3px]" style={{ background: TONE[tone] }} /><span className="min-w-0 flex-1">{label}</span>
      <Figure href={href ?? null} label={`Ver ${people(value)}: ${label.toLowerCase()}`} className="font-semibold tabular-nums">{number.format(value)}</Figure>
    </li>)}</ul>
  </>;
}

function Fate({ column, href }: { column: ProcessColumn; href: HrefOf }) {
  const reasons = column.reasons.slice(0, MOST_REASONS), others = column.reasons.slice(MOST_REASONS).reduce((sum, reason) => sum + reason.people, 0);
  return <Box title={column.arrived === 1 ? "Qué pasó con la persona que llegó" : `Qué pasó con las ${number.format(column.arrived)}`}>
    <Split rows={fateOf(column).map(({ what, ...row }) => ({ ...row, href: href(column, what) }))} />
    {reasons.length > 0 && <div className="mt-2 border-t pt-2">
      <h5 className="text-[13px] text-muted-foreground">Por qué salieron</h5>
      <ul className="text-sm">{[...reasons.map(reason => [reasonLabel(reason), reason.people] as const), ...(others ? [["Otros motivos", others] as const] : [])].map(([label, count]) =>
        <li key={label} className="flex min-h-7 items-center gap-3"><span className="min-w-0 flex-1 text-muted-foreground">{label}</span><span className="font-medium tabular-nums">{number.format(count)}</span></li>)}</ul>
    </div>}
  </Box>;
}

/** How many business days each one stayed; orange from the limit on, which is when the board calls them stalled. */
function Time({ column, href }: { column: ProcessColumn; href: HrefOf }) {
  const { limit, days: bars, over_limit: over } = column, gone = finished(column), oneLimit = limit.min === limit.max, most = Math.max(1, ...bars.map(bar => bar.people));
  const limitAt = oneLimit ? bars.findIndex(bar => bar.days >= limit.max) : -1;
  return <Box title="Cuánto tiempo pasan aquí" detail={gone === 0 ? "Todavía nadie ha salido de esta columna."
    : over === 0 ? "Nadie llegó a tu límite." : <><Figure href={href(column, "over_limit")} label={`Ver ${people(over)} que llegaron al límite`} className="font-semibold text-foreground">{`${number.format(over)} de ${number.format(gone)}`}</Figure> {over === 1 ? "llegó" : "llegaron"} a tu límite o lo pasaron.</>}>
    {gone > 0 && <figure className="mt-4 flex min-h-32 flex-1 flex-col">
      <div aria-hidden="true" className="relative flex min-h-24 flex-1 items-end gap-1">
        {bars.map((bar, index) => <div key={bar.days} className="flex h-full flex-1 flex-col items-center justify-end">
          <span title={`${days(bar.days)}${bar.open ? " o más" : ""}: ${people(bar.people)}`} className="w-full max-w-9 rounded-t-md rounded-b-[3px]" style={{ height: `${bar.people / most * 82}%`, minHeight: 3, background: limitAt >= 0 && index >= limitAt ? "var(--hot-band)" : "color-mix(in oklab, var(--primary) 50%, var(--card))" }} />
        </div>)}
        {limitAt >= 0 && <span className="absolute inset-y-0 border-l-[1.5px] border-dashed border-muted-foreground" style={{ left: `${limitAt / bars.length * 100}%` }}><span className="absolute -top-1 left-1.5 text-[12.5px] font-semibold whitespace-nowrap">{limitText(limit)}</span></span>}
      </div>
      <div aria-hidden="true" className="mt-1.5 flex gap-1 text-center text-xs text-muted-foreground tabular-nums">{bars.map(bar => <span key={bar.days} className="flex-1">{`${bar.days}${bar.open ? "+" : ""}`}</span>)}</div>
      <figcaption className="mt-1 text-xs text-muted-foreground">Días hábiles{oneLimit ? "" : `. Tu límite cambia entre vacantes: de ${limitText(limit)}`}</figcaption>
      <ul className="sr-only">{bars.filter(bar => bar.people > 0).map(bar => <li key={bar.days}>{`${days(bar.days)}${bar.open ? " o más" : ""}: ${people(bar.people)}`}</li>)}</ul>
    </figure>}
  </Box>;
}

/** Who is there today, the ones who wait the longest first. Names are read only for the column that is open, and the reading is recorded. */
function Who({ column, state }: { column: ProcessColumn; state: PeopleState }) {
  const last = isLast(column), count = last ? column.hired : column.here_now, what: What = last ? "hired" : "here_now";
  const everybody = column.arrived || count;
  return <Box title={last ? (count === 1 ? "La persona contratada" : `Las ${number.format(count)} contratadas`) : `Están aquí hoy: ${number.format(count)}`}
    detail={!last && column.stalled > 0 && <Figure href={peopleHref({ ...state, what: "stalled" })} label={`Ver ${plural(column.stalled, "persona detenida", "personas detenidas")}`} className="font-semibold text-(--hot)">{plural(column.stalled, "detenida", "detenidas")}</Figure>}>
    {count > 0 ? <Names count={count} state={{ ...state, what, ...(last ? {} : { sort: "business_days", order: "desc" as const }) }} /> : <p className="mt-2 text-sm text-muted-foreground">{last ? "Todavía nadie." : "Nadie está aquí ahora."}</p>}
    {everybody > 0 && <Link href={peopleHref({ ...state, ...(column.arrived ? {} : { what }) })} className="mt-auto inline-flex min-h-11 items-center gap-0.5 self-start rounded-md text-sm font-semibold text-primary-text outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
      {everybody === 1 ? "Ver a la persona" : `Ver a las ${number.format(everybody)} personas`}<ChevronRight aria-hidden="true" className="size-4" />
    </Link>}
  </Box>;
}
function Names({ count, state }: { count: number; state: PeopleState }) {
  const query = serializePeople(state), key = query.toString();
  const names = useSection(() => together(loadProcessPeopleAction, { query: Object.fromEntries(query), few: true }), state, key);
  const items = names.stale ? null : names.data?.items;
  if (names.status === "failed") return <p role="alert" className="mt-2 text-sm text-muted-foreground">No pudimos leer los nombres. <Button type="button" variant="link" className="h-auto p-0" onClick={names.retry}>Reintentar</Button></p>;
  if (!items) return <div role="status" aria-label="Cargando los nombres" className="mt-2">{Array.from({ length: Math.min(3, count) }, (_, index) => <div key={index} aria-hidden="true" className="flex h-12 items-center gap-2.5"><Skeleton className="size-[30px] rounded-full" /><Skeleton className="h-3.5 w-32" /></div>)}</div>;
  return <ul className="mt-2 divide-y">{items.map(({ participation_id: id, candidate, vacancy, business_days: waited, too_long: late }) => {
    const name = candidate.full_name.trim() || "Candidato sin nombre";
    return <li key={id} className="flex min-h-12 items-center gap-2.5 py-1.5 text-sm">
      <span aria-hidden="true" className="grid size-[30px] shrink-0 place-items-center rounded-full bg-muted text-[11.5px] font-semibold">{initials(name)}</span>
      <span className="min-w-0 flex-1 leading-tight"><span className="block truncate">{name}</span><span className="block truncate text-[13px] text-muted-foreground">{vacancy.title?.trim() || "Vacante sin título"}</span></span>
      {waited !== null && state.what === "here_now" && <b className={cn("shrink-0 font-semibold tabular-nums", late && "text-(--hot)")}>{waited === 0 ? "Hoy" : days(waited)}</b>}
    </li>;
  })}</ul>;
}

/** A column, opened: what happened with those who arrived, how long they stay, who is there, and what came of everything configured in it. */
export function ColumnDetail({ column, next, vacancies, state, bare = false }: { column: ProcessColumn; next?: string; /** Of the whole process. */ vacancies: number; state: PeopleState; /** On a phone the river already names it. */ bare?: boolean }) {
  const id = useId(), Icon = iconOf(column), last = isLast(column);
  const href: HrefOf = (one, what) => peopleHref({ ...state, column: one.key, ...(what ? { what } : {}) });
  const facts = [
    last ? "La última columna: la plaza queda cubierta." : `${people(column.arrived)} ${column.arrived === 1 ? "llegó" : "llegaron"} aquí en este periodo.`,
    column.came_back > 0 && `${number.format(column.came_back)} ${column.came_back === 1 ? "ya había pasado por aquí y regresó" : "ya habían pasado por aquí y regresaron"}.`,
    column.vacancies < vacancies && `Está en ${number.format(column.vacancies)} de tus ${number.format(vacancies)} vacantes.`,
    column.retired && "Ya no está en tu proceso; aquí queda lo que pasó.",
  ].filter(Boolean).join(" ");
  const configured = [
    ...(column.steps.length ? [<Box flows key="steps" icon={<ListOrdered aria-hidden="true" />} title="Sus pasos" detail="Cuántas pasaron por cada uno y cuánto tardan.">
      <ul className="mt-2.5">{column.steps.map(step => <li key={step.name} className="flex min-h-[31px] items-center gap-3 text-sm"><span className="min-w-0 flex-1 wrap-anywhere">{step.name}</span>
        <span className="shrink-0 tabular-nums"><b className="font-semibold">{number.format(step.people)}</b>{step.median_business_days !== null && <span className="text-muted-foreground"> · {days(step.median_business_days).toLowerCase()}</span>}</span></li>)}</ul>
    </Box>] : []),
    ...piecesOf(column, next).map(piece => <Box flows key={piece.id} icon={<piece.icon aria-hidden="true" />} title={piece.title} detail={piece.detail}>
      <Split rows={piece.rows} />
      {piece.notes.length > 0 && <div className="mt-2.5 grid gap-1 text-sm text-pretty">{piece.notes.map(note => <p key={note}>{note}</p>)}</div>}
    </Box>),
  ];
  // One thing alone goes with the facts, two by two, instead of leaving the rest of its row empty.
  const lonely = configured.length === 1;
  return <section aria-labelledby={id} className={cn("@container", bare ? "px-1 pt-1 pb-3" : "p-6")}>
    <header className={cn("flex items-center gap-3.5", bare ? "mb-2.5 rounded-xl bg-background px-3.5 py-2.5" : "pb-[18px]")}>
      {!bare && <span aria-hidden="true" className={cn("grid size-11 shrink-0 place-items-center rounded-[15px]", isClients(column) ? "bg-primary text-primary-foreground" : "bg-muted")}><Icon className="size-5" /></span>}
      <div className="min-w-0"><h3 id={id} className={bare ? "sr-only" : "text-lg font-semibold tracking-tight wrap-anywhere"}>{column.name}</h3><p className="text-sm text-pretty text-muted-foreground">{facts}</p></div>
    </header>
    <div className={cn("grid gap-3.5", !bare && (lonely ? "@3xl:grid-cols-2" : "@3xl:grid-cols-2 @3xl:[&>:last-child:nth-child(odd)]:col-span-2 @5xl:grid-cols-3 @5xl:[&>:last-child:nth-child(odd)]:col-span-1"))}>
      {column.arrived > 0 && (!last || fateOf(column).length > 1) && <Fate column={column} href={href} />}
      {!last && column.arrived > 0 && <Time column={column} href={href} />}
      <Who column={column} state={{ ...state, column: column.key }} />
      {lonely && configured}
    </div>
    {/* What was configured falls in columns: pieces say very different amounts, and side by side the short ones would be mostly empty. */}
    {configured.length > 1 && <div className={cn("pt-3.5", !bare && "@3xl:columns-2 @3xl:gap-3.5", !bare && configured.length > 2 && "@5xl:columns-3")}>{configured}</div>}
  </section>;
}
