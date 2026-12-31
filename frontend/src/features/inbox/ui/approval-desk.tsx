"use client";
import { FaceSign, MemberFace } from "@/features/avatars/ui/member-face";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { Check, CircleHelp, FileText, MessageCircleQuestion, ThumbsUp, Undo2, X } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { SheetActions } from "@/components/feedback/sheet-actions";
import { StateCard } from "@/components/feedback/state-card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ChoiceList } from "@/components/ui/choice-list";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { answerApprovalAction, loadApprovalAction, sendApprovalMessageAction, undoApprovalAction } from "@/features/approvals/actions";
import { MAX_TEXT, OVER, REASONS, refusal, whyNot, type Answer, type Reading } from "@/features/approvals/model";
import { Messages, MessageForm } from "@/features/approvals/ui/messages";
import { when } from "@/features/client-portal/dates";
import { givenName, initials } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import type { Failure, Result } from "@/features/clients/model";
import { CandidateProfile } from "@/features/pipeline-movement/candidate-sheet";
import { evaluateCriterion } from "@/features/vacancy-checklist/evaluate";
import { accentAvatar } from "@/lib/accent";
import { useNews } from "@/lib/news";
import { FOOT_COLUMN, DetailHead, DetailLoading, SolvedFoot, type DetailProps } from "./inbox-detail";
import { together } from "@/lib/reads/together";

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const H3 = "text-[13px] font-medium text-muted-foreground";

/** Six rows of «Sin dato» help nobody to decide. */
const hasProfile = ({ location, skills, years_of_experience: years, seniority, education, languages }: Reading["candidate"]["profile"]) =>
  !!location || skills.length > 0 || years !== null || seniority !== null || !!education.highest_completed || !!education.in_progress || languages.length > 0;

