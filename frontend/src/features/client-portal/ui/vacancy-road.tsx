"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { cn } from "cn";
import { CalendarDays, Check, ChevronRight, MessageSquare, Search, ThumbsUp } from "lucide-react";
import { clock, longDay } from "../dates";
import type { Me } from "../model";
import { firstStop, many, STOP_NAMES, STOPS, unnamedWords, type Path, type Presented, type Stop, type Unnamed, type VacancyDetail } from "../vacancies";
import { useZone } from "./hooks";
import { BigButton, PersonAvatar } from "./parts";
import { toneOf } from "./vacancy-list";

const ICONS = { searching: Search, reviewing: MessageSquare, with_you: ThumbsUp, advancing: CalendarDays, hired: Check } as const;

/** The same path as the one of the list, big, and who is in each moment. It opens where something waits for them. */
export function VacancyRoad({ path, stops, me, contact }: { path: Path; stops: NonNullable<VacancyDetail["stops"]>; me: Me; contact: string | null }) {
  const [stop, setStop] = useState<Stop>(() => firstStop(path)), panel = useId();
  return <section aria-label="Cómo va" className="overflow-hidden rounded-3xl bg-card ring-1 ring-border">
    <div role="group" aria-label="Los momentos de la vacante" className="grid grid-cols-5 px-1 pt-5 sm:px-5 sm:pt-6.5">{STOPS.map((name, index) => {
      const Icon = ICONS[name], on = name === stop, tone = toneOf(name), empty = path[name] === 0;
      return <button key={name} type="button" aria-pressed={on} aria-controls={panel} onClick={() => setStop(name)}
        className="group relative grid justify-items-center gap-2 rounded-2xl px-0.5 pb-4.5 text-center outline-none focus-visible:pf-focus-outline sm:gap-2.5">
        {index > 0 && <span aria-hidden="true" className="absolute top-6 right-[calc(50%+1.9rem)] max-[379px]:hidden left-[calc(-50%+1.9rem)] h-0.5 bg-border sm:top-[31px] sm:right-[calc(50%+2.6rem)] sm:left-[calc(-50%+2.6rem)]" />}
        <span aria-hidden="true" className={cn("relative grid size-12.5 place-items-center rounded-[17px] max-[379px]:size-11 transition-transform duration-200 ease-out sm:size-16 sm:rounded-[21px] motion-safe:group-hover:-translate-y-0.5 [&>svg]:size-5.5 sm:[&>svg]:size-6.5",
          tone === "yours" && !empty ? "bg-primary text-primary-foreground" : cn("bg-card shadow-xs ring-1 ring-border", tone === "done" && !empty && "text-status-success", empty && "text-muted-foreground"))}>
          <Icon /><span className={cn("absolute -top-2 -right-2 grid max-[379px]:-right-1.5 h-5.75 min-w-5.75 place-items-center rounded-full px-1.5 text-xs font-semibold tabular-nums ring-3 ring-card sm:h-6.5 sm:min-w-6.5 sm:text-[13px]", empty ? "bg-muted text-muted-foreground dark:bg-border" : "bg-foreground text-background")}>{path[name]}</span></span>
        <span className={cn("text-[clamp(10px,2.95vw,12px)] leading-tight font-semibold tracking-[-0.015em] sm:text-[14.5px]", on && "text-primary-text")}><span className="sr-only">{path[name]} </span>{STOP_NAMES[name]}</span>
        <span aria-hidden="true" className={cn("absolute inset-x-[16%] bottom-0 h-0.75 rounded-t-full", on && "bg-primary-text")} />
      </button>;
    })}</div>
    <div id={panel} key={stop} className="pf-portal-rise flex flex-col border-t border-border px-4.5 pt-4.5 pb-5 sm:min-h-56 sm:px-6 sm:pt-5 sm:pb-6"><Panel stop={stop} total={path[stop]} stops={stops} me={me} contact={contact} /></div>
  </section>;
}

const Title = ({ children, detail }: { children: ReactNode; detail?: string }) => <><h2 className="text-[17px] leading-snug font-semibold tracking-[-0.01em]">{children}</h2>{detail && <p className="mt-0.5 text-[15px] leading-snug text-pretty text-muted-foreground">{detail}</p>}</>;
const Nobody = ({ title, children }: { title: string; children: string }) => <div className="my-auto grid justify-items-center gap-1 px-2 py-7 text-center text-[15px]"><h2 className="font-semibold">{title}</h2><p className="text-pretty text-muted-foreground">{children}</p></div>;
const Others = ({ n, children }: { n: number; children: (n: number) => string }) => n > 0 ? <p className="mt-3 text-[15px] text-pretty text-muted-foreground">{children(n)}</p> : null;

