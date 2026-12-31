"use client";
import { MemberFace } from "@/features/avatars/ui/member-face";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { cn } from "cn";
import { BellRing, BriefcaseBusiness, CalendarClock, Check, Clock, Copy, ExternalLink, PencilLine, Phone, Undo2, X } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { SheetActions } from "@/components/feedback/sheet-actions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { givenName, initials, listNames } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import { accentAvatar } from "@/lib/accent";
import { cancelAction, nudgeAction, recordAction } from "../actions";
import { failureOf } from "../form";
import { MAX_CANCEL, type Guest, type Interview, type Outcome } from "../model";
import { isOver, OUTCOME_LABEL, starts, unanswered, webLink } from "../state";
import { capital, clock, dayOf, duration, longDay, minuteOf, nearDay } from "../time";
import { TONE, wayOf } from "./standing";

export const ANSWER = { confirmed: { label: "Confirmó", icon: Check, tone: TONE.ok }, pending: { label: "Sin responder", icon: Clock, tone: TONE.missing }, declined: { label: "No puede", icon: X, tone: TONE.no } } as const;
/** As the invited chose it in their page. */
const PART: Readonly<Record<string, string>> = { morning: "por la mañana", afternoon: "por la tarde" };
export const HOW: readonly { outcome: Outcome; icon: typeof Check; help: () => string; tone: string }[] = [
  { outcome: "took_place", icon: Check, help: () => "Decides después, sin prisa", tone: "bg-status-success/12 text-status-success" },
  { outcome: "no_show", icon: X, help: () => "Alguien faltó. Decides si le pones otra fecha", tone: "bg-status-danger/12 text-status-danger" },
  { outcome: "to_reschedule", icon: CalendarClock, help: () => "Le ponemos la fecha nueva", tone: "bg-brand-selected text-brand-selected-foreground" },
];

const roleOf = (guest: Guest, interview: Interview) => guest.kind === "candidate" ? "Candidato" : guest.kind === "contact" ? interview.client?.name ?? "Cliente" : guest.kind === "member" ? "Tu agencia" : guest.email ?? "Invitado";

/** What somebody who cannot come wrote, and when they can. */
export function Decline({ guest }: { guest: Guest }) {
  const part = guest.can_part === "any" ? null : PART[guest.can_part ?? ""], days = guest.can_days.map(day => `el ${nearDay(day)}`);
  return <div className="mb-3 rounded-2xl bg-muted px-4 py-3 text-[15px] leading-snug">
    {guest.leaves_process && <p className="font-semibold">Ya no quiere seguir en el proceso.</p>}
    {guest.note && <p className="break-words whitespace-pre-line">«{guest.note}»</p>}
    {(days.length > 0 || part) && <p className={cn(guest.note && "mt-1.5", "font-medium")}>Puede {[listNames(days), part].filter(Boolean).join(", ")}.</p>}
    {!guest.note && days.length === 0 && !part && !guest.leaves_process && <p>No puede a esa hora, y no dijo cuándo sí.</p>}
    <p className="mt-1.5 text-[13px] text-muted-foreground">{guest.name}{guest.responded_at && `, ${nearDay(dayOf(new Date(guest.responded_at)))} a las ${clock(minuteOf(new Date(guest.responded_at)))}`}</p></div>;
}

