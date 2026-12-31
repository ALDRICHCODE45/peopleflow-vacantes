"use client";

import { MemberFace } from "@/features/avatars/ui/member-face";
import { Fragment, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "cn";
import { Check, Eye, MailWarning, MessageSquare, Send, Undo2, X, Zap } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { notifyActionResult } from "@/components/feedback/notify";
import { SectionEmpty } from "@/components/feedback/state-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { clock, dayParts, longDay, sentence, when } from "@/features/client-portal/dates";
import { givenName, initials, listNames } from "@/features/client-portal/model";
import type { Board, Participation } from "@/features/pipeline-movement/model";
import { loadMessagesAction, sendMessageAction, withdrawAction } from "../actions";
import { cannotSend, canUndo, outcomeText, recipientsText } from "../compose";
import { stageName } from "./board-pieces";
import { REASON_TEXT, type Message, type Submission } from "../model";
import { useSubmissions } from "../state";
import { reach } from "@/features/clients/reach";
import { together } from "@/lib/reads/together";

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** «Con el cliente»: the story of this person with the client, oldest first, and the place to answer. */
export function ClientTab({ vacancyId, item, board, locked, foot }: { vacancyId: string; item: Participation; board: Board; locked: boolean; /** Where the reply goes when the screen has a foot; null until that place exists. */ foot?: HTMLElement | null }) {
  const state = useSubmissions();
  const submission = state?.latest.get(item.id);
  if (!state?.overview) return <div aria-busy="true"><span role="status" className="sr-only">Cargando lo que pasó con el cliente</span><Skeleton aria-hidden="true" className="h-24 rounded-xl" /></div>;
  const reason = cannotSend(item, board, submission);
  const canSend = state.enabled && !locked && reason === null;
  const send = () => state.compose([item.id]);
  if (!submission) return <SectionEmpty tone="empty" icon={Send} title="El cliente todavía no lo conoce" description={state.overview.client ? `Cuando lo envíes a ${state.overview.client.name}, aquí vas a ver si lo abrió, qué pregunta y qué responde.` : "Esta vacante no dice quién la pidió."} primaryAction={canSend ? { label: "Enviar al cliente", onClick: send } : undefined} />;
  return <Story key={submission.id} vacancyId={vacancyId} submission={submission} item={item} board={board} locked={locked} foot={foot}>{canSend && submission.status !== "approved" && <Button type="button" variant="outline" className="min-h-10 self-start" onClick={send}><Send aria-hidden="true" data-icon="inline-start" />Volver a enviar</Button>}</Story>;
}

/** `by` makes it something somebody wrote: with a foot for the reply it reads as a conversation. */
type Step = { by?: { name: string; ours: boolean }; /** What the client wrote with their decision. */ words?: string | null; at: string; icon: typeof Send; tone?: "yes" | "seen" | "brand" | "lost"; title: string; body?: ReactNode; question?: boolean };

function Story({ vacancyId, submission, item, board, locked, foot, children }: { vacancyId: string; submission: Submission; item: Participation; board: Board; locked: boolean; foot?: HTMLElement | null; children: ReactNode }) {
  const state = useSubmissions()!;
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const result = await reach(together(loadMessagesAction, vacancyId, submission.id));
    if (result.ok) setMessages(result.data);
    setFailed(!result.ok);
  }, [vacancyId, submission.id]);
  // The list says when a new question has arrived.
  useEffect(() => { void load(); }, [load, submission.has_unanswered_messages]);

  // With the reply in the foot, what is being answered is in sight from the start, however long the story is.
  const story = useRef<HTMLOListElement>(null);
  const toAnswer = messages !== null && foot !== undefined && submission.has_unanswered_messages;
  useEffect(() => { if (toAnswer) [...(story.current?.querySelectorAll("[data-question]") ?? [])].at(-1)?.scrollIntoView?.({ block: "nearest" }); }, [toAnswer]);

  const here = zone();
  const decider = givenName(submission.decided_by_name ?? "El cliente");
  const open = submission.effective_at !== null && new Date(submission.effective_at).getTime() > Date.now();
  const days = submission.availability_days.map(day => { const { weekday, number, month } = dayParts(day); return `${weekday} ${number} ${month}`; });
  const talk = foot !== undefined;
  const steps: Step[] = [
    { at: submission.sent_at, icon: Send, title: `${givenName(submission.sent_by_name)} lo envió a ${listNames(submission.recipients.map(recipient => givenName(recipient.full_name)))}`, body: submission.due_at && submission.status === "sent" ? <Quiet>Tiene hasta el {longDay(submission.due_at, here)}.</Quiet> : undefined },
    ...submission.recipients.flatMap((recipient): Step[] => recipient.first_viewed_at ? [{ at: recipient.first_viewed_at, icon: Eye, tone: "seen", title: `${givenName(recipient.full_name)} abrió el envío` }] : []),
    ...(submission.status === "sent" ? submission.recipients.filter(recipient => recipient.undelivered) : []).map((recipient): Step => ({ at: submission.sent_at, icon: MailWarning, tone: "lost", title: `A ${givenName(recipient.full_name)} no le llegó el correo`, body: <Quiet>Confirma su dirección. Si está mal, retira este envío y mándalo a la correcta.</Quiet> })),
    ...(messages ?? []).map((message): Step => ({ by: { name: message.author_name, ours: message.author_kind === "recruiter" }, at: message.created_at, icon: MessageSquare, tone: "brand", question: message.author_kind === "client_contact", title: message.author_kind === "recruiter" ? `${givenName(message.author_name)} respondió` : `${givenName(message.author_name)} pregunta`, body: <Bubble ours={message.author_kind === "recruiter"}>{message.body}</Bubble> })),
    ...(submission.decided_at && submission.status !== "withdrawn" ? [submission.status === "approved"
      ? { at: submission.decided_at, icon: Check, tone: "yes" as const, title: `Le interesa a ${decider}`, body: <>{open && <Quiet>{sentence(`Puede cambiar de opinión hasta las ${clock(submission.effective_at!, here)}`)}</Quiet>}{days.length > 0 && <Quiet>Puede entrevistar: {listNames(days)}.</Quiet>}{!talk && submission.client_note && <Bubble>{submission.client_note}</Bubble>}</>, words: submission.client_note }
      : { at: submission.decided_at, icon: X, title: `${decider} prefiere no avanzar`, body: <><Quiet>{sentence(REASON_TEXT[submission.decision_reason_code ?? ""] ?? "Sin motivo")}{open && ` ${sentence(`Puede cambiar de opinión hasta las ${clock(submission.effective_at!, here)}`)}`}</Quiet>{!talk && submission.decision_comment && <Bubble>{submission.decision_comment}</Bubble>}</>, words: submission.decision_comment }] : []),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (submission.status === "withdrawn") steps.push({ at: "", icon: Undo2, title: "Se retiró el envío", body: <Quiet>El cliente ya no ve sus datos.</Quiet> });
  const effect = outcomeText(submission, id => stageName(board, id), item);
  // Always after the answer it comes from, whatever was written meanwhile.
  if (effect && submission.effective_at) steps.push({ at: submission.effective_at, icon: Zap, tone: "brand", title: effect, body: canUndo(submission, item) && !locked
    ? <Button type="button" variant="outline" className="mt-2 min-h-10" disabled={state.undoing === submission.id} aria-busy={state.undoing === submission.id} onClick={() => void state.undo(submission)}><Undo2 aria-hidden="true" data-icon="inline-start" />Deshacer</Button> : undefined });
  steps.sort((a, b) => a.at && b.at ? Date.parse(a.at) - Date.parse(b.at) : 0);
  const withdrawable = !locked && (submission.status === "sent" || (submission.status !== "withdrawn" && open));

  async function takeBack() {
    setBusy(true); setError(null);
    const result = await reach(withdrawAction(vacancyId, submission.id));
    setBusy(false);
    if (result.ok) {
      setConfirming(false);
      state.adopt(result.data);
      return notifyActionResult({ key: "client-withdraw", type: "success", person: submission.candidate_name, title: "Envío retirado", description: `${recipientsText(submission)} ya no puede ver a ${givenName(submission.candidate_name)}. Sigue en la misma etapa.` });
    }
    if (result.code === "withdraw_not_allowed") { setConfirming(false); void state.refresh(); return notifyActionResult({ key: "client-withdraw", type: "info", person: submission.candidate_name, title: "Ya no se puede retirar", description: "El cliente respondió y su respuesta ya tuvo efecto." }); }
    setError("No se retiró. Vuelve a intentar.");
  }

  const reply = !locked && submission.status !== "withdrawn" && <Reply vacancyId={vacancyId} submission={submission} onSent={message => { setMessages(old => [...(old ?? []), message]); state.adopt({ ...submission, has_unanswered_messages: false }); }} />;
  return <div className="flex flex-col gap-5">
    <ol ref={story} className={cn("flex flex-col", talk && "gap-5")}>{talk ? steps.map((step, index) => { const at = step.at && when(step.at, here); return <Fragment key={index}><Said step={step} when={at} />{step.words && <Said step={{ ...step, by: { name: submission.decided_by_name ?? "El cliente", ours: false }, body: <Bubble>{step.words}</Bubble> }} when={at} />}</Fragment>; }) : steps.map((step, index) => <li key={index} data-question={step.question ? "" : undefined} className="relative grid scroll-mt-4 scroll-mb-56 lg:scroll-mb-4 grid-cols-[1.75rem_1fr] gap-3 pb-5 last:pb-0 not-last:before:absolute not-last:before:top-8 not-last:before:bottom-1 not-last:before:left-[13.5px] not-last:before:w-px not-last:before:bg-border">
      <span aria-hidden="true" className={cn("grid size-7 place-items-center rounded-full bg-muted text-muted-foreground", step.tone === "yes" && "bg-status-success/14 text-status-success", step.tone === "seen" && "bg-status-info/12 text-status-info", step.tone === "brand" && "bg-brand-selected text-brand-selected-foreground", step.tone === "lost" && "bg-status-danger/12 text-status-danger")}><step.icon className="size-[15px]" /></span>
      <div className="min-w-0 pt-1"><p className="text-sm leading-snug font-semibold break-words">{step.title}</p>{step.at && <p className="text-xs text-muted-foreground first-letter:uppercase">{when(step.at, here)}</p>}{step.body}</div>
    </li>)}</ol>
    {failed && <div className="flex flex-wrap items-center gap-3"><ActionStatus id="client-messages-failed" tone="error" text="No pudimos cargar los mensajes" /><Button type="button" variant="outline" className="min-h-10" onClick={() => void load()}>Reintentar</Button></div>}
    {foot === undefined ? reply : foot && createPortal(reply, foot)}
    {children}
    {withdrawable && <Button type="button" variant="ghost" className="min-h-10 self-start text-muted-foreground" onClick={() => setConfirming(true)}><Undo2 aria-hidden="true" data-icon="inline-start" />Retirar el envío</Button>}
    {confirming && <ConfirmActionDialog icon={Undo2} open onOpenChange={next => { if (!next && !busy) setConfirming(false); }} title={`¿Retirar a ${givenName(submission.candidate_name)}?`} description={`${recipientsText(submission)} deja de ver sus datos en este momento. ${givenName(submission.candidate_name)} se queda en su etapa y puedes volver a enviarlo.`} confirmLabel="Retirar" pendingLabel="Retirando…" pending={busy} onConfirm={() => void takeBack()}>
      {error && <ActionStatus id="client-withdraw-failed" tone="error" text={error} />}</ConfirmActionDialog>}
  </div>;
}