function Panel({ stop, total, stops, me, contact }: { stop: Stop; total: number; stops: NonNullable<VacancyDetail["stops"]>; me: Me; contact: string | null }) {
  if (stop === "searching" || stop === "reviewing") {
    if (total === 0) return stop === "searching" ? <Nobody title="Nadie nuevo por ahora">Aquí aparecen en cuanto lleguen.</Nobody> : <Nobody title="A nadie por ahora">Aquí ves a quienes estamos conociendo.</Nobody>;
    const shown = stops[stop];
    return <><Title detail={shown ? "Todavía sin su nombre. Lo ves cuando te las presentemos." : "Te presentamos a quienes pasen nuestra revisión."}>{stop === "searching" ? many(total, "persona que encontramos", "personas que encontramos") : many(total, "persona que estamos conociendo", "personas que estamos conociendo")}</Title>
      {shown && <Unnameds people={shown} total={total} />}</>;
  }
  const people = stops[stop], rest = total - people.length;
  if (stop === "with_you") {
    if (total === 0) return <Nobody title="Nada espera tu respuesta">Te escribimos cuando tengamos a alguien que presentarte.</Nobody>;
    const mine = people.find(person => person.batch_id);
    return <><Title detail={mine ? undefined : "Se las presentamos a alguien más de tu equipo."}>{!mine || !me.can_decide ? many(total, "persona por responder", "personas por responder") : total === 1 ? "1 persona espera tu respuesta" : `${total} personas esperan tu respuesta`}</Title>
      <People people={people} />
      {mine && <BigButton nativeButton={false} className="mt-4 w-full sm:w-auto sm:self-start sm:px-6" render={<Link href={`/portal/envios/${mine.batch_id}`} prefetch={false} />}>{me.can_decide ? total === 1 ? "Ver y responder" : "Verlas y responder" : total === 1 ? "Ver a esta persona" : "Verlas"}</BigButton>}</>;
  }
  if (stop === "advancing") {
    if (total === 0) return <Nobody title="Sin entrevistas por ahora">Cuando te interese alguien, aquí queda la fecha.</Nobody>;
    return <><Title>{many(total, "persona en entrevistas", "personas en entrevistas")}</Title><People people={people} pending={`${contact ?? "Tu reclutador"} te propone la fecha`} />
      <Others n={rest}>{n => people.length === 0 ? "Todavía no te las presentamos." : `Y ${n} más que todavía no te presentamos.`}</Others></>;
  }
  if (total === 0) return <Nobody title="Todavía nadie">Aquí queda quien se quede con el puesto.</Nobody>;
  return <><Title>{many(total, "persona contratada", "personas contratadas")}</Title><People people={people} /><Others n={people.length ? rest : 0}>{n => `Y ${n} más.`}</Others></>;
}

const GRID = "mt-3.5 grid grid-cols-[minmax(0,1fr)] gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(14.75rem,1fr))]";

function Unnameds({ people, total }: { people: Unnamed[]; total: number }) {
  const said = people.map(unnamedWords).filter(words => words !== null);
  if (said.length === 0) return null;
  return <><ul className={GRID}>{said.map((words, index) => <li key={index} className="rounded-2xl bg-foreground/5 px-4 py-3.5"><span className="block text-[15px] leading-snug font-semibold break-words">{words.title}</span>{words.detail && <span className="mt-0.5 block text-sm leading-snug text-pretty break-words text-muted-foreground">{words.detail}</span>}</li>)}</ul>
    <Others n={total - said.length}>{n => `Y ${n} más.`}</Others></>;
}

/** Whoever they received opens; somebody presented to another person of their team is only named. */
function People({ people, pending }: { people: Presented[]; pending?: string }) {
  const zone = useZone();
  if (people.length === 0) return null;
  return <ul className={GRID}>{people.map((person, index) => {
    const line = person.interview_at ? `${longDay(person.interview_at, zone).replace(/^./, first => first.toLocaleUpperCase("es-MX"))}, ${clock(person.interview_at, zone)}` : pending ?? person.title;
    const row = "flex min-h-17 items-center gap-3 rounded-2xl px-3.5 py-3 ring-1 ring-border ring-inset";
    const body = <><PersonAvatar name={person.name} /><span className="min-w-0 flex-1"><span className="block text-[15px] leading-snug font-semibold break-words">{person.name}</span>{line && <span className="mt-0.5 block text-sm leading-snug text-pretty break-words text-muted-foreground">{line}</span>}</span></>;
    return <li key={person.submission_id ?? index}>{person.batch_id && person.submission_id
      ? <Link href={`/portal/envios/${person.batch_id}?c=${person.submission_id}`} prefetch={false} className={cn("pf-portal-press h-full outline-none hover:ring-brand-selected-edge focus-visible:pf-focus-outline", row)}>{body}<ChevronRight aria-hidden="true" className="size-5 flex-none text-muted-foreground" /></Link>
      : <div className={cn("h-full", row)}>{body}</div>}</li>;
  })}</ul>;
}
