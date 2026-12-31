"use client";
import { MemberFace } from "@/features/avatars/ui/member-face";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "cn";
import { BellRing, CalendarDays, CalendarPlus, Link2, Mail, Phone, Undo2 } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { SheetActions } from "@/components/feedback/sheet-actions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { givenName, initials, listNames } from "@/features/client-portal/model";
import { loadContactsAction } from "@/features/clients/actions";
import { reach } from "@/features/clients/reach";
import { changeAction, nudgeAction, recordAction, takeBackAction } from "@/features/interviews/actions";
import { consequence, draftOf, failureOf, ofInterview, ofRepeat, planOf, type Subject } from "@/features/interviews/form";
import { MAX_PLACE, type Guest, type Interview, type Outcome } from "@/features/interviews/model";
import { clock, dayOf, minuteOf, nearDay } from "@/features/interviews/time";
import { ANSWER, CancelDialog, Decline, HOW } from "@/features/interviews/ui/interview-sheet";
import { ScheduleForm } from "@/features/interviews/ui/schedule-form";
import { OUTCOME_LABEL } from "@/features/interviews/state";
import { wayOf } from "@/features/interviews/ui/standing";
import { loadParticipationAction } from "@/features/pipeline-movement/actions";
import type { Participation } from "@/features/pipeline-movement/model";
import { loadVacancySettingsAction } from "@/features/process-templates/actions";
import type { VacancyAutomation } from "@/features/process-templates/model";
import { accentAvatar } from "@/lib/accent";
import { snoozeAction } from "../actions";
import { dayWords, ends, soon, starts, withWhom } from "../copy";
import type { InboxItem } from "../model";
import { useInterview } from "../use-interview";
import { Reach } from "./reach";
import { SnoozeMenu } from "./snooze-menu";
import { together } from "@/lib/reads/together";

/** What was done, for the foot of the panel; `quiet` when something is open over it, and the focus stays there; `follows` when a rule acts because of it. */
export type Settle = (said: string | null, how?: { quiet?: boolean; undo?: () => void; follows?: boolean }) => void;

const sentence = (text: string) => text.charAt(0).toLocaleUpperCase("es-MX") + text.slice(1);
const whereabouts = (interview: Interview) => `${nearDay(dayOf(starts(interview)))} a las ${clock(minuteOf(starts(interview)))}`;

/** Whether the interview, as it is now, still asks for this. Somebody may have solved it meanwhile. */
function asks(kind: InboxItem["kind"], interview: Interview): boolean {
  switch (kind) {
    case "interview_how": return !interview.outcome;
    case "interview_declined": return interview.guests.some(guest => guest.response === "declined");
    case "interview_no_link": return interview.mode === "video" && !interview.place;
    case "interview_unconfirmed": return interview.guests.some(guest => guest.response === "pending" && !guest.me);
    default: return true;
  }
}

