import Link from "next/link";
import { cn } from "cn";
import { Check, ChevronRight } from "lucide-react";
import { longDay } from "../dates";
import { groupPeople, type Batch, type Me } from "../model";
import { inOrder, many, STOP_NAMES, STOPS, vacancyLine, type Home, type Path, type Stop, type Vacancy } from "../vacancies";
import { BigButton, PersonAvatar } from "./parts";

const ZONE = "America/Mexico_City";
const H2 = "text-xl leading-snug font-semibold tracking-[-0.01em]";

type WaitingGroup = Home["waiting"]["batches"][number];

/** «Responde antes del viernes 8 de enero», or that the day went by. */
export function dueText(due: string | null, now: Date): string {
  if (!due) return "Responde cuando puedas";
  return `${new Date(due) < now ? "Se esperaba tu respuesta el" : "Responde antes del"} ${longDay(due, ZONE)}`;
}

/** What waits for them comes first, and only one thing is big. Whoever may only look is not told that they are expected. */
export function WaitsForYou({ waiting, batches, me, now }: { waiting: Home["waiting"]; batches: Batch[]; me: Me; now: Date }) {
  const [first, ...rest] = waiting.batches;
  if (!first) return <section aria-label="Lo que te espera" className="flex items-center gap-4 rounded-3xl bg-card p-5 ring-1 ring-border sm:px-6">
    <span aria-hidden="true" className="grid size-12 flex-none place-items-center rounded-full bg-status-success/14 text-status-success"><Check className="size-6" strokeWidth={2.4} /></span>
    <div className="min-w-0"><h2 className="text-lg leading-snug font-semibold tracking-[-0.01em] sm:text-xl">No te falta nada</h2><p className="mt-0.5 text-[15px] leading-snug text-pretty text-muted-foreground">Te escribimos cuando haya alguien más para ti.</p></div>
  </section>;
  const names = batches.find(batch => batch.id === first.id)?.candidate_names?.slice(0, 3) ?? [];
  return <section aria-label="Lo que te espera">
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-4 rounded-3xl bg-primary p-5 text-primary-foreground sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-5.5 sm:px-6 sm:py-5.5">
      {names.length > 0 && <span aria-hidden="true" className="flex">{names.map((name, index) => <PersonAvatar key={index} name={name} className={cn("size-10 rounded-full bg-primary-foreground ring-3 ring-primary sm:size-12 [&>span]:bg-transparent [&>span]:text-primary", index > 0 && "-ml-2")} />)}</span>}
      <div className={cn("min-w-0", names.length === 0 && "col-span-2 sm:col-span-2")}>
        <h2 className="text-[19px] leading-tight font-semibold tracking-[-0.01em] text-balance sm:text-[21px]">{me.can_decide ? first.people === 1 ? "Te espera 1 persona" : `Te esperan ${first.people} personas` : `Hay ${many(first.people, "persona", "personas")} por ver`}</h2>
        <p className="mt-1 text-[15px] leading-snug text-pretty break-words">{first.vacancy_title}{me.can_decide && `. ${dueText(first.due_at, now)}`}</p>
      </div>
      <BigButton nativeButton={false} variant="secondary" className="col-span-2 bg-primary-foreground text-primary hover:bg-primary-foreground/90 sm:col-span-1 sm:min-h-12 sm:px-6" render={<Link href={`/portal/envios/${first.id}`} prefetch={false} />}>{first.people === 1 ? "Ver" : "Verlas"}</BigButton>
    </div>
    {rest.length > 0 && <ul aria-label="También te esperan" className="mt-3 divide-y divide-border rounded-3xl bg-card ring-1 ring-border">{rest.map(group => <WaitingRow key={group.id} group={group} decides={me.can_decide} now={now} />)}</ul>}
  </section>;
}

const WaitingRow = ({ group, decides, now }: { group: WaitingGroup; decides: boolean; now: Date }) => <li><Link href={`/portal/envios/${group.id}`} prefetch={false} className="flex min-h-16 items-center gap-3 rounded-3xl px-5 py-3 outline-none hover:bg-muted/60 focus-visible:pf-focus-outline sm:px-6">
  <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold break-words">{many(group.people, "persona", "personas")} para {group.vacancy_title}</span>{decides && <span className="mt-0.5 block text-sm text-muted-foreground">{dueText(group.due_at, now)}</span>}</span>
  <ChevronRight aria-hidden="true" className="size-5 flex-none text-muted-foreground" /></Link></li>;