/** One turn of the conversation, or a line for what happened between two of them. */
function Said({ step, when }: { step: Step; when: string }) {
  if (step.by) return <li data-question={step.question ? "" : undefined} className="grid scroll-mt-4 scroll-mb-56 grid-cols-[2.25rem_minmax(0,1fr)] gap-3 lg:scroll-mb-4">
    {step.by.ours ? <MemberFace name={step.by.name} className="size-9" fallbackClassName="bg-brand-selected text-xs font-semibold text-brand-selected-foreground" /> : <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-muted text-xs font-semibold">{initials(step.by.name)}</span>}
    <div className="min-w-0"><p className="flex flex-wrap items-baseline gap-x-2 text-sm"><span className="font-semibold break-words">{step.by.name}</span><span className="text-xs text-muted-foreground first-letter:uppercase">{when}</span></p>{step.body}</div>
  </li>;
  const line = <><step.icon aria-hidden="true" className={cn("size-3.5 shrink-0", step.tone === "yes" && "text-status-success", step.tone === "lost" && "text-status-danger", step.tone === "brand" && "text-primary")} /><span className="min-w-0 text-center text-pretty"><span className={cn(step.body && "font-medium text-foreground")}>{step.title}</span>{when && <span className="whitespace-nowrap"> · {when}</span>}</span></>;
  return <li className="flex flex-col items-center text-[13px] text-muted-foreground"><p className="flex w-full items-center gap-2 before:h-px before:min-w-4 before:flex-1 before:bg-border after:h-px after:min-w-4 after:flex-1 after:bg-border">{line}</p>{step.body && <div className="max-w-prose text-center">{step.body}</div>}</li>;
}

const Quiet = ({ children }: { children: ReactNode }) => <p className="mt-1 text-sm text-pretty text-muted-foreground">{children}</p>;
const Bubble = ({ children, ours }: { children: ReactNode; ours?: boolean }) => <p className={cn("mt-2 rounded-2xl px-4 py-3 text-[15px] leading-normal break-words whitespace-pre-line", ours ? "rounded-tr-sm bg-brand-selected" : "rounded-tl-sm bg-muted dark:ring-1 dark:ring-border dark:ring-inset")}>{children}</p>;

function Reply({ vacancyId, submission, onSent }: { vacancyId: string; submission: Submission; onSent: (message: Message) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  async function send() {
    if (!text.trim()) return field.current?.focus();
    setBusy(true); setError(null);
    const result = await reach(sendMessageAction(vacancyId, submission.id, text.trim()));
    setBusy(false);
    if (!result.ok) return setError(result.code === "submission_withdrawn" ? "Este envío ya se retiró." : "No se envió. Tu mensaje sigue aquí: vuelve a intentar.");
    setText("");
    onSent(result.data);
  }
  return <div className="flex flex-col gap-2">
    <div className="rounded-2xl bg-card ring-1 ring-border focus-within:ring-2 focus-within:ring-ring">
      <label htmlFor={id} className="sr-only">Escríbele a {recipientsText(submission)}</label>
      <Textarea ref={field} id={id} maxLength={2000} value={text} onChange={event => { setText(event.target.value); setError(null); }} placeholder={`Escríbele a ${recipientsText(submission)}`} className="min-h-20 resize-none border-0 bg-transparent px-4 pt-3 text-[15px] focus-visible:outline-none md:text-[15px]" />
      <div className="flex items-center gap-3 py-2 pr-2 pl-4"><span className="min-w-0 flex-1 text-xs text-muted-foreground">Le avisamos por correo</span><Button type="button" className="h-10" disabled={busy} aria-busy={busy} onClick={() => void send()}>{busy && <Spinner aria-hidden="true" data-icon="inline-start" />}{busy ? "Enviando" : "Enviar"}</Button></div>
    </div>
    {error && <ActionStatus id={`${id}-error`} tone="error" text={error} />}
  </div>;
}
