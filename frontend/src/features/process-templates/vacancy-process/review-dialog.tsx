"use client";

import { useState, type ReactNode } from "react";
import { CalendarDays, CircleSlash2, Undo2, UserCheck, Users, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Definition } from "../definition";
import type { Impact, Move } from "./model";

type People = Impact["moves"][number]["people"];
const SHOWN = 3;
/** «Mariana Ríos y Diego Sosa»; of many, the first ones and how many more. */
export function namesOf(people: People): string {
  const names = people.slice(0, people.length > SHOWN + 1 ? SHOWN : SHOWN + 1).map(person => person.full_name), rest = people.length - names.length;
  return new Intl.ListFormat("es-MX", { type: "conjunction" }).format(rest > 0 ? [...names, `${rest} más`] : names);
}
const many = (people: People, one: string, more: string) => people.length === 1 ? one : more;

/** Where they were just before that column: the closest one that stays, and never one that hires. */
export function suggested(before: Definition, now: Definition, from: string, to: readonly string[]): string {
  const at = before.columns.findIndex(column => column.id === from), earlier = before.columns.slice(0, Math.max(0, at)).reverse();
  for (const column of earlier) { const same = now.columns.find(one => one.id === column.id); if (same && to.includes(same.key)) return same.key; }
  return to[0] ?? "";
}

/** Before saving: whom it touches, by their name, and where those of a column that goes away are sent. It is the last thing said before it happens. */
export function ReviewDialog({ impact, before, now, onDecide }: { impact: Impact; before: Definition; now: Definition; /** Null: keep changing. */ onDecide: (moves: Move[] | null) => void }) {
  const [places, setPlaces] = useState<Record<string, string>>(() => Object.fromEntries(impact.moves.map(({ from, to }) => [from.id, suggested(before, now, from.id, to)])));
  const nameOf = (key: string) => now.columns.find(column => column.key === key)?.name ?? "";
  return <Dialog open onOpenChange={open => { if (!open) onDecide(null); }}>
    <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-xl">
      <DialogHeader><DialogTitle>Esto toca a personas que ya están</DialogTitle><DialogDescription>Nadie más cambia de columna, y no les llega ningún correo.</DialogDescription></DialogHeader>
      <ul className="-mx-1 flex min-h-0 flex-col gap-2.5 overflow-y-auto px-1 py-1">
        {impact.moves.map(({ from, people, to }) => { const options = to.map(key => ({ value: key, label: `Pasan a «${nameOf(key)}»`.replace("Pasan", many(people, "Pasa", "Pasan")) })); return <Row key={from.id} icon={Users} main title={<><b>{namesOf(people)}</b> {many(people, "está", "están")} en «{from.name}», que quitaste</>} detail="Elige a dónde. Queda en su historial.">
          <Select items={options} value={places[from.id]} onValueChange={value => { if (value) setPlaces({ ...places, [from.id]: value }); }}>
            <SelectTrigger aria-label={`A dónde ${many(people, "pasa", "pasan")} de «${from.name}»`} className="mt-2.5 w-full max-w-88 rounded-xl px-3 text-base font-medium data-[size=default]:h-11 md:data-[size=default]:h-10"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>{options.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent>
          </Select></Row>; })}
        {impact.interviews_missing.map(({ column, people }) => <Row key={`i${column}`} icon={CalendarDays} title={<>A <b>{namesOf(people)}</b> {many(people, "le", "les")} falta agendar la entrevista de «{nameOf(column)}»</>} detail={`${many(people, "Aparece", "Aparecen")} en «Por agendar» de tu calendario.`} />)}
        {impact.approvals_closed.map(({ column, people }) => <Row key={`a${column}`} icon={UserCheck} title={<>Se cancela la pregunta por <b>{namesOf(people)}</b> en «{nameOf(column)}»</>} detail="El encargado ya no la verá en su bandeja." />)}
        {impact.not_applicable.map(({ column, people }) => <Row key={`n${column}`} icon={CircleSlash2} title={<>«{nameOf(column)}» no aplica para <b>{namesOf(people)}</b></>} detail={`Ya ${many(people, "pasó", "pasaron")} de ahí. ${many(people, "Se queda", "Se quedan")} donde ${many(people, "está", "están")}.`} />)}
        {impact.recovery.map(({ from, to, people }) => <Row key={`r${from.id}`} icon={Undo2} title={<>Si recuperas a <b>{namesOf(people)}</b>, {many(people, "vuelve", "vuelven")} a «{nameOf(to)}»</>} detail={`${many(people, "Salió", "Salieron")} de «${from.name}», que quitaste.`} />)}
      </ul>
      <DialogFooter><Button type="button" variant="outline" className="h-10 max-md:h-12" onClick={() => onDecide(null)}>Seguir cambiando</Button>
        <Button type="button" className="h-10 max-md:h-12" onClick={() => onDecide(impact.moves.map(({ from }) => ({ from: from.id, to: places[from.id] })))}>Guardar</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

const Row = ({ icon: Icon, main, title, detail, children }: { icon: LucideIcon; /** It asks for something. */ main?: boolean; title: ReactNode; detail: string; children?: ReactNode }) => <li className={`flex gap-3 rounded-2xl px-4 py-3.5 text-[15px] leading-snug ${main ? "bg-card ring-1 ring-border" : "bg-muted/60"}`}>
  <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-text" /><div className="min-w-0 flex-1"><p className="text-pretty [&_b]:font-semibold">{title}</p><p className="mt-0.5 text-sm text-pretty text-muted-foreground">{detail}</p>{children}</div></li>;
