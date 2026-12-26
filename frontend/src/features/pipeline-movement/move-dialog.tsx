"use client";
import { ArrowRightLeft, BadgeCheck } from "lucide-react";
import { ActionStatus } from "@/components/feedback/action-status";
import { ConfirmActionDialog } from "@/components/feedback/confirm-action-dialog";
import { ChecklistReminder } from "@/features/vacancy-checklist/board/ui";
import { isBackwardMove } from "./helpers";
import type { Board } from "./model";
import { PlacementExitField } from "./placement-exit-field";
import type { useMovementBoard } from "./use-movement-board";

/** «¿Mover a … a …?»: the same question wherever a candidate is moved from. */
export function MoveDialog({ state, board, onReview, finalFocus }: { state: ReturnType<typeof useMovementBoard>; board: Board; /** «Revisar en la ficha», from the reminder of the checklist. */ onReview: (id: string) => void; finalFocus: () => HTMLElement | null }) {
  const { confirmation, stale } = state;
  if (!confirmation) return null;
  const { item, target, placementExit, exitReason } = confirmation;
  const name = (id: string, fallback: string) => board.stages.find(stage => stage.id === id)?.name ?? fallback;
  const from = name(item.stage_id, "Placement"), to = name(target, "la etapa seleccionada");
  const confirming = state.pending.has(item.id);
  const notice = state.notices[item.id];
  return <ConfirmActionDialog icon={placementExit ? BadgeCheck : ArrowRightLeft} open onOpenChange={open => { if (!open) state.closeConfirmation(); }} finalFocus={finalFocus}
    title={`¿Mover a ${item.candidate.full_name} a ${to}?`}
    description={`Pasa de ${from} a ${to}. El cambio queda en su historial.${placementExit ? " Las plazas cubiertas disminuyen en una y se conserva el historial de contratación." : ""}`}
    confirmLabel="Mover" pendingLabel="Moviendo…" pending={confirming} confirmDisabled={state.reading || stale || (placementExit && !exitReason)} onConfirm={state.confirmMove}>
    {placementExit && <PlacementExitField value={exitReason} onChange={state.chooseExitReason} disabled={confirming} />}
    {!stale && notice?.tone === "error" && <ActionStatus id="placement-exit-status" tone="error" text={notice.text} />}
    {/* Sending a candidate back never reminds: the checklist only nudges forward moves. */}
    {!isBackwardMove(board, item, target) && <ChecklistReminder item={item} target={target} onReview={() => onReview(item.id)} />}
    {stale && <ActionStatus id="placement-check-status" tone="info" text={state.reading ? "Actualizando el tablero. Espera antes de confirmar." : "Cancela y usa Reintentar para actualizar el tablero antes de confirmar."} />}
  </ConfirmActionDialog>;
}