/** What an interview asks of the recruiter, and the way to solve it without leaving the inbox. */
export function InterviewMatter({ item, meeting, person, bar, solved, head, decide, onSettled, onReopened }: {
  item: InboxItem; meeting: NonNullable<InboxItem["interview"]>; person: Participation | undefined; /** The foot of the panel. */ bar: HTMLElement | null; solved: boolean; /** Who it is about. */ head: ReactNode; /** Moving and discarding. */ decide: ReactNode;
  onSettled: Settle; onReopened: () => void;
}) {
  const { calendar, interview, failed, read, put } = useInterview(item, meeting.starts_at);
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [form, setForm] = useState<Subject | null>(null), [cancelling, setCancelling] = useState(false);
  const [link, setLink] = useState(""), [later, setLater] = useState<Date | null>(null), [note, setNote] = useState<string | null>(null), [mine, setMine] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const field = useId(), name = givenName(item.candidates[0].full_name), { kind } = item;
  const view = interview ?? meeting, way = wayOf(view.mode), Way = way.icon, from = minuteOf(starts(view));

  // Somebody else answered it, moved it or cancelled it: there is nothing left to do here.
  const elsewhere = !item.done && !solved && !mine && calendar !== null && (interview ? !asks(kind, interview) : kind !== "interview_next");
  useEffect(() => { if (elsewhere) onSettled(null); }, [elsewhere, onSettled]);

  // A rule of the vacancy may act once it is said that it took place: then there is something to say about what comes next.
  const [rule, setRule] = useState<VacancyAutomation | null>(null), stage = item.stage?.id, vacancy = item.vacancy.id;
  useEffect(() => {
    if (kind !== "interview_how" || item.done) return;
    let live = true;
    void reach(together(loadVacancySettingsAction, vacancy)).then(result => { if (live && result.ok) setRule(result.data.automations.find(one => one.stage_id === stage && one.when === "interview_done" && one.enabled && one.applies) ?? null); });
    return () => { live = false; };
  }, [kind, item.done, stage, vacancy]);

  async function run<T>(what: string, action: () => Promise<T>): Promise<T> { setBusy(what); setError(null); setNote(null); const result = await action(); setBusy(null); return result; }
  function settle(next: Interview, said: string, how?: Parameters<Settle>[1]) { setMine(true); put(next); onSettled(said, how); }
  const refused = (code: string) => code === "interview_changed" ? (void read(), "Alguien respondió o la cambió hace un momento. Ya ves lo último: vuelve a intentar.") : null;

  async function say(outcome: Outcome | null) {
    if (!interview) return;
    const result = await run(outcome ?? "undo", () => reach(recordAction(interview.vacancy.id, interview.id, interview.version, outcome)));
    if (!result.ok) return setError(refused(result.code) ?? failureOf(result, true));
    if (!outcome) { put(result.data); setLater(null); setMine(false); return onReopened(); }
    const again = outcome === "to_reschedule";
    if (again) setForm(ofRepeat(result.data));
    settle(result.data, "Ya quedó anotado", { quiet: again, ...(outcome === "took_place" && rule ? { follows: true } : {}) });
  }
  async function saveLink() {
    if (!interview || !calendar) return;
    if (!link.trim()) return setError("Pega el enlace de la videollamada.");
    const subject = ofInterview(interview), draft = draftOf(subject, new Date(0));
    const result = await run("link", () => reach(changeAction(interview.vacancy.id, interview.id, { ...planOf(subject, { ...draft, places: { ...draft.places, video: link } }, calendar.me), version: interview.version })));
    // Somebody has no email: the form asks what to do.
    if (!result.ok) return result.code === "guest_without_email" ? setForm(subject) : setError(refused(result.code) ?? failureOf(result, true));
    settle(result.data, "El enlace ya está en la entrevista");
  }
  async function remind(guests: Guest[]) {
    if (!interview) return;
    const results = await run("nudge", async () => { const out = []; for (const guest of guests) out.push(await reach(nudgeAction(interview.vacancy.id, interview.id, guest.id))); return out; });
    const sent = guests.filter((_, index) => results[index].ok), already = results.every(result => !result.ok && result.code === "already_reminded");
    if (sent.length > 0) return setNote(`Le${sent.length > 1 ? "s" : ""} recordamos a ${listNames(sent.map(guest => givenName(guest.name)))}. Sale de aquí cuando confirme${sent.length > 1 ? "n" : ""}.`);
    setError(already ? "Hoy ya recibió un correo de esta entrevista. Mañana puedes recordarle otra vez." : "El recordatorio no salió. Vuelve a intentar.");
  }
  async function remember(until: Date) {
    const result = await run("later", () => reach(snoozeAction(`interview_next:${meeting.id}`, until.toISOString())));
    if (result.ok) setLater(until); else setError("No se guardó el recordatorio. Vuelve a intentar.");
  }
  function landed(next: Interview, told: boolean) {
    const changing = form?.changing;
    setForm(null);
    if (changing) return settle(next, `${name}, ${whereabouts(next)}`);
    settle(interview!, `${name}, ${whereabouts(next)}.${told ? " Los correos salen en 1 minuto." : ""}`, { undo: () => void reach(takeBackAction(next.vacancy.id, next.id)).then(result => {
      if (!here.current) return;
      if (!result.ok) return onSettled("Ya no se puede deshacer. Si no va, cancélala en el calendario.");
      // What was answered stays; what was only waiting for this asks again.
      if (kind === "interview_next") { setMine(false); onReopened(); } else onSettled("Deshecho. Nadie recibió nada.");
    }) });
  }

  const spin = (what: string) => busy === what && <Spinner aria-hidden="true" data-icon="inline-start" />;
  const said = interview?.outcome ?? null, pending = interview?.guests.filter(guest => guest.response === "pending" && !guest.me) ?? [], no = interview?.guests.filter(guest => guest.response === "declined") ?? [];
  const status = error ? <ActionStatus id="interview-matter-error" tone="error" text={error} /> : note ? <ActionStatus id="interview-matter-note" tone="success" text={note} /> : undefined;
  const again = interview && <Button type="button" variant="outline" className="h-10" onClick={() => setForm(ofRepeat(interview))}><CalendarPlus aria-hidden="true" data-icon="inline-start" />{said === "took_place" || kind === "interview_next" ? "Agendar otra entrevista" : "Ponerle otra fecha"}</Button>;
  const other = interview && <Button type="button" variant={kind === "interview_declined" ? "default" : "outline"} disabled={busy !== null} onClick={() => setForm(ofInterview(interview))}>{kind === "interview_declined" ? "Buscar otra hora" : "Cambiar hora"}</Button>;
  const drop = <Button type="button" variant="ghost" className="text-status-danger hover:text-status-danger" disabled={busy !== null} onClick={() => setCancelling(true)}>Cancelarla</Button>;
  const actions = !interview || solved || item.done ? null
    : kind === "interview_declined" ? <>{drop}{other}</>
    : kind === "interview_unconfirmed" ? <>{drop}{other}<Button type="button" disabled={busy !== null || pending.length === 0} aria-busy={busy === "nudge"} onClick={() => void remind(pending)}>{spin("nudge") || <BellRing aria-hidden="true" data-icon="inline-start" />}{pending.length > 1 ? "Recordarles" : "Recordarle"}</Button></>
    : kind === "interview_no_link" ? <>{drop}<Button type="button" disabled={busy !== null} aria-busy={busy === "link"} onClick={() => void saveLink()}>{spin("link")}Guardar el enlace</Button></>
    : kind === "interview_left" ? <Button type="button" variant="destructive" onClick={() => setCancelling(true)}>Cancelar la entrevista</Button> : null;

  return <div className="flex flex-col gap-6">
    <div className="divide-y divide-border rounded-2xl ring-1 ring-border">{head}<div className="flex items-center gap-3 p-3"><span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-muted"><Way className="size-[18px]" /></span>
      <div className="min-w-0 flex-1"><p className={cn("text-[15px] font-semibold", kind === "interview_declined" && !solved && "text-muted-foreground line-through")}>{sentence(dayWords(starts(view)))}, de {clock(from)} a {clock(minuteOf(ends(view)))}</p>
        <p className="text-[13px] text-muted-foreground">{way.label}, {withWhom(meeting)}</p></div>
      <Button variant="outline" className="h-10 shrink-0 max-sm:size-10 max-sm:px-0" nativeButton={false} aria-label="Ver en el calendario" render={<Link href={`/empresa/calendario?dia=${dayOf(starts(view))}&entrevista=${view.id}`} />}><CalendarDays aria-hidden="true" /><span className="max-sm:hidden">Calendario</span></Button></div></div>

    {failed && !item.done && <div className="flex flex-col items-start gap-3"><ActionStatus id="interview-matter-failed" tone="error" text="No pudimos leer la entrevista. Revisa tu conexión y vuelve a intentar." /><Button type="button" variant="outline" className="min-h-10" onClick={() => void read()}>Reintentar</Button></div>}

    {kind === "interview_how" && !item.done && !said && !solved && !failed && <div className="grid gap-2">{HOW.map(({ outcome, icon: Icon, help, tone }) => <button key={outcome} type="button" disabled={!interview || busy !== null} onClick={() => void say(outcome)} className="flex min-h-16 cursor-pointer items-center gap-3.5 rounded-2xl bg-card px-4 py-2.5 text-left ring-1 ring-border outline-none ring-inset hover:bg-muted/60 focus-visible:pf-focus-outline disabled:cursor-default disabled:opacity-60 motion-safe:transition-[scale,background-color] motion-safe:active:scale-[.985]">
      <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-full [&>svg]:size-4", tone)}>{busy === outcome ? <Spinner /> : <Icon strokeWidth={2.6} />}</span><span className="min-w-0"><span className="block font-semibold">{OUTCOME_LABEL[outcome]}</span><span className="block text-sm text-pretty text-muted-foreground">{help()}</span></span></button>)}</div>}

    {kind === "interview_how" && !item.done && said && <section aria-label="Lo que anotaste" className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2"><p className="min-w-0 flex-1 text-[15px]"><b className="font-semibold">{OUTCOME_LABEL[said]}.</b>{person && !person.discard && rule?.mode !== "auto" && ` ${name} sigue en ${item.stage?.name ?? "su etapa"}.`}</p>
        <Button type="button" variant="ghost" className="min-h-11 shrink-0" disabled={busy !== null} onClick={() => void say(null)}>{spin("undo") || <Undo2 aria-hidden="true" data-icon="inline-start" />}Corregir</Button></div>
      {said === "took_place" && rule ? <p className="text-[15px] text-pretty text-muted-foreground">{person && person.stage_id !== rule.stage_id ? `Ya salió de «${rule.stage_name}». Queda en su historial, y ahí lo puedes deshacer.` : rule.mode === "auto" ? `En unos segundos pasa en automático a «${rule.next_name}». Queda en su historial, y ahí lo puedes deshacer.` : `En unos segundos te proponemos en tu bandeja pasar a ${name} a «${rule.next_name}».`}</p>
        : said === "took_place" ? <><p className="text-[15px] text-pretty text-muted-foreground">{later ? `Te lo recordamos ${soon(later.toISOString(), Intl.DateTimeFormat().resolvedOptions().timeZone)}`.replace(/\.?$/, ".") : "No tienes que decidir nada ahora. Si en 7 días hábiles no se mueve, te lo recordamos aquí."}</p>
        <div><SnoozeMenu label={later ? "Cambiar el día" : "Recordármelo antes"} busy={busy === "later"} onChoose={until => void remember(until)} /></div></>
        : <p className="text-[15px] text-pretty text-muted-foreground">Queda en «Por agendar» de tu calendario, por si le vas a poner otra fecha.</p>}
    </section>}
    {(kind === "interview_how" && said && !item.done || kind === "interview_next" && !solved) && interview && (decide || kind === "interview_next") && <section className="flex flex-col gap-2.5">{kind === "interview_next" ? <p className="mb-1 text-[15px] text-pretty">La entrevista se hizo y pediste que te lo recordáramos. Decide si {name} avanza, queda fuera o si hace falta otra entrevista.</p> : <h3 className="text-[13px] font-medium text-muted-foreground">Si ya sabes qué sigue</h3>}
      <div className="flex flex-wrap items-center gap-2">{again}{kind === "interview_how" && decide}</div></section>}

    {kind === "interview_left" && !solved && <p className="text-[15px] text-pretty">{meeting.process_finished ? "El proceso de esta vacante finalizó." : `${name} quedó fuera del proceso.`} Al cancelar la entrevista avisamos a quienes estaban invitados.</p>}
    {kind === "interview_no_link" && !solved && interview && calendar && <div><label htmlFor={field} className="mb-2 block text-[15px] font-semibold">Enlace de la videollamada</label>
      <span className="flex min-h-12 items-center gap-2.5 rounded-xl bg-input/55 px-3.5 focus-within:pf-focus-outline"><Link2 aria-hidden="true" className="size-4.5 shrink-0 text-muted-foreground" /><input id={field} type="url" inputMode="url" autoComplete="off" maxLength={MAX_PLACE} value={link} placeholder="Pega el enlace de Meet, Zoom o Teams" aria-invalid={error !== null && !link.trim()} onChange={event => { setLink(event.target.value); setError(null); }} onKeyDown={event => { if (event.nativeEvent.code === "Enter") void saveLink(); }} className="min-w-0 flex-1 bg-transparent py-2.5 text-base outline-none placeholder:text-muted-foreground lg:text-[15px]" /></span>
      <p className="mt-2 text-sm text-pretty text-muted-foreground">{consequence(ofInterview(interview), { ...draftOf(ofInterview(interview), new Date(0)), places: { video: link || "-", in_person: "", phone: "" } }, [], calendar.me)}</p>
      <Button type="button" variant="ghost" className="mt-1 -ml-3 min-h-11 text-primary-text" onClick={() => setForm(ofInterview(interview))}>No es por videollamada, o cambiar algo más</Button></div>}
    {!solved && kind === "interview_declined" && no.map(guest => <div key={guest.id} className="[&>div]:mb-0"><Decline guest={guest} /></div>)}
    {!solved && interview && (kind === "interview_declined" || kind === "interview_unconfirmed") && <Invited interview={interview} asked={kind === "interview_declined" ? no : pending} />}

    {actions && bar && createPortal(<>{status && <div className="border-t border-border bg-card px-4 pt-3 sm:px-6">{status}</div>}<SheetActions className={cn(status && "border-t-0")}>{actions}</SheetActions></>, bar)}
    {!actions && status}
    {form && calendar && <ScheduleForm key={`${form.changing?.id ?? "new"}:${form.changing?.version ?? 0}`} subject={form} interviews={calendar.items} me={calendar.me} now={new Date()} onClose={() => { setForm(null); if (solved) onSettled("Ya quedó anotado"); }} onDone={landed} onCurrent={put} />}
    {cancelling && interview && <CancelDialog interview={interview} onClose={() => setCancelling(false)} onDone={next => { setCancelling(false); settle(next, `Cancelaste la entrevista de ${name}`); }} />}
  </div>;
}

/** Everybody invited, and how to reach whoever this depends on: a call solves it faster than another email. */
function Invited({ interview, asked }: { interview: Interview; asked: Guest[] }) {
  const [ways, setWays] = useState<Readonly<Record<string, { email: string | null; phone: string | null }>>>({});
  const client = asked.some(guest => guest.kind === "contact") ? interview.client?.id : undefined, candidate = asked.some(guest => guest.kind === "candidate") ? interview.candidate.participation_id : undefined;
  useEffect(() => {
    let live = true;
    if (client) void reach(together(loadContactsAction, client)).then(result => { if (live && result.ok) setWays(old => ({ ...old, ...Object.fromEntries(result.data.map(contact => [contact.id, { email: contact.email, phone: contact.phone ?? null }])) })); });
    if (candidate) void together(loadParticipationAction, interview.vacancy.id, candidate).then(result => { if (live && result.ok) setWays(old => ({ ...old, candidate: { email: result.data.contact?.email ?? null, phone: result.data.contact?.phone ?? null } })); }, () => {});
    return () => { live = false; };
  }, [client, candidate, interview.vacancy.id]);
  return <section className="flex flex-col gap-2.5"><h3 className="text-[13px] font-medium text-muted-foreground">Quién está invitado</h3>
    <ul className="flex flex-col divide-y divide-border rounded-2xl ring-1 ring-border">{interview.guests.map(guest => {
      const { label, icon: Icon, tone } = ANSWER[guest.response], way = !asked.includes(guest) || guest.me ? null : guest.kind === "candidate" ? ways.candidate : guest.kind === "contact" ? ways[guest.contact_id ?? ""] : { email: guest.email, phone: null };
      return <li key={guest.id} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-3 py-2.5">{guest.kind === "member" ? <MemberFace id={guest.user_id} name={guest.name} className="size-10" /> : <Avatar aria-hidden="true" size="lg"><AvatarFallback className={accentAvatar}>{initials(guest.name)}</AvatarFallback></Avatar>}
        <div className="min-w-0 flex-1 basis-40"><p className="text-[15px] font-semibold break-words">{guest.me ? "Tú" : guest.name}</p><p className={cn("flex items-center gap-1 text-[13px] font-medium", guest.me && guest.response === "pending" ? "text-muted-foreground" : tone)}>{guest.me && guest.response === "pending" ? "La organizas" : <><Icon aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={2.6} />{label}</>}</p></div>
        {way && (way.phone || way.email) && <div className="flex gap-2">{way.phone && <Reach href={`tel:${way.phone.replace(/[^\d+]/g, "")}`} label={`Llamar a ${guest.name}`}><Phone aria-hidden="true" data-icon="inline-start" />Llamar</Reach>}
          {way.email && <Reach href={`mailto:${encodeURIComponent(way.email)}`} label={`Escribir un correo a ${guest.name}`}><Mail aria-hidden="true" data-icon="inline-start" />Correo</Reach>}</div>}</li>;
    })}</ul></section>;
}
