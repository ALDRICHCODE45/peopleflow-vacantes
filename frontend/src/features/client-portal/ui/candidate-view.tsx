"use client";

import { displayPhone } from "@/lib/phone";
import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { cn } from "cn";
import { BriefcaseBusiness, CalendarDays, ChevronRight, Coins, FileDown, FileText, Mail, MapPin, MessageSquare, Phone } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { cvPath } from "../api";
import { clock, when } from "../dates";
import { answered, givenName, salaryText, startText, yearsText, type Submission } from "../model";
import { RESULT } from "./group-view";
import { useZone } from "./hooks";
import { BigButton, BottomBar, DrawnMark, PersonAvatar, RecruiterSays } from "./parts";
import { InlineError } from "./sheets";

const PDF = "application/pdf";

/** One person: why the recruiter chose them first, then the facts, what was asked for, and the ways to know more. */
/** `preview`: the recruiter reading it before sending. Nothing leaves the page and its title is not the page's. */
export function CandidateView({ item, morph, headingRef, onCv, onAsk, preview, interview }: { item: Submission; /** The one they have with this person, over everything else. */ interview?: ReactNode; morph: boolean; headingRef?: Ref<HTMLHeadingElement>; onCv: () => void; onAsk: () => void; preview?: boolean }) {
  const Heading = preview ? "h4" : "h1";
  const name = givenName(item.candidate_name);
  const recruiter = givenName(item.recruiter_name);
  const work = [item.candidate_role, item.candidate_current_employer].filter(Boolean).join(" en ");
  const facts: { icon: ReactNode; text: string; href?: string }[] = [];
  if (item.candidate_experience_years) facts.push({ icon: <BriefcaseBusiness />, text: yearsText(item.candidate_experience_years) });
  if (item.candidate_city) facts.push({ icon: <MapPin />, text: item.candidate_city });
  if (item.candidate_can_start) facts.push({ icon: <CalendarDays />, text: startText(item.candidate_can_start) });
  if (item.candidate_salary) facts.push({ icon: <Coins />, text: salaryText(item.candidate_salary) });
  if (item.candidate_phone) facts.push({ icon: <Phone />, text: displayPhone(item.candidate_phone), href: `tel:${item.candidate_phone.replace(/[^+\d]/g, "")}` });
  if (item.candidate_email) facts.push({ icon: <Mail />, text: item.candidate_email, href: `mailto:${item.candidate_email}` });

  return <div className="mx-auto w-full max-w-[42.5rem] px-5 pt-2 pb-8 @xl:max-w-[45rem] @xl:px-10 @xl:pt-6 @xl:pb-12">
    <div className="grid grid-cols-[4rem_1fr] items-start gap-3.5 pt-2">
      <PersonAvatar name={item.candidate_name} size="lg" morph={morph} />
      <div className="min-w-0"><Heading ref={headingRef} tabIndex={-1} className="text-[25px] leading-[1.15] font-semibold tracking-tight text-balance break-words outline-none">{item.candidate_name}</Heading>
        {work && <p className="mt-1 text-[15px] leading-snug text-pretty text-muted-foreground">{work}</p>}</div>
    </div>
    {facts.length > 0 && <ul className="mt-4.5 flex flex-wrap gap-x-4.5 gap-y-2 text-[15px]">{facts.map(fact => <li key={fact.text} className="flex min-w-0 items-center gap-1.5 [&>svg]:size-[18px] [&>svg]:flex-none [&>svg]:text-muted-foreground">
      {fact.icon}{fact.href && !preview ? <a href={fact.href} className="-my-2 min-w-0 rounded-sm py-2 break-all text-primary-text underline-offset-4 outline-none hover:underline focus-visible:pf-focus-outline">{fact.text}</a> : <span className="min-w-0 break-words">{fact.text}</span>}</li>)}</ul>}
    {interview && <section aria-label={`Tu entrevista con ${name}`} className="mt-5.5 rounded-2xl bg-card p-4 ring-1 ring-border @xl:bg-background"><h2 className="mb-2.5 text-[17px] leading-snug font-semibold tracking-[-0.01em]">Tu entrevista con {name}</h2>{interview}</section>}
    {item.recruiter_note && <RecruiterSays featured className="mt-5.5" text={item.recruiter_note} author={`${item.recruiter_name}, sobre ${name}`} />}

    {item.checklist.length > 0 && <section className="mt-7.5"><h2 className="text-[19px] leading-snug font-semibold tracking-[-0.01em]">Lo que pediste</h2>
      <ul className="mt-2">{item.checklist.map((criterion, index) => {
        const mark = RESULT[criterion.result];
        return <li key={index} className="grid grid-cols-[1.5rem_1fr] gap-x-3 gap-y-0.5 py-3.5 not-first:border-t not-first:border-border">
          <span aria-hidden="true" className={cn("relative grid size-6 place-items-center overflow-hidden rounded-full before:absolute before:inset-0 before:bg-current before:opacity-12", mark.tone)}><mark.icon className="size-3.5" strokeWidth={3} /></span>
          <span className="min-w-0"><span className="block leading-snug font-semibold break-words">{criterion.label}{criterion.importance === "desirable" && <span className="font-normal text-muted-foreground"> · Deseable</span>}</span>
            <span className="block text-[15px] leading-normal break-words text-muted-foreground"><span className={cn("font-semibold", mark.tone)}>{mark.word}{criterion.note && "."}</span>{criterion.note && ` ${criterion.note}`}</span></span>
        </li>;
      })}</ul></section>}

    <section aria-label="Saber más" className="mt-7.5 grid gap-2.5">
      {item.has_cv && (item.cv_type === PDF
        ? <MoreRow icon={<FileText />} title="Ver su CV" detail="Se abre aquí mismo" onClick={onCv} />
        : <MoreRow icon={<FileDown />} title="Descargar su CV" detail="Documento de Word" {...(preview ? { onClick: onCv } : { href: cvPath(item.id) })} />)}
      <MoreRow icon={<MessageSquare />} title={`Preguntarle a ${recruiter}`} detail={answered(item) ? "Lo que quieras saber" : "Puedes decidir después"} onClick={onAsk} />
      <Conversation item={item} recruiter={recruiter} />
      {!interview && <p className="mt-1 text-sm text-pretty text-muted-foreground">¿Quieres hablar con {name}? {recruiter} lo coordina contigo.</p>}
    </section>
  </div>;
}

