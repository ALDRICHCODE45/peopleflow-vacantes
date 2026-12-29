"use client";
import { useEffect, useId, useState } from "react";
import { cn } from "cn";
import { Check, Clock3, PencilLine, UserStar, X } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { longDay } from "@/features/client-portal/dates";
import { givenName } from "@/features/client-portal/model";
import { reach } from "@/features/clients/reach";
import type { Board, Participation } from "@/features/pipeline-movement/model";
import { askApprovalAction } from "../actions";
import { MAX_TEXT, refusal, whyNot } from "../model";

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const answererOf = (item: Participation) => item.approval?.answerer_name ? givenName(item.approval.answerer_name) : "los dueños";

/** What is asked about somebody, with the note of the recruiter; what was answered; or asking for it. Nothing where nobody is asked. */
export function RequestBlock({ vacancyId, item, board, locked, onChanged }: { vacancyId: string; item: Participation; board: Board; locked: boolean; onChanged: () => void }) {
  const { approval } = item, asks = board.approval_stage_ids?.includes(item.stage_id) ?? false;
  const [writing, setWriting] = useState(false), [text, setText] = useState(approval?.note ?? ""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), id = useId();
  useEffect(() => { setWriting(false); setError(null); setText(approval?.note ?? ""); }, [approval?.id, approval?.note]);
  if (item.discard) return null;
  if (!approval && item.team_declined) return <section aria-label="Visto bueno" className="flex gap-3 rounded-2xl bg-muted/60 p-4"><X aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary-text" />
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

  const Icon = !approval ? UserStar : waiting ? Clock3 : approval.status === "approved" ? Check : X;
  const title = !approval ? "Todavía no le pides el visto bueno a nadie" : waiting ? `Espera el visto bueno de ${who}`
    : `${givenName(approval.answered_by_name ?? "El encargado")} ${approval.status === "approved" ? "dio el visto bueno" : "dijo que no avanza"}`;
  const detail = !approval ? `${name} ya estaba aquí cuando lo encendieron.` : waiting ? approval.late ? "Ya se pasó de tiempo. También le aparece al dueño." : `Tiene hasta el ${longDay(approval.due_at, zone())}.`
    : approval.status === "approved" ? approval.settled ? "Te toca moverlo." : "Pasa solo en unos segundos." : whyNot(approval.reason_code, approval.comment) || "No dijo el motivo.";
  return <section aria-label="Visto bueno" className="flex flex-col gap-3 rounded-2xl bg-muted/60 p-4">
    <div className="flex gap-3"><Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0 text-primary-text", approval?.status === "approved" && "text-status-success", approval?.late && waiting && "text-status-review")} />
      <div className="min-w-0"><p className="text-[15px] leading-snug font-semibold text-pretty break-words">{title}</p><p className="mt-0.5 text-sm leading-snug text-pretty break-words text-muted-foreground">{detail}</p></div></div>
    {waiting && approval.note && !writing && <p className="rounded-xl bg-card px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ring-1 ring-border">{approval.note}</p>}
    {!locked && (writing || !approval ? <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">Qué le viste{waiting ? `, para ${who}` : ""}</label>
      <Textarea id={id} rows={3} maxLength={MAX_TEXT} value={text} placeholder="Buena entrevista, llevó un almacén con SAP…" onChange={event => setText(event.target.value)} className="min-h-20 bg-card text-base lg:text-sm" />
      <div className="flex flex-wrap gap-2"><Button type="button" className="h-10 max-sm:h-11" disabled={busy} aria-busy={busy} onClick={() => void send()}>{busy && <Spinner aria-hidden="true" data-icon="inline-start" />}{waiting ? "Guardar nota" : "Pedir el visto bueno"}</Button>
        {approval && <Button type="button" variant="ghost" className="h-10 max-sm:h-11" disabled={busy} onClick={() => { setWriting(false); setText(approval.note ?? ""); }}>Cancelar</Button>}</div></div>
      : waiting ? <Button type="button" variant="outline" className="h-10 self-start bg-card max-sm:h-11" onClick={() => setWriting(true)}><PencilLine aria-hidden="true" data-icon="inline-start" />{approval.note ? "Cambiar tu nota" : "Dejarle una nota"}</Button>
      : again && approval.settled && asks && <Button type="button" variant="outline" className="h-10 self-start bg-card max-sm:h-11" onClick={() => { setText(""); setWriting(true); }}>Volver a pedirlo</Button>)}
    {error && <ActionStatus id={`${id}-error`} tone="error" text={error} />}
  </section>;
}
