"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type Ref } from "react";
import { cn } from "cn";
import { CalendarDays, Check, ChevronRight, Mail, UserSearch } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { failureText, saveClosing } from "../api";
import { calendarDay, clock, dayParts } from "../dates";
import { answered, givenName, listNames, MAX_COMMENT, MAX_DAYS, visible, workingDays, type Batch, type Me, type Submission } from "../model";
import { buzz, useZone } from "./hooks";
import { BigButton, DrawnMark, PersonAvatar, Verdict } from "./parts";
import { InlineError, Suggestions } from "./sheets";

const SAVE_AFTER_MS = 500;

/** The end of the visit: what was answered, until when it can change, and what the client can still add. */
export function DoneView({ batch, items, me, headingRef, onOpen, onBatch, onExpired, pending }: {
  batch: Batch; items: Submission[]; me: Me; headingRef?: Ref<HTMLHeadingElement>; onOpen: (id: string) => void; onBatch: (next: Batch) => void; onExpired: () => void; pending: number;
}) {
  const zone = useZone();
  const people = visible(items).filter(answered);
  const recruiter = givenName(batch.recruiter_name);
  const approved = people.filter(item => item.status === "approved").map(item => givenName(item.candidate_name));
  const open = people.filter(item => item.can_change && item.effective_at).map(item => item.effective_at as string).sort().at(-1);

  return <div className="mx-auto w-full max-w-[42.5rem] px-5 pt-2 pb-10 @xl:max-w-[45rem] @xl:px-10 @xl:pt-8">
    <div className="mt-4"><DrawnMark yes large /></div>
    <h1 ref={headingRef} tabIndex={-1} className="mt-4.5 text-[28px] leading-[1.15] font-semibold tracking-tight outline-none">Listo, {givenName(me.contact_name)}</h1>
    <p className="mt-2 text-[15px] text-pretty text-muted-foreground tabular-nums">{open ? `Puedes cambiarlas hasta las ${clock(open, zone)}, cuando ${recruiter} las recibe.` : `${recruiter} ya recibió tus respuestas.`}</p>
    <ul className="mt-5.5 rounded-2xl bg-card ring-1 ring-border @xl:bg-background">{people.map(item => <li key={item.id} className="flex items-center gap-3 py-3 pr-2 pl-4 not-first:border-t not-first:border-border">
      <PersonAvatar name={item.candidate_name} answer={item.status} />
      <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold break-words">{item.candidate_name}</span><Verdict status={item.status} /></span>
      <button type="button" onClick={() => onOpen(item.id)} aria-label={item.can_change ? `Cambiar la respuesta sobre ${givenName(item.candidate_name)}` : `Ver a ${givenName(item.candidate_name)}`} className="inline-flex min-h-11 items-center rounded-md px-2.5 font-semibold text-primary-text outline-none focus-visible:pf-focus-outline active:opacity-70">{item.can_change ? "Cambiar" : "Ver"}</button>
    </li>)}</ul>

    {me.can_decide && <Closing batch={batch} recruiter={recruiter} withDays={approved.length > 0} zone={zone} onBatch={onBatch} onExpired={onExpired} />}

    <section className="mt-7.5"><h2 className="text-[19px] leading-snug font-semibold tracking-[-0.01em]">Lo que sigue</h2>
      <ul className="mt-3 grid gap-3 [&_svg]:mt-0.5 [&_svg]:size-5 [&_svg]:flex-none [&_svg]:text-primary-text">
        {approved.length > 0
          ? <li className="flex gap-3"><CalendarDays aria-hidden="true" /><span>{recruiter} te escribe para acordar la entrevista con {listNames(approved)}.</span></li>
          : <li className="flex gap-3"><UserSearch aria-hidden="true" /><span>{recruiter} busca otros perfiles con lo que le contaste.</span></li>}
        <li className="flex gap-3"><Mail aria-hidden="true" /><span>Te avisa por correo. No tienes que volver a entrar.</span></li>
      </ul></section>
    {pending > 0 && <Link href="/portal/envios" prefetch={false} className="pf-portal-press mt-7.5 flex min-h-16 items-center gap-3 rounded-2xl bg-brand-selected px-4 py-3 font-semibold text-brand-selected-foreground ring-1 ring-brand-selected-edge outline-none focus-visible:pf-focus-outline"><span className="flex-1">{pending === 1 ? "Tienes otro grupo por responder" : `Tienes otros ${pending} grupos por responder`}</span><ChevronRight aria-hidden="true" className="size-5 flex-none" /></Link>}
    <p className="mt-5"><Link href="/portal/vacantes" prefetch={false} className="inline-flex min-h-11 items-center gap-1 rounded-md font-semibold text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline">Ver cómo van tus vacantes<ChevronRight aria-hidden="true" className="size-4.5" /></Link></p>
  </div>;
}

type Saving = "idle" | "saving" | "saved" | "failed";

