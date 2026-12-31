"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "cn";
import { AlertCircle, Check, Clock, Link2, Mail, MapPin, PencilLine, Phone, Plus, TriangleAlert, User, Video, X } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { givenName, initials, listNames } from "@/features/client-portal/model";
import { loadContactsAction } from "@/features/clients/actions";
import type { Contact } from "@/features/clients/model";
import { reach } from "@/features/clients/reach";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { accentAvatar } from "@/lib/accent";
import { changeAction, scheduleAction } from "../actions";
import { loadVacancySettingsAction } from "@/features/process-templates/actions";
import { consequence, draftOf, failureOf, HOURS, isSame, LENGTHS, offeredDays, otherOf, planOf, problemOf, whenOf, withoutEmail, type Draft, type Other, type Problem, type Subject } from "../form";
import { interviewSchema, MAX_MESSAGE, MAX_MINUTES, MAX_PLACE, type Interview, type Mode } from "../model";
import { clash, ends, hoursOf, OFFICE, place, starts } from "../state";
import { capital, clock, dayNumber, dayOf, duration, instant, longDay, minuteOf, nearDay, shortWeekday } from "../time";
import { together } from "@/lib/reads/together";

const WAYS: readonly { mode: Mode; label: string; icon: typeof Video; field: typeof Video; hint: string }[] = [
  { mode: "video", label: "Videollamada", icon: Video, field: Link2, hint: "Pega el enlace de Meet, Zoom o Teams" }, { mode: "in_person", label: "En persona", icon: MapPin, field: MapPin, hint: "Calle, número y ciudad" }, { mode: "phone", label: "Por teléfono", icon: Phone, field: Phone, hint: "Número al que se marca" },
];
const CHIP = "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-card px-3.5 text-[15px] font-medium ring-1 ring-border outline-none ring-inset hover:bg-muted/60 focus-visible:pf-focus-outline motion-safe:transition-[scale,background-color] motion-safe:active:scale-[.97] lg:min-h-10.5";
const ON = "bg-brand-selected font-semibold text-brand-selected-foreground ring-[1.5px] ring-brand-selected-edge hover:bg-brand-selected";
const BOX = "flex min-h-12 items-center gap-2.5 rounded-xl bg-input/55 px-3.5 focus-within:pf-focus-outline [&>svg]:size-4.5 [&>svg]:shrink-0 [&>svg]:text-muted-foreground";
const FIELD = "min-w-0 flex-1 bg-transparent py-2.5 text-base outline-none placeholder:text-muted-foreground lg:text-[15px]";

