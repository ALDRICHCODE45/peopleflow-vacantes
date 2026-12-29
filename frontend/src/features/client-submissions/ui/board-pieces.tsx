"use client";

import { useEffect, useRef } from "react";
import { cn } from "cn";
import { Building2, Check, Eye, MailWarning, Send, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Hint } from "@/features/pipeline-movement/pipeline-presentation";
import type { Board, Participation } from "@/features/pipeline-movement/model";
import { when } from "@/features/client-portal/dates";
import { givenName } from "@/features/client-portal/model";
import { cannotSend, canUndo, recipientsText } from "../compose";
import { REASON_TEXT, type Submission } from "../model";
import { useSubmissions } from "../state";

export const stageName = (board: Board, id: string) => [...board.stages, board.exit, ...board.retired_stages].find(stage => stage.id === id)?.name ?? "una etapa eliminada";
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** «Enviar al cliente» in the toolbar: it turns the cards into a list to choose from. */
export function SendToolbarButton({ disabled }: { disabled?: boolean }) {
  const state = useSubmissions();
  if (!state?.enabled || state.selecting) return null;
  // Short below 1536 px so that the toolbar keeps its one row; the name always says it whole.
  return <Button type="button" variant="outline" className="min-h-10" aria-label="Enviar al cliente" disabled={disabled} onClick={state.startSelection}><Send aria-hidden="true" data-icon="inline-start" />Enviar<span className="max-2xl:hidden">al cliente</span></Button>;
}

/** The mark of a card while choosing. One that cannot go says why instead of only looking dull. */
export function SendSelection({ item, board }: { item: Participation; board: Board }) {
  const state = useSubmissions();
  if (!state?.enabled || !state.selecting) return null;
  const reason = cannotSend(item, board, state.latest.get(item.id));
  const box = <Checkbox className="size-5 border-control-edge" aria-label={`Elegir a ${item.candidate.full_name} para enviar`} checked={state.selection.includes(item.id)} disabled={reason !== null} onClick={event => event.stopPropagation()} onCheckedChange={() => state.toggle(item.id)} />;
  return reason ? <Hint text={reason}><span className="inline-flex" tabIndex={0} aria-label={`${item.candidate.full_name}: ${reason}`}>{box}</span></Hint> : box;
}

export function SendMenuItem({ item, board, disabled }: { item: Participation; board?: Board; disabled?: boolean }) {
  const state = useSubmissions();
  if (!state?.enabled || !board || cannotSend(item, board, state.latest.get(item.id)) !== null) return null;
  return <DropdownMenuItem className="min-h-10" disabled={disabled} onClick={() => state.compose([item.id])}><Send aria-hidden="true" />Enviar al cliente</DropdownMenuItem>;
}

/** How many are chosen and what to do with them, always in the same place while the board scrolls behind. */
export function SendBar() {
  const state = useSubmissions();
  const bar = useRef<HTMLDivElement>(null);
  const selecting = Boolean(state?.selecting);
  useEffect(() => { if (selecting) bar.current?.focus(); }, [selecting]);
  if (!state?.selecting || state.composing) return null;
  const count = state.selection.length;
  return <div className="pointer-events-none fixed inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-40 flex justify-center">
    <div ref={bar} role="group" aria-label="Elegir a quién enviar" tabIndex={-1} onKeyDown={event => { if (event.key === "Escape") state.cancelSelection(); }}
      className="pointer-events-auto flex min-h-14 max-w-full items-center gap-2 rounded-2xl bg-foreground py-2 pr-2 pl-4.5 text-background shadow-xl outline-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-3">
      <span role="status" className="min-w-0 text-[15px] font-medium tabular-nums">{count === 0 ? "Elige a quién enviar" : `${count} ${count === 1 ? "elegido" : "elegidos"}`}</span>
      <Button type="button" variant="ghost" className="ml-2 h-10 text-background hover:bg-background/15 hover:text-background dark:hover:bg-background/15" onClick={state.cancelSelection}>Cancelar</Button>
      <Button type="button" className="h-10 rounded-xl" disabled={count === 0} onClick={() => state.compose(state.selection)}>Continuar</Button>
    </div>
  </div>;
}

