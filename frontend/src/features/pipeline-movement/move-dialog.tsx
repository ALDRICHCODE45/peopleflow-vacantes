"use client";
import { useId, type ReactNode } from "react";
import { ArrowRightLeft, BadgeCheck, NotebookPen } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { MAX_TEXT } from "@/features/approvals/model";
import { givenName } from "@/features/client-portal/model";
import { ChecklistReminder } from "@/features/vacancy-checklist/board/ui";
import { isBackwardMove } from "./helpers";
import { LockDialog } from "@/features/process-locks/lock-dialog";
import { lacking, type Lock } from "@/features/process-locks/model";
import { useBoardChecklist } from "@/features/vacancy-checklist/board/state";
import { needsNow, useLockHelp } from "./locks";
import type { Board, Participation } from "./model";
import { PlacementExitField } from "./placement-exit-field";
import type { useMovementBoard } from "./use-movement-board";

/** «¿Mover a … a …?»: the same question wherever a candidate is moved from. */
export function MoveDialog({ state, board, onReview, finalFocus }: { state: ReturnType<typeof useMovementBoard>; board: Board; /** Opens the sheet where something is missing. */ onReview: (id: string, tab: string) => void; finalFocus: () => HTMLElement | null }) {
  const { confirmation, stale } = state, checklist = useBoardChecklist();
  if (!confirmation) return null;
  const { item, target, placementExit, exitReason } = confirmation;
  const name = (id: string, fallback: string) => board.stages.find(stage => stage.id === id)?.name ?? fallback;
  const from = name(item.stage_id, "Placement"), to = name(target, "la etapa seleccionada");
  const confirming = state.pending.has(item.id);
  const notice = state.notices[item.id], asks = board.approval_stage_ids?.includes(target) ?? false;
  const note = <ApprovalNote value={confirmation.note ?? ""} onChange={state.writeNote} disabled={confirming} />;
  // They moved and the note did not arrive: what was written stays here until it does.
  if (confirmation.unsent) return <ConfirmActionDialog icon={NotebookPen} open onOpenChange={open => { if (!open) state.closeConfirmation(); }} finalFocus={finalFocus}
    title="Falta guardar tu nota" description={`${givenName(item.candidate.full_name)} ya está en ${to} y ya se pidió su visto bueno, pero tu nota no se guardó.`}
    confirmLabel="Guardar nota" cancelLabel="Dejar sin nota" pendingLabel="Guardando…" pending={confirming} confirmDisabled={!confirmation.note?.trim()} onConfirm={() => void state.resendNote()}>
    {note}<ActionStatus id="approval-note-status" tone="error" text={confirmation.unsent} />
  </ConfirmActionDialog>;
  const needs = confirmation.lock?.needs ?? (isBackwardMove(board, item, target) ? [] : needsNow(item, checklist));
  if (lacking(needs).length > 0) return <Locked item={item} target={to} lock={confirmation.lock ?? { stage_id: item.stage_id, stage_name: from, needs: [...needs], can_skip: board.can_skip_needs ?? false }}
    pending={confirming || state.reading || stale} error={notice?.tone === "error" ? notice.text : undefined} finalFocus={finalFocus} onSkip={state.confirmMove} onClose={state.closeConfirmation} onReview={tab => onReview(item.id, tab)}>{asks && note}</Locked>;
  return <ConfirmActionDialog icon={placementExit ? BadgeCheck : ArrowRightLeft} open onOpenChange={open => { if (!open) state.closeConfirmation(); }} finalFocus={finalFocus}
    title={`¿Mover a ${item.candidate.full_name} a ${to}?`}
    description={`Pasa de ${from} a ${to}. ${asks ? "Al llegar se pide su visto bueno." : "El cambio queda en su historial."}${placementExit ? " Las plazas cubiertas disminuyen en una y se conserva el historial de contratación." : ""}`}
    confirmLabel="Mover" pendingLabel="Moviendo…" pending={confirming} confirmDisabled={state.reading || stale || (placementExit && !exitReason)} onConfirm={() => state.confirmMove()}>
    {asks && note}
    {placementExit && <PlacementExitField value={exitReason} onChange={state.chooseExitReason} disabled={confirming} />}
    {!stale && notice?.tone === "error" && <ActionStatus id="placement-exit-status" tone="error" text={notice.text} />}
    {/* Sending a candidate back never reminds: the checklist only nudges forward moves. */}
    {!isBackwardMove(board, item, target) && <ChecklistReminder item={item} target={target} onReview={() => onReview(item.id, "checklist")} />}
    {stale && <ActionStatus id="placement-check-status" tone="info" text={state.reading ? "Actualizando el tablero. Espera antes de confirmar." : "Cancela y usa Reintentar para actualizar el tablero antes de confirmar."} />}
  </ConfirmActionDialog>;
}

/** They lack something of what their column asks for. What solves it is one press away. */
function Locked({ item, target, lock, pending, error, finalFocus, onSkip, onClose, onReview, children }: { item: Participation; target: string; lock: Lock; pending: boolean; error?: string; finalFocus: () => HTMLElement | null; onSkip: (reason: string) => void; onClose: () => void; onReview: (tab: string) => void; children: ReactNode }) {
  return <LockDialog name={item.candidate.full_name} stage={lock.stage_name} target={target} needs={lock.needs} canSkip={lock.can_skip} pending={pending} error={error} help={useLockHelp(item, onReview, onClose)} finalFocus={finalFocus} onSkip={onSkip} onClose={onClose}>{children}</LockDialog>;
}

/** What the recruiter saw in them, for whoever says yes or no. Written now, when it is fresh. */
function ApprovalNote({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
  const id = useId();
  return <Field><FieldLabel htmlFor={id}>Notas del reclutador <span className="font-normal text-muted-foreground">Opcional</span></FieldLabel>
    <Textarea id={id} rows={3} maxLength={MAX_TEXT} value={value} disabled={disabled} aria-describedby={`${id}-help`} placeholder="Buena entrevista, llevó un almacén con SAP…" onChange={event => onChange(event.target.value)} className="min-h-20 text-base lg:text-sm" />
    <FieldDescription id={`${id}-help`}>La lee quien da el visto bueno.</FieldDescription></Field>;
}
