"use client";

import { useState, type Ref } from "react";
import { cn } from "cn";
import { Check, ChevronRight, CircleHelp, MessageSquare, X } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { longDay } from "../dates";
import { answered, givenName, startText, visible, waiting, type Batch, type Criterion, type Submission } from "../model";
import { useZone } from "./hooks";
import { PersonAvatar, RecruiterSays, Verdict } from "./parts";

export const RESULT = {
  met: { word: "Cumple", icon: Check, tone: "text-status-success" },
  unknown: { word: "Por confirmar", icon: CircleHelp, tone: "text-status-review" },
  not_met: { word: "No lo tiene", icon: X, tone: "text-muted-foreground" },
} as const;

/** From this many on, rows are compact and the unanswered ones come first. */
const MANY = 7;
const MAX_COMPARED = 5;

type Props = {
  batch: Batch; items: Submission[]; current?: string; morph?: string; onOpen: (id: string) => void; headingRef?: Ref<HTMLHeadingElement>; preview?: boolean;
};

/** The whole group before anyone in particular: who they are, what the recruiter thinks and how they compare. */
export function GroupView({ batch, items, current, morph, onOpen, headingRef, preview }: Props) {
  const Heading = preview ? "h4" : "h1";
  const zone = useZone();
  const people = visible(items);
  const gone = items.filter(item => item.status === "withdrawn");
  const done = people.filter(answered).length;
  const comparable = people.length > 1 && people.length <= MAX_COMPARED && people.some(item => item.checklist.length > 0);
  const row = (item: Submission) => <PersonRow key={item.id} item={item} compact={people.length >= MANY} active={current === item.id} morph={morph === item.id} onOpen={onOpen} />;
  const list = (rows: Submission[]) => people.length >= MANY
    ? <ul className="mt-3.5 overflow-hidden rounded-2xl bg-card ring-1 ring-border">{rows.map(row)}</ul>
    : <ul className="mt-3 grid gap-2.5">{rows.map(row)}</ul>;

  return <div className="mx-auto w-full max-w-[42.5rem] px-5 pt-2 pb-8">
    <Heading ref={headingRef} tabIndex={-1} className="text-[28px] leading-[1.15] font-semibold tracking-tight text-balance break-words outline-none">{people.length} {people.length === 1 ? "candidato" : "candidatos"} para {batch.vacancy_title}</Heading>
    <RecruiterSays className="mt-5" text={batch.message} author={batch.recruiter_name} />
    {people.length > 1 && <div className="mt-5.5 flex gap-1" aria-hidden="true">{people.map((item, index) => <span key={item.id} className="h-1 flex-1 overflow-hidden rounded-full bg-border">
      <span className={cn("block h-full origin-left rounded-full bg-primary transition-transform duration-450 ease-out motion-reduce:transition-none", index < done ? "scale-x-100" : "scale-x-0")} /></span>)}</div>}
    <p className="mt-2 text-sm text-muted-foreground tabular-nums">{progressText(batch, people.length, done, zone)}</p>

    {people.length >= MANY
      ? <Pages first={`Pendientes ${people.length - done}`} second={`Respondidos ${done}`} label="Cuáles ver" start={done === people.length ? "second" : "first"}
          a={people.some(waiting) ? list(people.filter(waiting)) : <Nothing>Ya respondiste a todos.</Nothing>} b={done ? list(people.filter(answered)) : <Nothing>Todavía no respondes a nadie.</Nothing>} />
      : comparable ? <Pages first="Uno por uno" second="Comparar" label="Cómo verlos" a={list(people)} b={<Compare items={people} onOpen={onOpen} />} /> : list(people)}

    {gone.length > 0 && <ul className="mt-4 grid gap-1 px-1 text-sm text-muted-foreground">{gone.map(item => <li key={item.id}>{givenName(item.candidate_name)} ya no está disponible.</li>)}</ul>}
  </div>;
}

function progressText(batch: Batch, total: number, done: number, zone: string): string {
  if (done === total) return total === 1 ? "Ya respondiste" : `Respondiste a los ${total}`;
  if (done > 0) return `Respondiste ${done} de ${total}`;
  if (!batch.due_at) return "Responde cuando puedas, uno por uno";
  const late = new Date(batch.due_at).getTime() < Date.now();
  return `${late ? "La fecha para responder era el" : "Tienes hasta el"} ${longDay(batch.due_at, zone)}`;
}