/** One quiet line on the card: what the client did. What asks for the recruiter is a turn of the card, not this. */
export function ClientStatus({ item, board }: { item: Participation; board: Board }) {
  const state = useSubmissions();
  const submission = state?.latest.get(item.id);
  if (!submission || submission.status === "withdrawn") return null;
  const { icon: Icon, tone, title } = statusOf(submission, true);
  return <div data-client-status={submission.status}>
    <p className={cn("flex items-start gap-1 text-xs leading-4", tone)}><Icon aria-hidden="true" className="mt-px size-3.5 shrink-0" /><span className="min-w-0 break-words">{title}</span></p>
    <UndoMove item={item} board={board} submission={submission} />
  </div>;
}

/** The answer of the client moved them, and it can still be taken back. */
function UndoMove({ item, board, submission }: { item: Participation; board: Board; submission: Submission }) {
  const state = useSubmissions(), no = submission.status === "rejected";
  if (!canUndo(submission, item) || board.lifecycle.process === "finished") return null;
  return <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">{no ? "Regresó solo" : "Avanzó solo"}
    <Button type="button" variant="ghost" size="sm" className="-my-1 h-8 px-1.5 text-xs font-medium text-foreground underline decoration-border underline-offset-4 pointer-coarse:h-11" disabled={state?.undoing === submission.id} aria-busy={state?.undoing === submission.id} aria-label={`Deshacer el ${no ? "regreso" : "avance"} de ${item.candidate.full_name}`} onClick={() => void state?.undo(submission)}>Deshacer</Button></p>;
}

/** Somebody who is back in the process after the client answered about them (column-questions-v1, N7). It says a fact and asks for nothing. */
export function SeenByClient({ item, board }: { item: Participation; board: Board }) {
  const state = useSubmissions();
  if (!item.seen_by_client || item.discard) return null;
  const submission = state?.latest.get(item.id), said = submission && submission.status !== "withdrawn" ? statusOf(submission) : null;
  const words = said && [said.title, said.detail].filter(Boolean).join(". ");
  const badge = <Badge variant="neutral" className="w-fit"><Building2 aria-hidden="true" />Ya lo vio el cliente{words && <span className="sr-only">. {words}</span>}</Badge>;
  return <div data-seen-by-client="" className="flex flex-col items-start gap-1">
    {words ? <Hint text={words}><span tabIndex={0} className="rounded-full outline-none focus-visible:pf-focus-outline">{badge}</span></Hint> : badge}
    {submission && <UndoMove item={item} board={board} submission={submission} />}
  </div>;
}

/** `brief`: the day without the hour, for one line of a card. */
export function statusOf(submission: Submission, brief = false) {
  const moment = (at: string) => { const text = when(at, zone()); return brief ? text.split(",")[0] : text; };
  const who = givenName(submission.decided_by_name ?? submission.recipients[0]?.full_name ?? "El cliente");
  if (submission.status === "approved") return { icon: Check, tone: "text-status-success", title: `Le interesa a ${who}`, detail: submission.decided_at ? when(submission.decided_at, zone()) : null };
  if (submission.status === "rejected") return { icon: X, tone: "text-foreground", title: `${who} prefiere no avanzar`, detail: REASON_TEXT[submission.decision_reason_code ?? ""] ?? null };
  const seen = submission.recipients.filter(recipient => recipient.first_viewed_at !== null);
  if (seen.length > 0) return { icon: Eye, tone: "text-status-info", title: `${recipientsText({ ...submission, recipients: seen })} lo ${seen.length === 1 ? "abrió" : "abrieron"} ${moment(submission.first_viewed_at ?? seen[0].first_viewed_at!)}`, detail: null };
  const lost = submission.recipients.filter(recipient => recipient.undelivered);
  if (lost.length > 0) return { icon: MailWarning, tone: "text-status-danger", title: `A ${recipientsText({ ...submission, recipients: lost })} no le${lost.length === 1 ? "" : "s"} llegó el correo`, detail: null };
  return { icon: Send, tone: "text-muted-foreground", title: `Enviado a ${recipientsText(submission)} ${moment(submission.sent_at)}`, detail: null };
}