function Group({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  const id = useId();
  return <div role="group" aria-labelledby={id} className="mb-6 min-w-0"><h3 id={id} className="mb-2.5 flex flex-wrap items-baseline gap-x-2 text-[15px] font-semibold">{title}{note && <span className="text-sm font-medium text-muted-foreground tabular-nums">{note}</span>}</h3>{children}</div>;
}
/** One of a few, or some of them: the chosen one is said by more than its colour. */
function Chip({ on, onClick, children, icon }: { on: boolean; onClick: () => void; children: ReactNode; icon?: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={cn(CHIP, "[&>svg]:size-4 [&>svg]:shrink-0", on && ON)}>{icon ?? (on && <Check aria-hidden="true" strokeWidth={2.6} />)}{children}</button>;
}
const Wrong = ({ id, children }: { id?: string; children: ReactNode }) => <p id={id} role="alert" className="mt-2.5 flex items-start gap-1.5 text-sm leading-snug font-medium text-status-danger"><AlertCircle aria-hidden="true" className="mt-px size-4 shrink-0" />{children}</p>;

/** Puts a time to an interview, or changes it. On the right, the day it lands on. */
export function ScheduleForm({ subject, start, interviews, me, now, onClose, onDone, onCurrent }: {
  subject: Subject; /** An hour chosen before opening it. */ start?: { day: string; minute: number }; interviews: readonly Interview[]; me: string; now: Date;
  onClose: () => void; onDone: (interview: Interview, told: boolean) => void; /** Somebody else changed it meanwhile. */ onCurrent: (interview: Interview) => void;
}) {
  const [original] = useState(() => draftOf(subject, now));
  const [draft, setDraft] = useState<Draft>(() => start ? { ...original, ...start, freeHour: !HOURS.includes(start.minute) } : original);
  /** What the vacancy says never replaces what somebody has already chosen here. */
  const touched = useRef(new Set<string>());
  const [settingsFailed, setSettingsFailed] = useState(false), [withWhom, setWho] = useState(subject.with ?? null);
  const [contacts, setContacts] = useState<Contact[] | null>(subject.client ? null : []), [failed, setFailed] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [written, setWritten] = useState<Other | null>(null), [wrongOther, setWrongOther] = useState<string | null>(null);
  const [silent, setSilent] = useState<string[] | null>(null), [leaving, setLeaving] = useState(false), [version, setVersion] = useState(subject.changing?.version ?? 0);
  // The same id every time it is sent: a second try after a lost answer never makes a second interview.
  const [id] = useState(() => crypto.randomUUID());
  const root = useRef<HTMLDivElement>(null), title = useRef<HTMLHeadingElement>(null), keyboard = useKeyboardInset(true), ids = useId();
  const { changing, client } = subject, who = givenName(subject.name);
  const set = (next: Partial<Draft>) => {
    if ("minutes" in next || "freeLength" in next) touched.current.add("minutes");
    if ("mode" in next) touched.current.add("mode");
    if ("message" in next) touched.current.add("message");
    if ("me" in next) touched.current.add("me");
    if ("contacts" in next) touched.current.add("contacts");
    setDraft(old => ({ ...old, ...next })); setProblem(null); setError(null);
  };

  const [attempt, setAttempt] = useState(0), clientId = client?.id, [settingsAttempt, setSettingsAttempt] = useState(0);
  useEffect(() => {
    if (changing || subject.like) return;
    let here = true;
    setSettingsFailed(false);
    void reach(together(loadVacancySettingsAction, subject.vacancy.id)).then(result => {
      if (!here) return;
      if (!result.ok) return setSettingsFailed(true);
      // The column where they are goes first; where it says nothing, what the vacancy says of all of them.
      const own = subject.stage ? result.data.settings.columns[subject.stage]?.interview : undefined, s = own ?? result.data.settings.interview;
      if (own) setWho(own.with);
      setDraft(old => {
        const next = { ...old };
        if (own && !touched.current.has("me")) next.me = own.with !== "client";
        if (!touched.current.has("minutes")) { next.minutes = s.minutes; next.freeLength = !LENGTHS.includes(s.minutes); }
        if (!touched.current.has("mode")) next.mode = s.mode;
        if (!touched.current.has("message")) next.message = s.message ?? "";
        return next;
      });
      if (!touched.current.has("minutes")) { original.minutes = s.minutes; original.freeLength = !LENGTHS.includes(s.minutes); }
      if (!touched.current.has("mode")) original.mode = s.mode;
      if (!touched.current.has("message")) original.message = s.message ?? "";
    });
    return () => { here = false; };
  }, [changing, subject.like, subject.vacancy.id, subject.stage, original, settingsAttempt]);
  useEffect(() => {
    if (!clientId) return;
    let here = true;
    setFailed(false);
    void reach(together(loadContactsAction, clientId)).then(result => {
      if (!here) return;
      if (!result.ok) return setFailed(true);
      const active = result.data.filter(contact => !contact.disabled_at);
      setContacts(active);
    });
    return () => { here = false; };
  }, [clientId, attempt]);
  // With one person there, it is them; with several, nobody is invited by mistake. When the recruiter does it, nobody of the client.
  const only = contacts?.length === 1 ? contacts[0].id : null;
  useEffect(() => {
    if (changing || subject.like || touched.current.has("contacts")) return;
    const invited = only && withWhom !== "recruiter" ? [only] : [];
    setDraft(old => ({ ...old, contacts: invited })); original.contacts = invited;
  }, [only, withWhom, changing, subject.like, original]);

  const people = [...(contacts ?? []), ...((changing ?? subject.like)?.guests.flatMap(guest => guest.contact_id && !contacts?.some(contact => contact.id === guest.contact_id) ? [{ id: guest.contact_id, full_name: guest.name } as Contact] : []) ?? [])];
  // Whoever is written counts as invited, whether or not «Agregar» was pressed: saving never throws away what is on screen.
  const taken = [...draft.others.map(other => other.email), ...people.map(contact => contact.email ?? "")], other = written && otherOf(written, taken);
  const whole: Draft = other && "other" in other ? { ...draft, others: [...draft.others, other.other] } : draft;
  const at = draft.minute === null ? null : instant(draft.day, draft.minute), busyWith = at && clash(interviews, at, draft.minutes, changing?.id);
  const warning = !at || at <= now ? null : busyWith ? `Se encima con ${busyWith.candidate.full_name}, de ${clock(minuteOf(starts(busyWith)))} a ${clock(minuteOf(ends(busyWith)))}. Puedes agendarla igual.`
    : draft.minute! < OFFICE.from || draft.minute! + draft.minutes > OFFICE.to ? "Es fuera de horario de oficina. Puedes agendarla igual." : null;
  const dirty = other !== null || JSON.stringify(draft) !== JSON.stringify(original), close = () => { if (busy) return; if (dirty) setLeaving(true); else onClose(); };
  const focus = (selector: string) => requestAnimationFrame(() => { const target = root.current?.querySelector<HTMLElement>(selector); target?.focus({ preventScroll: true }); target?.scrollIntoView({ block: "center" }); });

  /** Says what is missing of whoever is being written, or adds them. */
  function add(): boolean {
    if (other && "text" in other) { setWrongOther(other.text); focus(`[data-other-${other.field}]`); return false; }
    setWritten(null); setWrongOther(null); set({ others: whole.others });
    return true;
  }
  async function send(withoutTelling = false) {
    if (other && !add()) return;
    const wrong = problemOf(whole, new Date());
    setProblem(wrong); setError(null); setSilent(null);
    if (wrong) return focus(wrong.field === "hour" ? "[data-hour]" : wrong.field === "length" ? "[data-length]" : "[data-guests] button");
    if (isSame(subject, whole, original)) return onClose();
    setBusy(true);
    const plan = { ...planOf(subject, whole, me), ...(withoutTelling ? { tell_without_email: true } : {}) };
    const result = await reach(changing ? changeAction(subject.vacancy.id, changing.id, { ...plan, version }) : scheduleAction(subject.vacancy.id, { ...plan, id, participation_id: subject.participation }));
    setBusy(false);
    if (result.ok) return onDone(result.data, !withoutTelling || result.data.guests.length > 1);
    if (result.code === "guest_without_email") return setSilent(withoutEmail(result.data));
    if (result.code === "interview_changed") {
      const current = interviewSchema.safeParse((result.data as { current?: unknown } | undefined)?.current);
      if (current.success) { setVersion(current.data.version); onCurrent(current.data); return setError("Alguien respondió o la cambió mientras escribías. Tu cambio sigue aquí: revísalo y guárdalo otra vez."); }
    }
    setError(failureOf(result, changing !== null));
  }

  const days = offeredDays(subject, draft, now, original.day), today = dayOf(now), way = WAYS.find(entry => entry.mode === draft.mode)!, anyLength = draft.freeLength || !LENGTHS.includes(draft.minutes);
  return <Dialog open onOpenChange={next => { if (!next) close(); }}>
    <DialogContent showCloseButton={false} initialFocus={title} style={keyboard ? { paddingBottom: keyboard } : undefined}
      className="flex h-dvh w-full max-w-none flex-col gap-0 overflow-hidden rounded-none p-0 text-base sm:max-w-none lg:h-[min(51rem,calc(100dvh-3rem))] lg:w-[calc(100vw-3rem)] lg:max-w-[59rem] lg:rounded-3xl">
      <div ref={root} className="contents">
        <header className="flex flex-none items-center gap-3 py-3.5 pr-3 pl-5 lg:pl-6"><Avatar aria-hidden="true" className="size-10"><AvatarFallback className={cn("text-sm", accentAvatar)}>{initials(subject.name)}</AvatarFallback></Avatar>
          <div className="min-w-0 flex-1"><DialogTitle ref={title} tabIndex={-1} className="truncate text-lg leading-snug font-semibold tracking-tight outline-none">{changing ? "Cambiar la entrevista de" : "Entrevista de"} {who}</DialogTitle><DialogDescription className="truncate text-sm">{[subject.vacancy.title, client?.name].filter(Boolean).join(" · ")}</DialogDescription></div>
          <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Cerrar" onClick={close}><X aria-hidden="true" /></Button></header>
        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_19.5rem]">
          <div className="min-h-0 min-w-0 overflow-y-auto overscroll-contain px-5 pt-1 pb-6 lg:pr-7 lg:pl-6">
            <Group title="Quién más entra"><div data-guests="" className="flex flex-wrap gap-2">
              {failed ? <span className="flex items-center gap-2 text-sm text-status-danger">No pudimos leer los contactos. <Button type="button" variant="outline" className="min-h-10" onClick={() => setAttempt(value => value + 1)}>Reintentar</Button></span> : contacts === null && client ? <Skeleton aria-hidden="true" className="h-11 w-44 rounded-xl" /> : null}
              {people.map(contact => { const on = draft.contacts.includes(contact.id); return <Chip key={contact.id} on={on} onClick={() => set({ contacts: on ? draft.contacts.filter(entry => entry !== contact.id) : [...draft.contacts, contact.id] })}>{contact.full_name}</Chip>; })}
              <Chip on={draft.me} onClick={() => set({ me: !draft.me })}>Tú</Chip>
              {draft.others.map(other => <button key={other.email} type="button" aria-label={`Quitar a ${other.name}`} title={other.email} onClick={() => { set({ others: draft.others.filter(entry => entry !== other) }); focus("[data-add]"); }} className={cn(CHIP, ON)}>{other.name}<X aria-hidden="true" className="size-4" /></button>)}
              <AddPerson written={written} wrong={wrongOther} onWrite={next => { setWritten(next); setWrongOther(null); }}
                onAdd={() => { if (!other) { setWrongOther("Escribe su nombre."); focus("[data-other-name]"); } else if (add()) focus("[data-add]"); }} /></div>
              {problem?.field === "guests" && <Wrong>{problem.text}</Wrong>}</Group>

            <Group title="Cuándo" note={<span aria-live="polite">{whenOf(draft, now)}</span>}>
              <div className="grid grid-cols-4 gap-2" style={{ gridTemplateColumns: `repeat(${days.length > 4 ? 3 : 4}, minmax(0, 1fr))` }}>{days.map(day => { const can = subject.days.includes(day), on = draft.day === day; return <button key={day} type="button" aria-pressed={on} aria-label={`${longDay(day)}${can ? `, ${changing ? "sí puede" : "el cliente puede"}` : ""}`} onClick={() => set({ day })}
                className={cn("min-h-18 cursor-pointer rounded-2xl bg-card px-1 py-1.5 text-center text-[13px] leading-tight text-muted-foreground ring-1 ring-border outline-none ring-inset hover:bg-muted/60 focus-visible:pf-focus-outline motion-safe:transition-[scale,background-color] motion-safe:active:scale-[.96]", on && "bg-brand-selected text-brand-selected-foreground ring-2 ring-primary hover:bg-brand-selected")}>
                <span className="capitalize">{day === today ? "Hoy" : shortWeekday(day)}</span><span className={cn("block text-lg font-semibold tabular-nums", !on && "text-foreground")}>{dayNumber(day)}</span>{can && <span className="block text-xs font-semibold text-status-success">{changing ? "Sí puede" : "Cliente puede"}</span>}</button>; })}</div>
              <div className="mt-2.5 flex items-center gap-3"><span id={`${ids}-day`} className="text-sm text-muted-foreground">Otro día</span><DatePickerField id={`${ids}-date`} value="" aria-labelledby={`${ids}-day`} className="min-h-11 rounded-xl lg:min-h-10" onChange={day => { if (/^\d{4}-\d{2}-\d{2}$/.test(day)) set({ day }); }} /></div>
              <div role="group" aria-label="Hora de inicio" className="mt-3 grid grid-cols-4 gap-2 lg:grid-cols-6">{HOURS.map((hour, index) => { const moment = instant(draft.day, hour), gone = moment <= now, full = !gone && !!clash(interviews, moment, draft.minutes, changing?.id), on = draft.minute === hour && !draft.freeHour;
                return <button key={hour} type="button" {...(index === 0 || on ? { "data-hour": "" } : {})} aria-pressed={on} disabled={gone} aria-label={`${clock(hour)}${gone ? ", ya pasó" : full ? ", ocupado" : ""}`} onClick={() => set({ minute: hour, freeHour: false })}
                  className={cn("min-h-11 cursor-pointer rounded-xl bg-card text-[15px] font-medium tabular-nums ring-1 ring-border outline-none ring-inset hover:bg-muted/60 focus-visible:pf-focus-outline disabled:cursor-default disabled:bg-transparent disabled:text-muted-foreground/60 disabled:ring-0 motion-safe:transition-[scale,background-color] motion-safe:active:scale-[.95] lg:min-h-10", full && "bg-transparent text-muted-foreground line-through ring-border/60", on && "bg-primary font-semibold text-primary-foreground no-underline ring-0 hover:bg-primary")}>{clock(hour)}</button>; })}</div>
              <div className="mt-2 flex flex-wrap items-center gap-2"><Chip on={draft.freeHour} onClick={() => { set({ freeHour: true }); focus("[data-hour-text]"); }}>Otra hora</Chip>
                {draft.freeHour && <label className={cn(BOX, "min-h-11 lg:min-h-10.5")}><Clock aria-hidden="true" /><span className="text-[15px] text-muted-foreground">Empieza a las</span>
                  <input data-hour-text="" data-hour="" type="time" step={60} className={cn(FIELD, "py-1.5 font-semibold tabular-nums")} value={draft.minute === null ? "" : clock(draft.minute).padStart(5, "0")} onChange={event => { const [hours, minutes] = event.target.value.split(":").map(Number); set({ minute: event.target.value ? hours * 60 + minutes : null }); }} /></label>}</div>
              {problem?.field === "hour" ? <Wrong>{problem.text}</Wrong> : <p role="status" className={cn("flex items-start gap-1.5 text-sm leading-snug font-medium text-status-review", warning && "mt-2.5")}>{warning && <><TriangleAlert aria-hidden="true" className="mt-px size-4 shrink-0" />{warning}</>}</p>}</Group>

            <Group title="Cuánto dura"><div className="flex flex-wrap gap-2">{LENGTHS.map(minutes => <Chip key={minutes} on={draft.minutes === minutes && !anyLength} onClick={() => set({ minutes, freeLength: false })}>{duration(minutes)}</Chip>)}<Chip on={anyLength} onClick={() => { set({ freeLength: true }); focus("[data-length]"); }}>Otra duración</Chip></div>
              {anyLength && <Length minutes={draft.minutes} ends={draft.minute === null ? null : draft.minute + draft.minutes} onChange={minutes => set({ minutes, freeLength: true })} />}
              {problem?.field === "length" && <Wrong>{problem.text}</Wrong>}</Group>

            <Group title="Cómo"><div className="flex flex-wrap gap-2">{WAYS.map(({ mode, label, icon: Icon }) => <Chip key={mode} on={draft.mode === mode} icon={<Icon aria-hidden="true" />} onClick={() => set({ mode })}>{label}</Chip>)}</div>
              <label className={cn(BOX, "mt-2.5")}><way.field aria-hidden="true" /><span className="sr-only">{way.hint}</span><input className={FIELD} autoComplete="off" inputMode={draft.mode === "phone" ? "tel" : draft.mode === "video" ? "url" : "text"} maxLength={MAX_PLACE} placeholder={way.hint} value={draft.places[draft.mode]} onChange={event => set({ places: { ...draft.places, [draft.mode]: event.target.value } })} /></label>
              {draft.mode === "video" && !draft.places.video.trim() && <p className="mt-2 text-sm text-pretty text-muted-foreground">¿Todavía no lo tienes? Agéndala igual y agrégalo después: a quien ya confirmó no se le vuelve a preguntar.</p>}</Group>

            <label htmlFor={`${ids}-message`} className="mb-2.5 block text-[15px] font-semibold">Algo que deban saber <span className="text-sm font-medium text-muted-foreground">Opcional</span></label>
            <Textarea id={`${ids}-message`} maxLength={MAX_MESSAGE} value={draft.message} onChange={event => set({ message: event.target.value })} placeholder="Pregunta por Laura en recepción y lleva una identificación" className="min-h-20 rounded-xl bg-input/55 px-3.5 py-3 text-base lg:text-[15px]" />
            {settingsFailed && <p className="mt-3 text-sm text-muted-foreground">No pudimos leer cómo empiezan las entrevistas de esta vacante. Puedes seguir y elegirlo aquí. <button type="button" className="inline-flex min-h-10 items-center rounded-md font-semibold text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline" onClick={() => setSettingsAttempt(n => n + 1)}>Reintentar</button></p>}
          </div>
          <Track day={draft.day} minute={draft.minute} minutes={draft.minutes} name={who} interviews={interviews} skip={changing?.id} />
        </div>
        <footer className="flex flex-none flex-col gap-2.5 border-t border-border bg-card px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] lg:flex-row lg:items-center lg:gap-5 lg:px-6 lg:py-3.5">
          <div className="min-w-0 flex-1 text-sm leading-snug text-pretty">{error ? <ActionStatus id={`${ids}-error`} tone="error" text={error} /> : <p className="text-muted-foreground">{consequence(subject, whole, people, me)}</p>}</div>
          <Button type="button" className="h-12 rounded-2xl px-5 text-base font-semibold lg:h-11.5 lg:text-[15px]" disabled={busy} aria-busy={busy} onClick={() => void send()}>{busy && <Spinner aria-hidden="true" />}{busy ? "Guardando" : changing ? "Guardar el cambio" : "Agendar y avisarles"}</Button></footer>
      </div>
      <ConfirmActionDialog open={silent !== null} onOpenChange={next => { if (!next) setSilent(null); }} icon={Mail} title={`${listNames((silent ?? []).map(givenName)) || "Alguien"} no tiene correo`} description="No le llega la invitación ni los recordatorios. Puedes agendarla igual y avisarle tú, o agregar su correo en su ficha." cancelLabel="Volver" confirmLabel="Agendar y avisarle yo" onConfirm={() => void send(true)} />
      <ConfirmActionDialog open={leaving} onOpenChange={setLeaving} icon={PencilLine} tone="destructive" title="¿Descartar lo que elegiste?" description={changing ? "La entrevista queda como estaba." : "Todavía no se agenda nada."} cancelLabel="Seguir editando" confirmLabel="Descartar" onConfirm={onClose} />
    </DialogContent>
  </Dialog>;
}

/** Anybody with an email (S1.4): invited to this interview and to nothing else. */
function AddPerson({ written, wrong, onWrite, onAdd }: { /** Null while it is closed. */ written: Other | null; wrong: string | null; onWrite: (written: Other | null) => void; onAdd: () => void }) {
  const first = useRef<HTMLInputElement>(null), id = useId(), open = written !== null;
  useEffect(() => { if (open) first.current?.focus(); }, [open]);
  const enter = (event: React.KeyboardEvent) => { if (event.nativeEvent.code === "Enter" || event.nativeEvent.code === "NumpadEnter") { event.preventDefault(); onAdd(); } };
  return <><button data-add="" type="button" aria-expanded={open} onClick={() => { if (written?.name.trim() || written?.email.trim()) first.current?.focus(); else onWrite(open ? null : { name: "", email: "" }); }} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-[15px] font-semibold text-primary-text outline-none hover:bg-muted/60 focus-visible:pf-focus-outline lg:min-h-10.5"><Plus aria-hidden="true" className="size-4" />Otra persona</button>
    {written && <div className="w-full"><div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_auto]">
      <label className={BOX}><User aria-hidden="true" /><span className="sr-only">Nombre</span><input ref={first} data-other-name="" className={FIELD} autoComplete="off" maxLength={120} placeholder="Nombre" value={written.name} onChange={event => onWrite({ ...written, name: event.target.value })} onKeyDown={enter} aria-describedby={wrong ? id : undefined} /></label>
      <label className={BOX}><Mail aria-hidden="true" /><span className="sr-only">Correo</span><input data-other-email="" type="email" className={FIELD} autoComplete="off" maxLength={254} placeholder="Correo" value={written.email} onChange={event => onWrite({ ...written, email: event.target.value })} onKeyDown={enter} aria-describedby={wrong ? id : undefined} /></label>
      <Button type="button" variant="outline" className="min-h-12 rounded-xl" onClick={onAdd}>Agregar</Button></div>{wrong && <Wrong id={id}>{wrong}</Wrong>}</div>}</>;
}