function Pages({ first, second, label, a, b, start = "first" }: { first: string; second: string; label: string; a: React.ReactNode; b: React.ReactNode; start?: string }) {
  const [page, setPage] = useState(start);
  return <Tabs value={page} onValueChange={value => setPage(String(value))} className="mt-5 gap-0">
    <TabsList aria-label={label} className="h-12! w-full">
      <TabsTrigger value="first" className="text-[15px] tabular-nums">{first}</TabsTrigger>
      <TabsTrigger value="second" className="text-[15px] tabular-nums">{second}</TabsTrigger>
    </TabsList>
    <TabsContent value="first" className="pf-portal-rise text-base">{a}</TabsContent>
    <TabsContent value="second" className="pf-portal-rise text-base">{b}</TabsContent>
  </Tabs>;
}

const Nothing = ({ children }: { children: React.ReactNode }) => <p className="mt-6 px-1 text-[15px] text-muted-foreground">{children}</p>;

/** The email says that there is a message; this says about whom. */
function News({ item }: { item: Submission }) {
  const last = item.messages.at(-1);
  if (last?.author_kind !== "recruiter") return null;
  const asked = item.messages.some(message => message.author_kind === "client_contact");
  return <span className="flex basis-full items-center gap-1.5 text-sm leading-snug font-semibold text-primary-text"><MessageSquare aria-hidden="true" className="size-[15px] flex-none" />{givenName(last.author_name)} te {asked ? "respondió" : "escribió"}</span>;
}

function PersonRow({ item, compact, active, morph, onOpen }: { item: Submission; compact: boolean; active: boolean; morph: boolean; onOpen: (id: string) => void }) {
  const work = [item.candidate_role, item.candidate_current_employer && !item.candidate_role ? item.candidate_current_employer : null].filter(Boolean).join("");
  if (compact) return <li className="not-first:border-t not-first:border-border">
    <button type="button" onClick={() => onOpen(item.id)} aria-current={active ? "true" : undefined} className="flex min-h-16 w-full items-center gap-3 px-3.5 py-2 text-left outline-none hover:bg-muted/60 focus-visible:pf-focus-outline-inset active:bg-muted aria-[current]:bg-brand-selected">
      <PersonAvatar name={item.candidate_name} answer={item.status} morph={morph} className="size-10" />
      <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold break-words">{item.candidate_name}</span>
        <span className="block text-sm text-muted-foreground">{answered(item) ? <Verdict status={item.status} /> : shortResult(item.checklist) ?? work}</span><News item={item} /></span>
      <ChevronRight aria-hidden="true" className="size-5 flex-none text-muted-foreground" />
    </button>
  </li>;
  return <li><button type="button" onClick={() => onOpen(item.id)} aria-current={active ? "true" : undefined}
    className="pf-portal-press grid w-full grid-cols-[2.75rem_1fr_1.25rem] items-center gap-x-3 gap-y-1 rounded-2xl bg-card py-4 pr-3.5 pl-4 text-left ring-1 ring-border outline-none hover:shadow-md hover:ring-brand-selected-edge focus-visible:pf-focus-outline aria-[current]:bg-brand-selected aria-[current]:ring-brand-selected-edge">
    <PersonAvatar name={item.candidate_name} answer={item.status} morph={morph} />
    <span className="min-w-0"><span className="block text-[17px] leading-snug font-semibold break-words">{item.candidate_name}</span>
      {work && <span className="block text-[15px] leading-snug text-muted-foreground">{work}</span>}</span>
    <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
    {item.recruiter_note && <span className="col-start-2 col-end-4 mt-1.5 line-clamp-2 text-[15px] leading-normal text-pretty">{item.recruiter_note}</span>}
    <span className="col-start-2 col-end-4 mt-1.5 flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-muted-foreground tabular-nums empty:hidden">
      {answered(item) ? <Verdict status={item.status} /> : item.checklist.length > 0 && <><Dots items={item.checklist} />{gaps(item.checklist).map(text => <span key={text}>{text}</span>)}</>}
      <News item={item} />
    </span>
  </button></li>;
}

