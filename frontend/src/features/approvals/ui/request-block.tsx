"use client";
import { FaceSign, MemberFace } from "@/features/avatars/ui/member-face";
import { useEffect, useId, useState } from "react";
import { cn } from "cn";
import { Check, ChevronDown, Clock3, MessageCircleQuestion, PencilLine, UserStar, X } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { longDay } from "@/features/client-portal/dates";
import { givenName } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import { loadParticipationAction } from "@/features/pipeline-movement/actions";
import type { Board, Participation } from "@/features/pipeline-movement/model";
import { askApprovalAction, sendParticipationMessageAction } from "../actions";
import { MAX_TEXT, refusal, whyNot, type Message } from "../model";
import { Messages, MessageForm } from "./messages";
import { together } from "@/lib/reads/together";

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const answererOf = (item: Participation) => item.approval?.answerer_name ? givenName(item.approval.answerer_name) : "los dueños";

/** What is asked about somebody, with the note of the recruiter; what was answered; or asking for it. Nothing where nobody is asked. */
export function RequestBlock({ vacancyId, item, board, locked, titled = false, onChanged, onReplied }: { vacancyId: string; item: Participation; board: Board; locked: boolean; /** The page says already who asks. */ titled?: boolean; onChanged: () => void; onReplied?: () => void }) {
  const { approval } = item, asks = board.approval_stage_ids?.includes(item.stage_id) ?? false;
  const [writing, setWriting] = useState(false), [text, setText] = useState(approval?.note ?? ""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), id = useId();
  useEffect(() => { setWriting(false); setError(null); setText(approval?.note ?? ""); }, [approval?.id, approval?.note]);
  // The board says only that there is a question: what was written comes with the person.
  const known = approval?.messages, key = approval && !known ? `${approval.id}:${approval.question ?? false}:${approval.status}` : null, [read, setRead] = useState<{ key: string; messages: Message[] | null } | null>(null), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const done = (messages: Message[] | null) => { if (live) setRead({ key, messages }); };
    void together(loadParticipationAction, vacancyId, item.id).then(result => done(result.ok ? result.data.approval?.messages ?? [] : null), () => done(null));
    return () => { live = false; };
  }, [key, vacancyId, item.id, attempt]);
  if (item.discard) return null;
  if (!approval && item.team_declined) return <section aria-label="Visto bueno" className="flex gap-3 rounded-2xl bg-muted/60 p-4"><MemberFace name={item.team_declined.by_name} className="size-9"><FaceSign><X /></FaceSign></MemberFace>
    <div className="min-w-0"><p className="text-[15px] leading-snug font-semibold text-pretty break-words">{givenName(item.team_declined.by_name)} dijo que no avanza</p><p className="mt-0.5 text-sm leading-snug text-pretty break-words text-muted-foreground">{whyNot(item.team_declined.reason_code, item.team_declined.comment) || "No dijo el motivo."}</p></div></section>;
  if (!approval && !asks) return null;
  const waiting = approval?.status === "waiting", again = !waiting, who = answererOf(item), name = givenName(item.candidate.full_name);

  async function send() {
    if (busy) return;
    setBusy(true); setError(null);
    const result = await reach(askApprovalAction(vacancyId, item.id, text.trim() || null));
    setBusy(false);
    if (!result.ok) return setError(refusal(result.code));
    setWriting(false); onChanged();
  }

  const messages = known ?? (read?.key === key ? read?.messages : undefined), asked = waiting && !!approval.question, last = messages?.at(-1), question = asked && last?.side === "approver" ? last : null;
  const Icon = !approval ? UserStar : asked ? MessageCircleQuestion : waiting ? Clock3 : approval.status === "approved" ? Check : X;
  // Not twice: what they wrote to each other already carries their faces.
  const face = !approval || question && messages!.length > 1 ? null : asked ? question?.author_name ?? approval.answerer_name : waiting ? approval.answerer_name : approval.answered_by_name;
  const title = !approval ? "Todavía no le pides el visto bueno a nadie"
    : asked ? question || approval.answerer_name ? `${question ? givenName(question.author_name) : who} pregunta por ${name}` : `Te preguntan por ${name}`
    : waiting ? `Espera el visto bueno de ${who}`
    : `${givenName(approval.answered_by_name ?? "El encargado")} ${approval.status === "approved" ? "dio el visto bueno" : "dijo que no avanza"}`;
  const detail = !approval ? `${name} ya estaba aquí cuando lo encendieron.`
    : asked ? !question ? messages === undefined ? "Un momento…" : "No pudimos leer la pregunta." : messages!.length === 1 ? `«${question.body}»` : "Contesta para que pueda decidir."
    : waiting ? approval.late ? "Ya se pasó de tiempo. También le aparece al dueño." : `Tiene hasta el ${longDay(approval.due_at, zone())}.`
    : approval.status === "approved" ? approval.settled ? "Te toca moverlo." : "Pasa solo en unos segundos." : whyNot(approval.reason_code, approval.comment) || "No dijo el motivo.";
  return <section aria-label="Visto bueno" className="flex flex-col gap-3 rounded-2xl bg-muted/60 p-4">
    <div className="flex gap-3">{face ? <MemberFace name={face} className="size-9"><FaceSign className={cn(approval?.status === "approved" && "text-status-success", approval?.late && waiting && "text-status-review")}><Icon /></FaceSign></MemberFace>
      : <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0 text-primary-text", approval?.late && waiting && "text-status-review")} />}
      <div className="min-w-0">{!(asked && titled) && <p className="text-[15px] leading-snug font-semibold text-pretty break-words">{title}</p>}<p className={cn("text-pretty break-words whitespace-pre-wrap", asked && titled ? "text-[15px] leading-relaxed" : "mt-0.5 text-sm leading-snug text-muted-foreground")}>{detail}</p></div></div>
    {question && messages!.length > 1 && <Messages messages={messages!} mySide="recruiter" />}
    {question && !locked && <MessageForm label="Tu respuesta" submitLabel="Responder" onSend={(body, message) => sendParticipationMessageAction(vacancyId, item.id, message, body)} onSent={() => { onChanged(); onReplied?.(); }} />}
    {asked && !question && messages !== undefined && <Button type="button" variant="outline" className="h-10 self-start bg-card max-sm:h-11" onClick={() => { setRead(null); setAttempt(count => count + 1); }}>Reintentar</Button>}
    {waiting && !asked && approval.note && !writing && <p className="rounded-xl bg-card px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ring-1 ring-border">{approval.note}</p>}
    {!asked && !!messages?.length && <details className="group"><summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg text-sm font-medium outline-none focus-visible:pf-focus-ring max-sm:min-h-11 [&::-webkit-details-marker]:hidden"><ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />Lo que se preguntaron</summary>
      <div className="pt-2"><Messages messages={messages} mySide="recruiter" /></div></details>}
    {!locked && !asked && (writing || !approval ? <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">Notas del reclutador{waiting ? `, para ${who}` : ""}</label>
      <Textarea id={id} rows={3} maxLength={MAX_TEXT} value={text} placeholder="Buena entrevista, llevó un almacén con SAP…" onChange={event => setText(event.target.value)} className="min-h-20 bg-card text-base lg:text-sm" />
      <div className="flex flex-wrap gap-2"><Button type="button" className="h-10 max-sm:h-11" disabled={busy} aria-busy={busy} onClick={() => void send()}>{busy && <Spinner aria-hidden="true" data-icon="inline-start" />}{waiting ? "Guardar nota" : "Pedir el visto bueno"}</Button>
        {approval && <Button type="button" variant="ghost" className="h-10 max-sm:h-11" disabled={busy} onClick={() => { setWriting(false); setText(approval.note ?? ""); }}>Cancelar</Button>}</div></div>
      : waiting ? <Button type="button" variant="outline" className="h-10 self-start bg-card max-sm:h-11" onClick={() => setWriting(true)}><PencilLine aria-hidden="true" data-icon="inline-start" />{approval.note ? "Cambiar tu nota" : "Dejarle una nota"}</Button>
      : again && approval.settled && asks && <Button type="button" variant="outline" className="h-10 self-start bg-card max-sm:h-11" onClick={() => { setText(""); setWriting(true); }}>Volver a pedirlo</Button>)}
    {error && <ActionStatus id={`${id}-error`} tone="error" text={error} />}
  </section>;
}
