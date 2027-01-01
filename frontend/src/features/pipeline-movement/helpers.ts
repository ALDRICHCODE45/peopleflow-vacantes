import type { Board, Participation, Move } from "./model";
/** Since when they are in their column. */
export const sinceOf = (item: Pick<Participation, "moved_at" | "stage_since">) => item.stage_since ?? item.moved_at;
/** Order comes from the board, never from a hardcoded stage-kind sequence. */
export function allowedMoveTargets(board: Board, item: Participation): Board["stages"] {
  if (item.discard || item.stage_id === board.exit.id) return [];
  const current = board.stages.findIndex(stage => stage.id === item.stage_id);
  return current < 0 ? [] : board.stages.filter((_, index) => index < current || index === current + 1);
}
/** A move to an earlier stage of the board order goes back; the next stage goes forward. */
export function isBackwardMove(board: Board, item: Participation, target: string): boolean {
  const index = (id: string) => board.stages.findIndex(stage => stage.id === id);
  return index(target) < index(item.stage_id);
}
export function leavesPlacement(board: Board, item: Participation, target: string): boolean {
  return board.stages.some(stage => stage.id === item.stage_id && stage.kind === "placement")
    && allowedMoveTargets(board, item).some(stage => stage.id === target);
}
/** Confirmed moves replace, never append duplicates; milestone/coverage remain server-owned. */
export const applyMoveToBoard = applyParticipationToBoard;
/** All four writes return the same server-owned item, coverage and delivery; every exit from Placement (a move out of it as much as a discard) also returns the lifecycle view, adopted here. */
export function applyParticipationToBoard(board: Board, move: Move): Board {
  const { coverage, delivery, lifecycle: returned, ...updated } = move;
  const previous = board.participations.find(item => item.id === updated.id);
  // A write can only update a known item; never invent missing snapshot data.
  if (!previous) return board;
  const item: Participation = { ...updated, profile: previous.profile, screening_answers: previous.screening_answers, expected_salary: previous.expected_salary };
  // What is asked to the team belongs to a stay: it goes on while they do not move.
  // So does everything else that belongs to it: a change of step is not a new stay, and the answer to a write does not say it.
  if (previous.stage_id === item.stage_id && !previous.discard && !item.discard) {
    const { approval, interview_due, stalled, business_days_in_stage } = previous;
    Object.assign(item, Object.fromEntries(Object.entries({ approval, interview_due, stalled, business_days_in_stage, stage_since: sinceOf(previous) === item.moved_at ? undefined : sinceOf(previous) }).filter(([, value]) => value !== undefined)));
  }
  if (previous.team_declined && previous.stage_id === item.stage_id && previous.moved_at === item.moved_at) item.team_declined = previous.team_declined;
  const unreadable = [...new Set([...(previous.unreadable ?? []).filter(field => field !== "corrected_fields"), ...(updated.unreadable ?? [])])];
  if (unreadable.length) item.unreadable = unreadable; else delete item.unreadable;
  const order = new Map([...board.stages, board.exit].map((stage, index) => [stage.id, index]));
  const participations = [...board.participations.filter(previous => previous.id !== item.id), item].sort((a, b) =>
    (order.get(a.stage_id) ?? Infinity) - (order.get(b.stage_id) ?? Infinity)
    || Date.parse(sinceOf(b)) - Date.parse(sinceOf(a)) || a.id.localeCompare(b.id));
  // Fulfillment is immutable. An older overlapping response cannot undo it.
  // Derived keys (can_start_replacement…) change without bumping the version, so an equal version is current.
  const lifecycle = returned && BigInt(returned.version) >= BigInt(board.lifecycle.version) ? returned : board.lifecycle;
  // A column may also hold somebody who could not be read, and is only in the server's count: then only what this move changes.
  const countOf = ({ id, count }: { id: string; count: number }) => board.unreadable_items
    ? count + Number(item.stage_id === id) - Number(previous.stage_id === id)
    : participations.filter(entry => entry.stage_id === id).length;
  return { ...board, lifecycle, participations, coverage, delivery: board.delivery.state === "fulfilled" ? board.delivery : delivery, stages: board.stages.map(stage => ({ ...stage, count: countOf(stage) })), exit: { ...board.exit, count: countOf(board.exit) } };
}