function Dots({ items }: { items: Criterion[] }) {
  return <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-flex gap-[3px]">{items.map((item, index) => <i key={index} className={cn("size-[7px] rounded-full", item.result === "met" ? "bg-status-success" : item.result === "unknown" ? "bg-linear-to-r from-status-review from-50% to-transparent to-50% ring-[1.5px] ring-status-review ring-inset" : "ring-[1.5px] ring-control-edge ring-inset")} />)}</span>
    Cumple {items.filter(item => item.result === "met").length} de {items.length}</span>;
}

/** What is missing matters more than what is there; two at most, so the row stays a summary. */
function gaps(items: Criterion[]): string[] {
  const open = [...items.filter(item => item.result === "not_met"), ...items.filter(item => item.result === "unknown")];
  const said = open.slice(0, 2).map(item => `${item.result === "not_met" ? "Le falta" : "Por confirmar"}: ${item.label.replace(/^[A-ZÁÉÍÓÚÑ](?=[a-záéíóúñ])/, letter => letter.toLocaleLowerCase("es-MX"))}`);
  return open.length > 2 ? [...said, `y ${open.length - 2} más`] : said;
}
const shortResult = (items: Criterion[]) => items.length === 0 ? null : gaps(items)[0] ?? "Cumple todo";

/** The same questions for everyone, so the difference between two people is one glance across. */
function Compare({ items, onOpen }: { items: Submission[]; onOpen: (id: string) => void }) {
  const labels = [...new Set(items.flatMap(item => item.checklist.map(criterion => criterion.label)))];
  const starts = items.some(item => item.candidate_can_start);
  const wide = items.length > 3;
  return <div tabIndex={wide ? 0 : undefined} role={wide ? "region" : undefined} aria-label={wide ? "Comparación, se desliza hacia los lados" : undefined}
    className="mt-3 overflow-x-auto rounded-2xl bg-card ring-1 ring-border outline-none focus-visible:pf-focus-outline">
    <table className={cn("w-full table-fixed border-collapse", wide && "min-w-[32rem]")}>
      <caption className="sr-only">Los candidatos frente a lo que pediste</caption>
      <thead><tr className="border-b border-border">{items.map(item => <th key={item.id} scope="col" className="px-1 py-3 align-top font-semibold">
        <button type="button" onClick={() => onOpen(item.id)} className="grid w-full justify-items-center gap-1.5 rounded-lg py-1 text-sm leading-tight font-semibold outline-none focus-visible:pf-focus-outline active:opacity-70"><PersonAvatar name={item.candidate_name} answer={item.status} /><span className="break-words">{givenName(item.candidate_name)}</span></button></th>)}</tr></thead>
      {labels.map(label => <tbody key={label} className="border-b border-border last:border-0">
        <tr><th scope="rowgroup" colSpan={items.length} className="px-4 pt-3.5 pb-0.5 text-left text-sm font-semibold">{label}</th></tr>
        <tr>{items.map(item => {
          const result = item.checklist.find(criterion => criterion.label === label)?.result;
          const mark = result && RESULT[result];
          return <td key={item.id} className="px-1.5 pt-1 pb-3.5 text-center align-top text-sm leading-tight">{mark ? <span className={cn("grid justify-items-center gap-0.5", mark.tone)}><mark.icon aria-hidden="true" className="size-[18px]" strokeWidth={2.4} />{mark.word}</span> : <span className="text-muted-foreground">Sin dato</span>}</td>;
        })}</tr></tbody>)}
      {starts && <tbody><tr><th scope="rowgroup" colSpan={items.length} className="px-4 pt-3.5 pb-0.5 text-left text-sm font-semibold">Puede empezar</th></tr>
        <tr>{items.map(item => <td key={item.id} className="px-1.5 pt-1 pb-3.5 text-center align-top text-sm leading-tight break-words">{item.candidate_can_start ? startText(item.candidate_can_start).replace("Puede empezar ", "").replace(/^./, letter => letter.toLocaleUpperCase("es-MX")) : <span className="text-muted-foreground">Sin dato</span>}</td>)}</tr></tbody>}
    </table>
  </div>;
}
