import { substateName } from "./substates";
import { discardReasonLabel } from "./discard-text";
import type { Board, DiscardBody, Move, Participation, PlacementExitReason } from "./model";

export type BoardWrite = { kind: "substate"; substateId: string | null } | { kind: "move"; target: string; placementExitReason?: PlacementExitReason; /** For whoever is in charge of the column where they go. */ note?: string; /** Why they go on without what their column asks for. */ skipReason?: string } | { kind: "discard"; body: DiscardBody } | { kind: "recover"; confirmed: boolean; target?: string }
  /** Late «No se sostuvo»: the discard route with `placement_exit_reason=candidate_left`, allowed on a finished board (S3). */
  | { kind: "departure" };

function coveredCopy({ covered, required }: Move["coverage"]) {
  return `${covered}${required === null ? "" : ` de ${required}`} cubiertas`;
}

/** Names come from the board; coverage comes only from the confirmed write. */
export function boardSuccessCopy(board: Board, item: Participation, write: BoardWrite, result: Move) {
  const name = item.candidate.full_name;
  if (write.kind === "substate") return {
    title: result.substate_id === null ? `${name} quedó sin paso` : `${name} quedó en «${substateName(board, result.substate_id)}»`,
    description: `Antes: ${substateName(board, item.substate_id)}.`,
  };
  const from = board.stages.find(stage => stage.id === item.stage_id);
  const to = board.stages.find(stage => stage.id === result.stage_id);
  const coverage = coveredCopy(result.coverage);
  if (write.kind === "departure") return { title: `${name} quedó como «No se sostuvo»`, description: `Se liberó una plaza: ${coverage}. El resultado original del proceso no cambia.` };
  if (write.kind === "discard") {
    const freed = `se liberó una plaza: ${coverage}.`;
    const consequence = write.body.candidate_message && item.candidate.kind !== "manual"
      ? `Verá el estado Finalizada con tu mensaje${from?.kind === "placement" ? `; ${freed}` : "."}`
      : from?.kind === "placement" ? `Se liberó una plaza: ${coverage}.` : "Puedes recuperar su postulación desde Descartados.";
    return { title: `Descartaste a ${name}`, description: `Motivo: ${discardReasonLabel(write.body.reason)}. ${consequence}` };
  }
  if (write.kind === "recover") {
    const previous = to;
    return { title: `Recuperaste a ${name}`, description: previous?.kind === "placement"
      ? `Volvió a ${previous.name} y ocupa una plaza: ${coverage}.`
      : `Volvió a ${previous?.name ?? "su etapa anterior"}. El descarte queda en su historial.` };
  }
  if (from?.kind === "placement") return {
    title: `${name} salió de ${from.name}`,
    description: `Se liberó una plaza: ${coverage}. Su contratación queda en el historial.`,
  };
  if (to?.kind === "placement") {
    const { covered, required } = result.coverage;
    return { title: `${name} llegó a ${to.name}`, description: required !== null && covered >= required
      ? `Cobertura completa: ${covered} de ${required} plazas.`
      : `Se cubrió una plaza: ${required === null ? "" : "ahora "}${coverage}.` };
  }
  if (to && board.approval_stage_ids?.includes(to.id)) return { title: `${name} pasó a ${to.name}`, description: write.kind === "move" && write.note ? "Ya se pidió su visto bueno, con tu nota." : "Ya se pidió su visto bueno. En su ficha puedes dejar una nota." };
  return { title: `${name} pasó a ${to?.name ?? "la etapa actual"}`, description: `Antes estaba en ${from?.name ?? "su etapa anterior"}. El cambio queda en su historial.` };
}