function MoreRow({ icon, title, detail, onClick, href }: { icon: ReactNode; title: string; detail: string; onClick?: () => void; href?: string }) {
  const className = "pf-portal-press flex min-h-16 w-full items-center gap-3 rounded-2xl bg-card px-3.5 py-2.5 text-left ring-1 ring-border outline-none hover:ring-brand-selected-edge focus-visible:pf-focus-outline @xl:bg-background";
  const body = <>
    <span aria-hidden="true" className="grid size-10 flex-none place-items-center rounded-xl bg-muted text-muted-foreground [&>svg]:size-5">{icon}</span>
    <span className="min-w-0 flex-1"><span className="block leading-snug font-semibold">{title}</span><span className="block text-sm text-muted-foreground">{detail}</span></span>
    <ChevronRight aria-hidden="true" className="size-5 flex-none text-muted-foreground" />
  </>;
  return href ? <a href={href} download className={className}>{body}</a> : <button type="button" onClick={onClick} className={className}>{body}</button>;
}

function Conversation({ item, recruiter }: { item: Submission; recruiter: string }) {
  const zone = useZone();
  if (item.messages.length === 0) return null;
  const waiting = item.messages.at(-1)?.author_kind === "client_contact";
  return <><ol aria-label={`Mensajes con ${recruiter}`} className="grid gap-2">{item.messages.map((message, index) => {
    const ours = message.author_kind === "client_contact";
    return <li key={index} className={cn("pf-portal-rise rounded-2xl px-4 py-3 text-[15px]", ours ? "ml-6 bg-muted" : "mr-6 bg-brand-wash ring-1 ring-brand-selected-edge/40")}>
      <span className="block text-sm font-semibold text-muted-foreground">{message.mine ? "Tú" : givenName(message.author_name)} <span className="font-normal">{when(message.created_at, zone)}</span></span>
      <span className="block break-words whitespace-pre-line">{message.body}</span>
    </li>;
  })}</ol>
    {waiting && <p className="ml-6 px-1 text-sm text-muted-foreground">{recruiter} te contesta por correo.</p>}</>;
}

export type BarState = { busy: "approved" | "rejected" | null; error: string | null; changing: boolean; /** Someone else answered while this person was deciding. */ beaten: boolean };

