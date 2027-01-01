import type { Board, Participation } from "./model";
import type { FilterDimension } from "./filters";

type Steps = Pick<Board, "substates" | "stages">;
// UUIDs cannot collide with the local control's null sentinel.
export const NO_SUBSTATE = "none";

/** The steps of one column (column-questions-v1 §4). One that does not say its column is of «En proceso». */
export const stepsIn = (board: Steps, stageId: string) => board.substates.filter(step => step.stage_id ? step.stage_id === stageId : board.stages.some(stage => stage.id === stageId && stage.kind === "in_process"));
/** Those that somebody may be in, where they are now. None for whoever left. */
export const stepsFor = (board: Steps, item: Pick<Participation, "discard" | "stage_id">) => item.discard ? [] : stepsIn(board, item.stage_id);
export const stepOptions = (steps: readonly { id: string; name: string }[]) => [...steps.map(step => ({ value: step.id, label: step.name })), { value: NO_SUBSTATE, label: "Sin paso" }];

export function substateDimension(board: Board): FilterDimension<Participation> {
  const columns = board.stages.filter(stage => stepsIn(board, stage.id).length);
  // Two columns may have a step with the same name.
  const options = columns.flatMap(stage => stepsIn(board, stage.id).map(step => ({ value: step.id, label: columns.length > 1 ? `${step.name} (${stage.name})` : step.name })));
  return { key: "substate", label: "Paso", options: [...options, { value: NO_SUBSTATE, label: "Sin paso" }],
    match: (item, selected) => stepsFor(board, item).length > 0 && selected.has(item.substate_id ?? NO_SUBSTATE) };
}
export function substateName(board: Pick<Board, "substates">, id: string | null): string {
  return id === null ? "Sin paso" : board.substates.find(substate => substate.id === id)?.name ?? "Paso no disponible";
}
export const substateConfigHref = (vacancyId: string) => `/empresa/vacantes/${vacancyId}/configuracion/proceso`;
