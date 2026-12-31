"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { ChevronRight, Search } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { initials } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import { accentAvatar } from "@/lib/accent";
import { findPeopleAction } from "../actions";
import { MAX_SEARCH, type Person, type Waiting } from "../model";
import { WaitingList } from "./side";
import { together } from "@/lib/reads/together";

const SEARCH_MS = 250;
const TITLE = "mt-5 mb-2 px-1 text-sm font-semibold text-muted-foreground";

/** Whom to interview: first who already waits for a time, then anybody active in a vacancy of this recruiter. */
export function ChooseDialog({ waiting, onClose, onWaiting, onPerson }: { waiting: readonly Waiting[]; onClose: () => void; onWaiting: (waiting: Waiting) => void; onPerson: (person: Person) => void }) {
  const [typed, setTyped] = useState(""), [people, setPeople] = useState<Person[] | null>(null), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0), generation = useRef(0), field = useRef<HTMLInputElement>(null);
  const search = typed.trim();
  useEffect(() => {
    const mine = ++generation.current;
    const timer = setTimeout(() => void reach(together(findPeopleAction, search)).then(result => {
      // Only the last thing written counts: a slow answer never replaces a newer one.
      if (mine !== generation.current) return;
      setFailed(!result.ok);
      setPeople(result.ok ? result.data.items : null);
    }), search ? SEARCH_MS : 0);
    return () => clearTimeout(timer);
  }, [search, attempt]);
  const known = new Set(waiting.map(entry => entry.candidate.participation_id)), others = people?.filter(person => search || !known.has(person.candidate.participation_id)) ?? [];
  // As tall with one result as with twenty: the field never moves while somebody writes in it.
  return <Dialog open onOpenChange={next => { if (!next) onClose(); }}><DialogContent initialFocus={field} className="flex h-[min(86dvh,40rem)] flex-col gap-0 p-0 text-base sm:max-w-md">
    <DialogHeader className="px-5 pt-5 pb-3"><DialogTitle>¿A quién entrevistas?</DialogTitle><DialogDescription>Los candidatos activos de tus vacantes.</DialogDescription></DialogHeader>
    <label className="mx-5 flex min-h-12 shrink-0 items-center gap-2.5 rounded-xl bg-input/55 px-3.5 focus-within:pf-focus-outline"><Search aria-hidden="true" className="size-4.5 shrink-0 text-muted-foreground" /><span className="sr-only">Buscar por nombre o vacante</span>
      <input ref={field} type="text" enterKeyHint="search" autoComplete="off" maxLength={MAX_SEARCH} value={typed} onChange={event => setTyped(event.target.value)} placeholder="Nombre o vacante" className="min-w-0 flex-1 bg-transparent py-2.5 text-base outline-none placeholder:text-muted-foreground" /></label>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      {!search && waiting.length > 0 && <><h3 className={TITLE}>Esperan que les pongas hora</h3><WaitingList waiting={waiting} picked={null} onPick={onWaiting} /></>}
      {(search || others.length > 0 || !people) && <h3 className={TITLE}>{search ? "Resultados" : waiting.length > 0 ? "Otros candidatos" : "Candidatos"}</h3>}
      <div aria-live="polite" aria-busy={people === null && !failed}>
        {failed ? <p className="px-1 text-[15px]">No pudimos buscar. <Button type="button" variant="outline" className="ml-1 min-h-11" onClick={() => setAttempt(value => value + 1)}>Reintentar</Button></p>
          : people === null ? <div className="grid gap-2"><span className="sr-only">Buscando</span>{[0, 1, 2].map(row => <Skeleton key={row} aria-hidden="true" className="h-15 rounded-2xl" />)}</div>
          : others.length > 0 ? <ul className="grid grid-cols-1 gap-0.5">{others.map(person => <li key={person.candidate.participation_id}><button type="button" onClick={() => onPerson(person)} className="flex min-h-15 w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 text-left outline-none hover:bg-muted focus-visible:pf-focus-outline">
              <Avatar aria-hidden="true" className="size-9"><AvatarFallback className={cn("text-xs", accentAvatar)}>{initials(person.candidate.full_name)}</AvatarFallback></Avatar>
              <span className="min-w-0 flex-1"><span className="block truncate text-[15px] leading-snug font-semibold">{person.candidate.full_name}</span><span className="line-clamp-2 text-[13px] leading-snug wrap-anywhere text-muted-foreground">{[person.vacancy.title, person.client?.name].filter(Boolean).join(" · ")}</span></span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></button></li>)}</ul>
          : search ? <p className="px-1 text-[15px] text-pretty text-muted-foreground">No encontramos a nadie activo con «{search}» en tus vacantes.</p>
          : waiting.length === 0 ? <p className="mt-5 px-1 text-[15px] text-pretty text-muted-foreground">Todavía no tienes candidatos activos. Cuando alguien se postule o lo agregues a una vacante, aparece aquí.</p> : null}
      </div></div>
  </DialogContent></Dialog>;
}