/** The five moments in one line, each with how many people there are. */
export function VacancyPath({ path }: { path: Path }) {
  return <ol aria-label="Cómo va" className="grid grid-cols-5 max-sm:-mx-3.5">{STOPS.map((stop, index) => <li key={stop} className="relative grid justify-items-center gap-1.5 text-center">
    {index > 0 && <span aria-hidden="true" className="absolute top-4 right-[calc(50%+1.5rem)] left-[calc(-50%+1.5rem)] h-0.5 rounded-full bg-border sm:top-[17px]" />}
    <span className={cn("grid h-8.5 min-w-8.5 place-items-center rounded-xl px-1.5 text-[15px] tabular-nums sm:h-9 sm:min-w-9", TONES[path[stop] === 0 ? "none" : toneOf(stop)])}>{path[stop]}</span>
    <span className={cn("text-[clamp(10px,2.95vw,11.5px)] leading-tight font-medium tracking-[-0.01em] sm:text-[13px]", path[stop] > 0 && toneOf(stop) === "yours" ? "font-semibold text-primary-text" : "text-muted-foreground")}>{STOP_NAMES[stop]}</span>
  </li>)}</ol>;
}
const TONES = { none: "font-medium text-muted-foreground ring-1 ring-border ring-inset", ours: "bg-foreground/6 font-semibold", yours: "bg-primary font-semibold text-primary-foreground", done: "bg-status-success/14 font-semibold text-status-success" } as const;
/** Purple is what involves them; green, what is over. */
export const toneOf = (stop: Stop) => (stop === "with_you" || stop === "advancing" ? "yours" : stop === "hired" ? "done" : "ours");

export function VacancyList({ vacancies, today }: { vacancies: Vacancy[]; today: string }) {
  if (vacancies.length === 0) return null;
  return <section aria-labelledby="portal-vacancies" className="mt-9 sm:mt-11"><h2 id="portal-vacancies" className={H2}>{vacancies.length === 1 ? "Tu vacante" : "Tus vacantes"}</h2>
    <ul className="mt-3.5 grid grid-cols-[minmax(0,1fr)] gap-3">{inOrder(vacancies).map(vacancy => <li key={vacancy.id}>
      <Link href={`/portal/vacantes/${vacancy.id}`} prefetch={false} className={cn("pf-portal-press grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-4 rounded-3xl bg-card p-5 ring-1 ring-border outline-none hover:ring-brand-selected-edge focus-visible:pf-focus-outline sm:px-6 sm:py-5.5", vacancy.path && "lg:grid-cols-[minmax(0,18.75rem)_minmax(0,1fr)_auto] lg:gap-x-8")}>
        <span className="min-w-0"><span className="block text-[17px] leading-snug font-semibold tracking-[-0.01em] text-pretty break-words sm:text-lg">{vacancy.title}</span><span className="mt-0.5 block text-[15px] leading-snug text-pretty text-muted-foreground">{vacancyLine(vacancy, today)}</span></span>
        {vacancy.path && <div className="max-lg:order-last max-lg:col-span-2"><VacancyPath path={vacancy.path} /></div>}
        <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
      </Link></li>)}</ul></section>;
}

export function CoveredList({ covered }: { covered: Home["covered"] }) {
  if (covered.length === 0) return null;
  return <section aria-labelledby="portal-covered" className="mt-9 sm:mt-11"><h2 id="portal-covered" className={H2}>Ya cubiertas</h2>
    <ul className="mt-3.5 divide-y divide-border overflow-hidden rounded-3xl bg-card ring-1 ring-border">{covered.map(({ id, title, days }) => <li key={id}>
      <Link href={`/portal/vacantes/${id}`} prefetch={false} className="flex min-h-14 items-center gap-3.5 px-5 py-3 outline-none hover:bg-muted/60 focus-visible:pf-focus-outline sm:px-6">
        <Check aria-hidden="true" className="size-5 flex-none text-status-success" />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4"><span className="font-semibold break-words">{title}</span><span className="text-[15px] text-muted-foreground">{days === 0 ? "Cubierta el mismo día" : `Cubierta en ${many(days, "día", "días")}`}</span></span>
        <ChevronRight aria-hidden="true" className="size-5 flex-none text-muted-foreground" /></Link></li>)}</ul></section>;
}

/** What they were sent about one vacancy: the way back to every answer, also when nothing else is shown. */
export function SentGroups({ batches, vacancy }: { batches: Batch[]; vacancy: string }) {
  const sent = batches.filter(batch => batch.vacancy_id === vacancy);
  if (sent.length === 0) return null;
  return <section aria-labelledby="portal-sent" className="rounded-3xl bg-card px-5 py-4.5 ring-1 ring-border"><h2 id="portal-sent" className="text-[17px] leading-snug font-semibold">A quiénes te presentamos</h2>
    <ul className="mt-1 divide-y divide-border">{sent.map(batch => { const left = batch.total - batch.answered; return <li key={batch.id}>
      <Link href={`/portal/envios/${batch.id}`} prefetch={false} className="-mx-2 flex min-h-16 items-center gap-2 rounded-xl px-2 py-2.5 outline-none hover:bg-muted/60 focus-visible:pf-focus-outline">
        <span className="min-w-0 flex-1"><span className="block text-[15px] leading-snug font-semibold break-words">{groupPeople(batch) || many(batch.total, "candidato", "candidatos")}</span>
          <span className={cn("mt-0.5 block text-sm", left > 0 ? "font-medium text-primary-text" : "text-muted-foreground")}>{left === 0 ? "Ya respondiste" : batch.answered === 0 ? "Sin responder" : `Te ${left === 1 ? "falta" : "faltan"} ${left}`}</span></span>
        <ChevronRight aria-hidden="true" className="size-5 flex-none text-muted-foreground" /></Link></li>; })}</ul></section>;
}