/** Days and note belong together on the server, so each save sends both. Days save themselves; the note has its button. */
function Closing({ batch, recruiter, withDays, zone, onBatch, onExpired }: { batch: Batch; recruiter: string; withDays: boolean; zone: string; onBatch: (next: Batch) => void; onExpired: () => void }) {
  const today = calendarDay(new Date(), zone);
  const [days, setDays] = useState(() => batch.availability_days.filter(day => day >= today));
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(batch.client_note);
  const [writing, setWriting] = useState(false);
  const [daysState, setDaysState] = useState<Saving>("idle");
  const [noteState, setNoteState] = useState<Saving>("idle");
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const latest = useRef({ days, note: sent });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef(false);

  // One request at a time and always with the newest values: two quick taps cannot arrive in the wrong order.
  const save = () => {
    pending.current = false;
    const run = queue.current.then(async () => {
      const result = await saveClosing(batch.id, latest.current.days, latest.current.note);
      if (result.ok) onBatch(result.data);
      else if (result.code === "unauthenticated") onExpired();
      return result;
    });
    queue.current = run;
    return run;
  };
  const saveDays = async () => {
    setDaysState("saving");
    const result = await save();
    if (!pending.current) setDaysState(result.ok ? "saved" : "failed");
  };
  const saveDaysRef = useRef(saveDays);
  useEffect(() => { saveDaysRef.current = saveDays; });
  // Leaving the page half a second after a tap must not lose it.
  useEffect(() => () => { clearTimeout(timer.current); if (pending.current) void saveDaysRef.current(); }, []);

  const toggle = (day: string) => {
    const next = days.includes(day) ? days.filter(entry => entry !== day) : [...days, day].sort();
    if (next.length > MAX_DAYS) return;
    buzz(6);
    setDays(next);
    latest.current.days = next;
    pending.current = true;
    setDaysState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveDaysRef.current(), SAVE_AFTER_MS);
  };
  const sendNote = async () => {
    const text = note.trim();
    if (!text) return field.current?.focus();
    const before = latest.current.note;
    latest.current.note = text;
    setNoteState("saving");
    setError(null);
    const result = await save();
    if (result.ok) { setSent(text); setNote(""); setWriting(false); setNoteState("saved"); return; }
    latest.current.note = before;
    setNoteState("failed");
    setError(failureText(result.code, "tu mensaje"));
  };
  const offered = [...new Set([...days, ...workingDays(today, MAX_DAYS)])].sort();

  return <>
    {withDays && <section className="mt-7.5"><h2 id={`${fieldId}-days`} className="text-[19px] leading-snug font-semibold tracking-[-0.01em]">¿Qué días puedes entrevistar?</h2>
      <p className="mt-1 text-[15px] text-muted-foreground">Toca los que quieras. {recruiter} propone la hora.</p>
      <div role="group" aria-labelledby={`${fieldId}-days`} className="mt-3.5 grid grid-cols-5 gap-2">{offered.map(day => {
        const { weekday, number, month, full } = dayParts(day);
        const on = days.includes(day);
        return <button key={day} type="button" aria-pressed={on} aria-label={full} onClick={() => toggle(day)} className={cn("min-h-18 rounded-2xl bg-card py-1.5 text-center text-sm leading-tight text-muted-foreground ring-1 ring-border outline-none ring-inset transition-[scale,background-color,box-shadow] duration-150 focus-visible:pf-focus-outline motion-safe:active:scale-[.94] motion-reduce:transition-none", on && "bg-brand-selected text-brand-selected-foreground ring-2 ring-primary")}>
          <span className="block capitalize">{weekday}</span><span className={cn("block text-[19px] font-semibold", !on && "text-foreground")}>{number}</span><span className="block text-xs">{month}</span></button>;
      })}</div>
      <div className="mt-2 min-h-6 text-sm text-muted-foreground" aria-live="polite">
        {daysState === "saving" && <span className="inline-flex items-center gap-1.5"><Spinner aria-hidden="true" className="size-3.5" />Guardando</span>}
        {daysState === "saved" && <span className="inline-flex items-center gap-1.5"><Check aria-hidden="true" className="size-4 text-status-success" />{days.length ? "Guardado" : "Guardado, sin días elegidos"}</span>}
        {daysState === "failed" && <span className="flex flex-wrap items-center gap-x-3"><InlineError>Tus días no se guardaron.</InlineError><button type="button" onClick={() => void saveDays()} className="min-h-11 rounded-md font-semibold text-primary-text outline-none focus-visible:pf-focus-outline">Reintentar</button></span>}
      </div></section>}

    <section className="mt-6">
      {sent && !writing
        ? <div className="pf-portal-rise rounded-2xl bg-muted px-4 py-3 text-[15px]"><span className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-muted-foreground">Tu mensaje para {recruiter}</span>
            <button type="button" onClick={() => { setNote(sent); setWriting(true); setNoteState("idle"); }} className="-my-2 min-h-11 rounded-md font-semibold text-primary-text outline-none focus-visible:pf-focus-outline">Cambiar</button></span>
            <span className="block break-words whitespace-pre-line">{sent}</span></div>
        : <><label htmlFor={fieldId} className="mb-2 block text-[15px] font-semibold">¿Algo más para {recruiter}? <span className="font-normal text-muted-foreground">Opcional</span></label>
            <Textarea ref={field} id={fieldId} maxLength={MAX_COMMENT} value={note} onChange={event => setNote(event.target.value)} placeholder="Escribe tu mensaje" className="max-h-52 min-h-22 resize-none rounded-2xl bg-input/55 px-4 py-3.5 text-base leading-snug md:text-base" />
            {withDays && <Suggestions options={["Prefiero por la mañana", "Que sea por videollamada"]} onPick={text => { setNote(value => value.trim() ? `${value.trim()} ${text}` : text); field.current?.focus(); }} />}
            {error && <div className="mt-2.5"><InlineError>{error}</InlineError></div>}
            <BigButton variant="outline" className="mt-3 w-full bg-card" disabled={noteState === "saving"} aria-busy={noteState === "saving"} onClick={() => void sendNote()}>{noteState === "saving" && <Spinner aria-hidden="true" />}{noteState === "saving" ? "Enviando" : "Enviar mensaje"}</BigButton></>}
      <span role="status" className="sr-only">{noteState === "saved" ? "Mensaje enviado" : ""}</span>
    </section>
  </>;
}