/** One interview: who comes and what each one said, where it is, and the next thing to do. */
export function InterviewSheet({ interview, now, onClose, onMove, onEdit, onChanged, onSaid }: {
  interview: Interview; now: Date; onClose: () => void; /** Another hour, on the week. */ onMove: (interview: Interview) => void; /** Anything else, in the form. */ onEdit: (interview: Interview) => void; /** The interview as it ends up, and what to tell. */ onChanged: (next: Interview, text: string, undo?: () => unknown) => void; onSaid: (text: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [cancelling, setCancelling] = useState(false), [asking, setAsking] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const over = isOver(interview, now), no = interview.guests.filter(guest => guest.response === "declined"), missing = unanswered(interview).filter(guest => !guest.me), who = givenName(interview.candidate.full_name);
  const way = wayOf(interview.mode), Way = way.icon, link = webLink(interview.place), at = minuteOf(starts(interview)), pending = interview.can.change && missing.length > 0;
  const tell = interview.can.outcome && (over || asking) && !interview.outcome;

  async function run<T>(what: string, action: () => Promise<T>): Promise<T> { setBusy(what); setError(null); const result = await action(); setBusy(null); return result; }
  async function say(outcome: Outcome | null) {
    const result = await run(outcome ?? "undo", () => reach(recordAction(interview.vacancy.id, interview.id, interview.version, outcome)));
    if (!result.ok) return setError(result.code === "interview_changed" ? "Alguien la cambió mientras la veías. Ciérrala y vuelve a abrirla." : failureOf(result, true));
    if (!outcome) return onChanged(result.data, "Puedes decir otra vez cómo fue.");
    const undo = () => reach(recordAction(interview.vacancy.id, interview.id, result.data.version, null)).then(back => { if (back.ok) onChanged(back.data, "Deshecho."); else onSaid("No se pudo deshacer. Ábrela y vuelve a intentar."); });
    onChanged(result.data, outcome === "took_place" ? `Anotado: la entrevista de ${who} se hizo.` : `Anotado. Si le vas a poner otra fecha, está en «Por agendar».`, undo);
  }
  async function remind() {
    const results = await run("nudge", async () => { const out = []; for (const guest of missing) out.push(await reach(nudgeAction(interview.vacancy.id, interview.id, guest.id))); return out; });
    const names = listNames(missing.map(guest => givenName(guest.name))), sent = results.filter(result => result.ok).length, already = results.filter(result => !result.ok && result.code === "already_reminded").length;
    if (sent > 0) return onSaid(`Le recordamos a ${sent === missing.length ? names : `${sent} de ${missing.length}`} que ${sent === 1 ? "confirme" : "confirmen"}.`);
    setError(already === results.length ? "Hoy ya recibieron un correo de esta entrevista. Mañana puedes recordarles otra vez." : "El recordatorio no salió. Vuelve a intentar.");
  }

  const spin = (what: string) => busy === what && <Spinner aria-hidden="true" />;
  return <Sheet open onOpenChange={next => { if (!next && !busy) onClose(); }}>
    <SheetContent side="right" showCloseButton={false} initialFocus={title} className="gap-0 bg-card max-sm:[--sheet-inset:0px] max-sm:data-[side=right]:rounded-none max-sm:data-[side=right]:border-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[460px]">
      <SheetHeader className="flex-row items-start gap-3 border-b py-4 pr-4">
        <div className="min-w-0 flex-1"><SheetTitle ref={title} tabIndex={-1} className="text-xl leading-snug font-semibold tracking-tight break-words outline-none">{interview.candidate.full_name}</SheetTitle>
          <SheetDescription className="mt-0.5 text-[15px]">{capital(longDay(dayOf(starts(interview))))}, de {clock(at)} a {clock(at + interview.duration_minutes)}</SheetDescription></div>
        <SheetClose render={<Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label="Cerrar" />}><X aria-hidden="true" /></SheetClose>
      </SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 max-sm:px-5">
        {!interview.mine && <p className="mb-4 rounded-2xl bg-muted px-4 py-3 text-[15px]">Te invitaron a esta entrevista. La organiza {interview.scheduled_by_name}.</p>}
        {!interview.candidate.active && !over && <p className="mb-4 rounded-2xl bg-status-review/10 px-4 py-3 text-[15px]"><b className="font-semibold">{who} ya no está en el proceso.</b> La entrevista sigue en pie hasta que la canceles.</p>}
        {!over && no.map(guest => <Decline key={guest.id} guest={guest} />)}
        {tell && <><h3 className="mb-2.5 text-[17px] font-semibold tracking-tight">¿Cómo fue la entrevista?</h3>
          <div className="mb-6 grid gap-2">{HOW.map(({ outcome, icon: Icon, help, tone }) => <button key={outcome} type="button" disabled={busy !== null} onClick={() => void say(outcome)} className="flex min-h-16 cursor-pointer items-center gap-3.5 rounded-2xl bg-card px-4 py-2.5 text-left ring-1 ring-border outline-none ring-inset hover:bg-muted/60 focus-visible:pf-focus-outline disabled:opacity-60 motion-safe:transition-[scale,background-color] motion-safe:active:scale-[.985]">
            <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-full [&>svg]:size-4", tone)}>{busy === outcome ? <Spinner /> : <Icon strokeWidth={2.6} />}</span><span className="min-w-0"><span className="block font-semibold">{OUTCOME_LABEL[outcome]}</span><span className="block text-sm text-pretty text-muted-foreground">{help()}</span></span></button>)}</div></>}
        {interview.outcome && <div className="mb-5 flex items-center gap-3 rounded-2xl bg-muted px-4 py-3 text-[15px]"><span className="min-w-0 flex-1"><b className="font-semibold">{OUTCOME_LABEL[interview.outcome]}.</b> {interview.outcome === "took_place" ? "Lo que sigue lo ves en su ficha." : `Si le vas a poner otra fecha, está en «Por agendar».`}</span>
          {interview.can.outcome && <Button type="button" variant="ghost" className="min-h-11 shrink-0" disabled={busy !== null} onClick={() => void say(null)}>{spin("undo") || <Undo2 aria-hidden="true" />}Corregir</Button>}</div>}
        {tell && <h3 className="mb-1 text-[15px] font-semibold">Quién estaba invitado</h3>}
        <ul>{interview.guests.map(guest => { const { label, icon: Icon, tone } = ANSWER[guest.response]; return <li key={guest.id} className="flex items-center gap-3 border-t border-border py-3 first:border-0 first:pt-1">
          {guest.kind === "member" ? <MemberFace id={guest.user_id} name={guest.name} className="size-10" /> : <Avatar aria-hidden="true" className="size-10"><AvatarFallback className={cn("text-[13px]", accentAvatar)}>{initials(guest.name)}</AvatarFallback></Avatar>}
          <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold break-words">{guest.me ? "Tú" : guest.name}</span><span className="block truncate text-sm text-muted-foreground">{roleOf(guest, interview)}</span></span>
          {!over && <span className={cn("flex shrink-0 items-center gap-1 text-sm font-semibold", tone)}><Icon aria-hidden="true" className="size-3.5" strokeWidth={2.6} />{label}</span>}</li>; })}</ul>
        <dl className="mt-2 text-[15px] [&>div]:flex [&>div]:min-h-14 [&>div]:items-center [&>div]:gap-3.5 [&>div]:border-t [&>div]:border-border [&>div]:py-2.5 [&_svg]:size-5 [&_svg]:shrink-0">
          <div><BriefcaseBusiness aria-hidden="true" className="text-muted-foreground" /><dt className="sr-only">Vacante</dt><dd className="min-w-0 flex-1"><Link href={`/empresa/vacantes/${interview.vacancy.id}/pipeline?candidato=${interview.candidate.participation_id}`} className="font-medium break-words text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline">{interview.vacancy.title}</Link>{interview.client && <span className="block text-sm text-muted-foreground">{interview.client.name}</span>}</dd></div>
          <div><Way aria-hidden="true" className="text-muted-foreground" /><dt className="sr-only">Cómo</dt><dd className="min-w-0 flex-1"><span className="font-medium">{way.label}</span>, {duration(interview.duration_minutes)}<span className={cn("block text-sm [overflow-wrap:anywhere]", interview.place ? "text-muted-foreground" : "font-medium text-status-review")}>{interview.place ?? way.missing}</span></dd>
            {!over && interview.place && <Button type="button" variant="outline" className="min-h-11 shrink-0" {...(link ? { nativeButton: false, render: <a href={link} target="_blank" rel="noreferrer noopener" /> } : interview.mode === "phone" ? { nativeButton: false, render: <a href={`tel:${interview.place.replace(/[^\d+]/g, "")}`} /> } : { onClick: () => void navigator.clipboard.writeText(interview.place!).then(() => onSaid("Copiado."), () => setError("No se pudo copiar.")) })}>
              {link ? <><ExternalLink aria-hidden="true" />{interview.mode === "video" ? "Entrar" : "Abrir"}</> : interview.mode === "phone" ? <><Phone aria-hidden="true" />Llamar</> : <><Copy aria-hidden="true" />Copiar</>}</Button>}</div>
        </dl>
        {interview.message && <div className="mt-3 border-t border-border pt-3 text-[15px]"><p className="text-sm font-semibold text-muted-foreground">Lo que les escribiste</p><p className="mt-1 break-words whitespace-pre-line">{interview.message}</p></div>}
        {interview.can.change && <Button type="button" variant="ghost" className="mt-2 -ml-3 h-auto min-h-11 text-left whitespace-normal text-primary-text" onClick={() => onEdit(interview)}><PencilLine aria-hidden="true" />{interview.place ? "Cambiar el lugar, la duración o quién entra" : interview.mode === "video" ? "Agregar el enlace o cambiar algo más" : "Agregar lo que falta o cambiar algo más"}</Button>}
        {interview.can.outcome && !over && !interview.outcome && !asking && <Button type="button" variant="ghost" className="mt-3 -ml-3 min-h-11 text-primary-text" onClick={() => setAsking(true)}>Ya terminó, decir cómo fue</Button>}
      </div>
      {(interview.can.change || interview.can.cancel) && <SheetActions status={error && <ActionStatus id="interview-error" tone="error" text={error} />}>
        {interview.can.cancel && <Button type="button" variant="ghost" className="text-status-danger hover:text-status-danger" disabled={busy !== null} onClick={() => setCancelling(true)}>Cancelarla</Button>}
        {interview.can.change && <Button type="button" variant={pending && no.length === 0 ? "outline" : "default"} disabled={busy !== null} onClick={() => onMove(interview)}>{no.length > 0 ? "Buscar otra hora" : "Cambiar hora"}</Button>}
        {pending && no.length === 0 && <Button type="button" disabled={busy !== null} onClick={() => void remind()}>{spin("nudge") || <BellRing aria-hidden="true" />}{missing.length === 1 ? "Recordarle" : "Recordarles"}</Button>}
      </SheetActions>}
      {!(interview.can.change || interview.can.cancel) && error && <div className="border-t px-6 py-3"><ActionStatus id="interview-error" tone="error" text={error} /></div>}
      {cancelling && <CancelDialog interview={interview} onClose={() => setCancelling(false)} onDone={next => onChanged(next, `Cancelaste la entrevista de ${who}.`)} />}
    </SheetContent>
  </Sheet>;
}

/** Cancelling tells other people, so it says who before doing it (S7). It cannot be undone: the emails leave at once. */
export function CancelDialog({ interview, onClose, onDone }: { interview: Interview; onClose: () => void; onDone: (next: Interview) => void }) {
  const id = useId(), [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const who = givenName(interview.candidate.full_name), told = interview.guests.filter(guest => guest.told).map(guest => guest.me ? "ti" : givenName(guest.name));
  async function cancel() {
    setBusy(true); setError(null);
    const result = await reach(cancelAction(interview.vacancy.id, interview.id, interview.version, message.trim() || null));
    setBusy(false);
    if (result.ok) return onDone(result.data);
    setError(result.code === "interview_changed" ? "Alguien respondió o la cambió hace un momento. Ciérrala, revisa lo último y vuelve a intentar." : failureOf(result, true));
  }
  return <Dialog open onOpenChange={next => { if (!next && !busy) onClose(); }}><DialogContent className="sm:max-w-md">
    <DialogHeader><DialogTitle className="pr-10 leading-snug text-balance">¿Cancelar la entrevista de {who}?</DialogTitle>
      <DialogDescription className="text-[15px] text-pretty">{told.length > 0 ? `Le avisamos por correo a ${listNames(told)}.` : "Nadie había recibido la invitación, así que nadie recibe un correo."}{interview.candidate.active && ` ${who} sigue en el proceso.`}</DialogDescription></DialogHeader>
    {told.length > 0 && <div><label htmlFor={id} className="mb-2 block text-[15px] font-semibold">Un mensaje para {told.length === 1 ? told[0] : "ellos"} <span className="font-normal text-muted-foreground">Opcional</span></label><Textarea id={id} maxLength={MAX_CANCEL} value={message} onChange={event => setMessage(event.target.value)} className="min-h-24" /></div>}
    {error && <ActionStatus id="cancel-error" tone="error" text={error} />}
    <DialogFooter><Button type="button" variant="outline" className="max-sm:h-12" disabled={busy} onClick={onClose}>Dejarla igual</Button><Button type="button" variant="destructive" className="max-sm:h-12" disabled={busy} aria-busy={busy} onClick={() => void cancel()}>{busy && <Spinner aria-hidden="true" />}{told.length > 0 ? "Cancelar y avisar" : "Cancelarla"}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