/** One person, and whether they go on. Everything that helps to decide is here: whoever answers does not open the vacancy. */
export function ApprovalDesk({ item, busy, next, onBack, onNext, onSolved, onSnooze, onBringBack, onAgain, onReplaced }: DetailProps) {
  const id = item.approval!.id, [reading, setReading] = useState<Reading | null>(null), [failure, setFailure] = useState<Failure | null>(null), [attempt, setAttempt] = useState(0);
  const [saying, setSaying] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [no, setNo] = useState(false), [asking, setAsking] = useState(false), question = useState(""), [reason, setReason] = useState<string | null>(null), [comment, setComment] = useState("");
  const [over, setOver] = useState<{ said: string; undo: boolean } | null>(null), running = useRef(false), live = useRef(true), heading = useRef<HTMLHeadingElement>(null), form = useRef<HTMLDivElement>(null);
  useEffect(() => { live.current = true; if (window.matchMedia("(max-width: 1023px)").matches) heading.current?.focus({ preventScroll: true }); return () => { live.current = false; }; }, []);
  useEffect(() => {
    let mine = true;
    void reach(together(loadApprovalAction, id)).then(result => { if (!mine) return; if (result.ok) { setReading(result.data); setFailure(null); } else setFailure(result); });
    return () => { mine = false; };
  }, [id, attempt]);
  // A reply, or an answer of somebody else, may arrive while it is open.
  useNews(() => { if (!running.current) setAttempt(count => count + 1); }, true);
  useEffect(() => { if (no || asking) form.current?.scrollIntoView({ block: "nearest" }); }, [no, asking]);

  const whom = reading?.asked_by_name ? givenName(reading.asked_by_name) : "quien lleva la vacante", sent = useRef(false), talk = useRef<HTMLElement>(null);
  // What was just asked is there to be seen.
  useEffect(() => { if (sent.current && reading) { sent.current = false; talk.current?.scrollIntoView({ block: "nearest" }); } }, [reading]);
  const name = givenName(item.candidates[0].full_name), waiting = reading?.status === "waiting" && !over;
  const finish = useCallback((said: string, undo: boolean) => { setOver({ said, undo }); onSolved(item); }, [item, onSolved]);
  /** One request at a time, whatever is pressed. */
  async function run<T>(what: string, action: () => Promise<Result<T>>, done: (data: T) => void) {
    if (running.current) return;
    running.current = true; setSaying(what); setError(null);
    const result = await reach(action());
    running.current = false;
    if (!live.current) return;
    setSaying(null);
    if (result.ok) return done(result.data);
    if (OVER.includes(result.code)) { finish(refusal(result.code, result.data), false); return setAttempt(count => count + 1); }
    setError(refusal(result.code));
  }
  const ask = () => { setAsking(true); setNo(false); };
  const say = (answer: Answer) => run(answer.decision, () => answerApprovalAction(id, answer), () => { setNo(false); finish(answer.decision === "approved" ? `Le diste el visto bueno a ${name}` : `Dijiste que ${name} no avanza`, true); setAttempt(count => count + 1); });
  const undo = () => run("undo", () => undoApprovalAction(id), ({ asked_id: asked }) => {
    if (asked) return onReplaced({ ...item, id: `approval:${asked}`, approval: { id: asked }, done: null, snoozed_until: null });
    finish("Se deshizo tu respuesta", false); setAttempt(count => count + 1);
  });

  function content() {
    if (failure && !reading) return OVER.includes(failure.code)
      ? <StateCard icon={Check} tone="empty" title={`${name} ya no espera tu respuesta`} description={refusal(failure.code)} />
      : <StateCard icon={CircleHelp} tone="error" title="No pudimos abrirlo" description={refusal(failure.code)} primaryAction={{ label: "Reintentar", onClick: () => { setFailure(null); setAttempt(count => count + 1); } }} />;
    if (!reading) return <DetailLoading />;
    const { candidate, answer } = reading, person = { id: candidate.participation_id, profile: candidate.profile, screening_answers: candidate.screening_answers };
    return <>
      {answer && <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-muted/60 p-4"><MemberFace name={answer.by_name} className="size-10"><FaceSign className={cn(answer.decision === "approved" && "text-status-success")}>{answer.decision === "approved" ? <ThumbsUp /> : <X />}</FaceSign></MemberFace>
        <div className="min-w-0 flex-1 basis-48"><p className="text-[15px] font-semibold text-pretty">{givenName(answer.by_name)} {answer.decision === "approved" ? "dio el visto bueno" : "dijo que no avanza"}</p><p className="mt-0.5 text-sm text-pretty break-words text-muted-foreground">{[whyNot(answer.reason_code, answer.comment), when(answer.at, zone())].filter(Boolean).join(" · ")}</p></div>
        {reading.can_undo && !over && <Button type="button" variant="outline" className="h-10 bg-card max-sm:h-11" disabled={saying !== null} aria-busy={saying === "undo"} onClick={() => void undo()}>{saying === "undo" ? <Spinner aria-hidden="true" data-icon="inline-start" /> : <Undo2 aria-hidden="true" data-icon="inline-start" />}Deshacer</Button>}
        {!waiting && !over && problem && <div className="w-full">{problem}</div>}</div>}
      <div className="flex flex-wrap items-center gap-3"><Avatar aria-hidden="true" className="size-12"><AvatarFallback className={accentAvatar}>{initials(candidate.full_name)}</AvatarFallback></Avatar>
        <div className="min-w-0 flex-1 basis-48"><p className="text-lg leading-snug font-semibold break-words">{candidate.full_name}</p>{candidate.profile.professional_title && <p className="text-sm break-words text-muted-foreground">{candidate.profile.professional_title}</p>}</div>
        <a href={`/api/company/approvals/${encodeURIComponent(id)}/cv`} download className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3.5 text-sm font-medium outline-none hover:bg-muted focus-visible:pf-focus-outline max-sm:h-11 max-sm:w-full max-sm:justify-center"><FileText aria-hidden="true" className="size-4" />Ver su CV</a></div>
      {reading.note ? <figure className="rounded-2xl bg-brand-selected px-4 py-3.5"><figcaption className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">{reading.asked_by_name && <MemberFace name={reading.asked_by_name} className="size-7" fallbackClassName={cn("text-[10px]", accentAvatar)} />}{reading.asked_by_name ? `Lo que le vio ${givenName(reading.asked_by_name)}` : "Nota de quien lleva la vacante"}</figcaption><blockquote className="mt-1 text-[15px] leading-relaxed text-pretty whitespace-pre-wrap break-words">{reading.note}</blockquote></figure>
        : <p className="text-sm text-pretty text-muted-foreground">{reading.asked_by_name ? givenName(reading.asked_by_name) : "Quien lleva la vacante"} no dejó una nota.</p>}
      {/* Three answers do not fit in the foot of a phone. */}
      {waiting && !asking && <Button type="button" variant="outline" className="h-11 bg-card sm:hidden" disabled={saying !== null} onClick={ask}><MessageCircleQuestion aria-hidden="true" data-icon="inline-start" />Preguntarle algo a {whom}</Button>}
      {candidate.criteria.length > 0 && <section className="flex flex-col gap-2.5"><h3 className={H3}>Lo que pide la vacante</h3><ul className="flex flex-col divide-y divide-border rounded-2xl ring-1 ring-border">{candidate.criteria.map(criterion => {
        const mark = candidate.marks.find(one => one.criterion_id.toLowerCase() === criterion.id.toLowerCase()), { result } = evaluateCriterion(criterion, person, mark), Icon = result === "met" ? Check : result === "not_met" ? X : CircleHelp;
        return <li key={criterion.id} className="flex gap-3 px-3.5 py-3"><Icon aria-hidden="true" className={cn("mt-0.5 size-4.5 shrink-0 text-muted-foreground", result === "met" && "text-status-success", result === "not_met" && "text-status-danger")} /><div className="min-w-0"><p className="text-[15px] leading-snug break-words"><span className="sr-only">{result === "met" ? "Cumple: " : result === "not_met" ? "No cumple: " : "Sin revisar: "}</span>{criterion.label}{criterion.importance === "desirable" && <span className="text-muted-foreground"> · deseable</span>}</p>{mark?.note && <p className="mt-0.5 text-sm text-pretty break-words text-muted-foreground">{mark.note}</p>}</div></li>;
      })}</ul></section>}
      {candidate.screening.length > 0 && <section className="flex flex-col gap-2.5"><h3 className={H3}>Lo que contestó al postularse</h3><dl className="flex flex-col gap-3.5">{candidate.screening.map(one => <div key={one.question_id}><dt className="text-sm break-words text-muted-foreground">{one.prompt}</dt><dd className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">{one.type === "open" ? one.answer.text : one.answer.label}</dd></div>)}</dl></section>}
      {hasProfile(candidate.profile) ? <CandidateProfile profile={candidate.profile} manual={false} correctedFields={[]} record={null} /> : <p className="text-sm text-pretty text-muted-foreground">Su perfil no tiene más datos. Lo demás está en su CV.</p>}
      {reading.messages.length > 0 && <section ref={talk} className="flex scroll-mb-24 lg:scroll-mb-4 flex-col gap-2.5"><h3 className={H3}>Lo que preguntaste</h3><Messages messages={reading.messages} mySide="approver" />
        {waiting && reading.messages.at(-1)!.side === "approver" && <p className="text-sm text-pretty text-muted-foreground">Esperas la respuesta de {whom}. Si ya no la necesitas, puedes decidir.</p>}</section>}
      {asking && waiting && <div ref={form} className="flex scroll-mb-24 lg:scroll-mb-4 flex-col gap-2 rounded-2xl p-4 ring-1 ring-border"><MessageForm label={`¿Qué quieres saber de ${name}?`} submitLabel="Enviar pregunta" draft={question} onSend={(body, message) => sendApprovalMessageAction(id, message, body)} onSent={() => { setAsking(false); sent.current = true; setAttempt(count => count + 1); onAgain(); }} onCancel={() => setAsking(false)} onOver={said => { finish(said, false); setAttempt(count => count + 1); }} /></div>}
      {over && !over.undo && question[0].trim() && <figure className="rounded-2xl p-4 ring-1 ring-border"><figcaption className={H3}>Lo que ibas a preguntar</figcaption><p className="mt-1 text-sm whitespace-pre-wrap break-words">{question[0]}</p></figure>}
      {no && waiting && <div ref={form} className="flex scroll-mb-24 lg:scroll-mb-4 flex-col gap-4 rounded-2xl p-4 ring-1 ring-border"><ChoiceList legend={`¿Por qué no avanza ${name}?`} options={REASONS.map(({ value, title }) => ({ value, title }))} value={reason} onValueChange={setReason} />
        <label className="flex flex-col gap-2 text-sm font-medium">Algo más (opcional)<Textarea rows={3} maxLength={MAX_TEXT} value={comment} onChange={event => setComment(event.target.value)} className="min-h-20 text-base font-normal lg:text-sm" /></label></div>}
    </>;
  }
  const icon = (what: string, Icon: typeof X) => saying === what ? <Spinner aria-hidden="true" data-icon="inline-start" /> : <Icon aria-hidden="true" data-icon="inline-start" />;
  const problem = error && <ActionStatus id="approval-error" tone="error" text={error} />;

  return <section aria-label={`¿Avanza ${name}?`} className="flex min-h-0 min-w-0 flex-1 flex-col bg-card lg:min-w-100">
    <DetailHead heading={heading} item={item} busy={busy} solved={over !== null} onBack={onBack} onSnooze={onSnooze} onBringBack={onBringBack}>{item.vacancy.title}</DetailHead>
    <div className="min-h-0 flex-1 px-4 py-5 sm:px-6 lg:overflow-y-auto lg:overscroll-contain"><div className="mx-auto flex w-full max-w-3xl flex-col gap-6">{content()}</div></div>
    {waiting && <div className={cn("max-lg:sticky max-lg:bottom-0", FOOT_COLUMN)}><SheetActions status={problem || undefined}>
      {no ? <><Button type="button" variant="outline" className="h-10" disabled={saying !== null} onClick={() => { setNo(false); setError(null); }}>Cancelar</Button>
        <Button type="button" className="h-10" disabled={saying !== null || reason === null} aria-busy={saying === "rejected"} onClick={() => void say({ decision: "rejected", reason_code: reason, comment: comment.trim() || null })}>{icon("rejected", X)}No avanza</Button></>
        : <>{!asking && <Button type="button" variant="ghost" className="h-10 max-sm:hidden" disabled={saying !== null} aria-label={`Preguntarle algo a ${whom}`} onClick={ask}><MessageCircleQuestion aria-hidden="true" data-icon="inline-start" />Preguntar</Button>}
          <Button type="button" variant="outline" className="h-10" disabled={saying !== null} onClick={() => { setNo(true); setAsking(false); }}><X aria-hidden="true" data-icon="inline-start" />No avanza</Button>
          <Button type="button" className="h-10" disabled={saying !== null} aria-busy={saying === "approved"} onClick={() => void say({ decision: "approved" })}>{icon("approved", ThumbsUp)}Sí, avanza</Button></>}
    </SheetActions></div>}
    {over && <SolvedFoot quiet={false} said={error ?? over.said} undo={over.undo ? () => void undo() : undefined} next={next} onNext={onNext} onBack={onBack} />}
  </section>;
}