/** The one decision of the page, always under the thumb. It says what is stored, never what was merely tapped. */
export function DecisionBar({ item, state, canDecide, next, single, onApprove, onReject, onRetry, onChange, onKeep, onAsk, onNext, onSummary }: {
  item: Submission; state: BarState; canDecide: boolean; next?: Submission; single: boolean;
  onApprove: () => void; onReject: () => void; onRetry: () => void; onChange: () => void; onKeep: () => void; onAsk: () => void; onNext: () => void; onSummary: () => void;
}) {
  const zone = useZone();
  const name = givenName(item.candidate_name);
  const recruiter = givenName(item.recruiter_name);
  const shown = state.error ? "error" : state.busy ? "busy" : answered(item) && !state.changing ? "answer" : "choice";
  const bar = useRef<HTMLDivElement>(null);
  const before = useRef(shown);
  // The button that was pressed disappears with its answer. Whoever moves with a keyboard or a screen reader goes on from
  // the button that took its place, not from the top of the page.
  useEffect(() => {
    if (before.current === shown) return;
    before.current = shown;
    if (shown === "busy" || (document.activeElement && document.activeElement !== document.body)) return;
    bar.current?.querySelector<HTMLElement>("[data-main]")?.focus({ preventScroll: true });
  }, [shown]);
  const link = "inline-flex min-h-11 flex-none items-center rounded-md px-1 font-semibold text-primary-text outline-none focus-visible:pf-focus-outline active:opacity-70";

  if (answered(item) && !state.changing && !state.busy) {
    const yes = item.status === "approved";
    const other = item.decided_by_me ? null : givenName(item.decided_by ?? "Otra persona");
    const title = other ? (yes ? `A ${other} le interesa ${name}` : `${other} decidió no avanzar con ${name}`) : yes ? `Te interesa ${name}` : `${name} no avanza`;
    const detail = item.can_change && item.effective_at ? `Puedes cambiarla hasta las ${clock(item.effective_at, zone)}` : other && item.decided_at ? `Respondió ${state.beaten ? "un momento antes que tú" : when(item.decided_at, zone)}` : `${recruiter} ya recibió tu respuesta`;
    return <BottomBar ref={bar}>
      <div role="status" className="pf-portal-rise mb-2.5 flex min-h-11 items-center gap-3">
        <DrawnMark yes={yes} />
        <span className="min-w-0 flex-1 leading-snug font-semibold break-words">{title}<span className="block text-sm font-normal text-muted-foreground">{detail}</span></span>
        <button type="button" className={link} onClick={item.can_change ? onChange : onAsk}>{item.can_change ? "Cambiar" : other ? "Preguntar" : "Escribirle"}</button>
      </div>
      {next ? <BigButton data-main="" className="w-full" onClick={onNext}>Ver a {givenName(next.candidate_name)}<ChevronRight aria-hidden="true" /></BigButton> : <BigButton data-main="" className="w-full" onClick={onSummary}>{single ? "Terminar" : "Ver mis respuestas"}</BigButton>}
    </BottomBar>;
  }

  if (!canDecide) return <BottomBar ref={bar}>
    <p className="mb-2.5 text-[15px] leading-snug text-pretty text-muted-foreground">Puedes ver y preguntar. La respuesta la da otra persona de tu equipo.</p>
    <div className="flex gap-2.5"><BigButton variant="outline" className="flex-1 bg-card" onClick={onAsk}>Preguntarle a {recruiter}</BigButton>
      {next && <BigButton className="flex-1" onClick={onNext}>Ver a {givenName(next.candidate_name)}</BigButton>}</div>
  </BottomBar>;

  const busy = state.busy !== null;
  return <BottomBar ref={bar}>
    {state.error && <div className="mb-2.5"><InlineError>{state.error}</InlineError></div>}
    {state.changing && !state.error && <div className="mb-1 flex items-center justify-between gap-3 text-[15px]"><span className="text-muted-foreground">Tu respuesta sigue como estaba hasta que elijas otra.</span><button type="button" className={link} onClick={onKeep}>Dejarla así</button></div>}
    {state.error
      ? <div className="flex gap-2.5"><BigButton variant="outline" className="flex-1 bg-card" onClick={onKeep}>Cancelar</BigButton><BigButton data-main="" className="flex-[1.35]" onClick={onRetry}>Reintentar</BigButton></div>
      : <div className="flex gap-2.5">
          <BigButton variant="outline" className="flex-1 bg-card" disabled={busy} aria-busy={state.busy === "rejected"} onClick={onReject}>{state.busy === "rejected" ? <><Spinner aria-hidden="true" />Enviando</> : "No avanzar"}</BigButton>
          <BigButton data-main="" className="flex-[1.35]" disabled={busy} aria-busy={state.busy === "approved"} onClick={onApprove}>{state.busy === "approved" ? <><Spinner aria-hidden="true" />Enviando</> : "Me interesa"}</BigButton>
        </div>}
  </BottomBar>;
}