/** Hours and minutes written apart; the fields keep what is typed, also while it is empty. */
function Length({ minutes, ends, onChange }: { minutes: number; ends: number | null; onChange: (minutes: number) => void }) {
  const [hours, setHours] = useState(String(Math.floor(minutes / 60))), [rest, setRest] = useState(String(minutes % 60));
  const digits = (text: string) => text.replace(/\D/g, "").slice(0, 2), number = "h-9 w-13 rounded-lg bg-card text-center text-base font-semibold tabular-nums ring-1 ring-border outline-none ring-inset focus:ring-2 focus:ring-primary lg:text-[15px]";
  const say = (nextHours: string, nextRest: string) => { setHours(nextHours); setRest(nextRest); onChange(Math.min(MAX_MINUTES + 60, (Number(nextHours) || 0) * 60 + (Number(nextRest) || 0))); };
  return <div className={cn(BOX, "mt-2.5 flex-wrap focus-within:outline-none")}><Clock aria-hidden="true" />
    <label className="flex items-center gap-2 text-[15px] text-muted-foreground"><input data-length="" type="text" inputMode="numeric" className={number} value={hours} onFocus={event => event.target.select()} onChange={event => say(digits(event.target.value), rest)} />horas</label>
    <label className="flex items-center gap-2 text-[15px] text-muted-foreground"><input type="text" inputMode="numeric" className={number} value={rest} onFocus={event => event.target.select()} onChange={event => say(hours, digits(event.target.value))} />minutos</label>
    {ends !== null && minutes > 0 && <output className="ml-auto text-sm font-semibold tabular-nums max-lg:w-full max-lg:pb-2.5 max-lg:pl-7">Termina a las {clock(ends)}</output>}</div>;
}

const ROW = 56;
/** What that day already has, and where this one falls. */
function Track({ day, minute, minutes, name, interviews, skip }: { day: string; minute: number | null; minutes: number; name: string; interviews: readonly Interview[]; skip?: string }) {
  const box = useRef<HTMLDivElement>(null), placed = place(interviews.filter(interview => interview.id !== skip), day), mine = minute === null ? null : { from: minute, to: Math.min(24 * 60, minute + minutes) };
  const { from, to } = hoursOf(mine ? [...placed, mine] : placed), px = (value: number) => value / 60 * ROW;
  useEffect(() => { box.current?.scrollTo({ top: px(Math.max(0, (minute ?? 10 * 60) - 90 - from)) }); }, [minute, from, day]);
  return <aside aria-label="Tu día" className="hidden min-h-0 flex-col border-l border-border bg-background py-3.5 pr-4 pl-2 lg:flex">
    <h3 className="pb-2 pl-12 text-sm font-semibold">{capital(nearDay(day))}<span className="block text-[13px] font-medium text-muted-foreground">{placed.length > 0 ? "Lo que ya tienes ese día" : "Ese día no tienes entrevistas"}</span></h3>
    <div ref={box} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"><div className="relative mt-2 mb-3 ml-12" style={{ height: px(to - from), backgroundImage: "linear-gradient(var(--border) 1px, transparent 1px)", backgroundSize: `100% ${ROW}px` }}>
      {Array.from({ length: (to - from) / 60 + 1 }, (_, index) => from + index * 60).map(hour => <span key={hour} aria-hidden="true" className="absolute -left-12 w-10 -translate-y-1/2 text-right text-xs text-muted-foreground tabular-nums" style={{ top: px(hour - from) }}>{clock(hour)}</span>)}
      {placed.map(entry => <p key={entry.interview.id} className="absolute overflow-hidden rounded-lg bg-card px-2 py-0.5 text-[12.5px] leading-snug ring-1 ring-border ring-inset" style={{ top: px(entry.from - from) + 1, height: Math.max(18, px(entry.to - entry.from) - 2), left: `calc(${entry.lane / entry.lanes * 100}% + 4px)`, width: `calc(${100 / entry.lanes}% - 6px)` }}><span className="block truncate font-semibold">{entry.interview.candidate.full_name}</span></p>)}
      {mine && <p className="absolute right-0.5 left-1 z-2 overflow-hidden rounded-lg bg-primary px-2 py-0.5 text-[12.5px] leading-snug text-primary-foreground shadow-md motion-safe:transition-[top,height] motion-safe:duration-200" style={{ top: px(mine.from - from) + 1, height: Math.max(18, px(mine.to - mine.from) - 2) }}><span className="block truncate font-semibold">{name}</span>{minutes > 30 && <span className="tabular-nums">{clock(minute!)} a {clock(minute! + minutes)}</span>}</p>}
    </div></div></aside>;
}
