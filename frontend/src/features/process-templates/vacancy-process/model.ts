import { z } from "zod";
import { definitionSchema, toWire, type Column, type ColumnKey, type Definition } from "../definition";
import { isSame, tidy } from "../edit";

/** Shapes of `docs/contracts/vacancy-process-v1.md`: the whole process of a vacancy, read and saved at once. */
const id = z.string().uuid();
/** From before steps had a column they were all of «En proceso» (column-questions-v1 §4.2). */
const byColumn = <T>(before: T): Record<string, T> => ({ in_process: before });
export const processSchema = z.object({ version: z.string(), can_edit: z.boolean(), read_only_reason: z.string().nullable(), definition: definitionSchema, ids: z.record(id), step_ids: z.union([z.record(id).transform(ids => Object.keys(ids).length ? byColumn(ids) : {}), z.record(z.record(id))]), people: z.record(z.number().int()), steps_in_use: z.union([z.array(z.string()).transform(byColumn), z.record(z.array(z.string()))]) });
export type VacancyProcess = z.infer<typeof processSchema>;

const people = z.array(z.object({ participation_id: id, full_name: z.string() })), place = z.object({ id, name: z.string() });
export const impactSchema = z.object({
  moves: z.array(z.object({ from: place, people, to: z.array(z.string()) })), not_applicable: z.array(z.object({ column: z.string(), people })), recovery: z.array(z.object({ from: place, to: z.string(), people })),
  approvals_closed: z.array(z.object({ column: z.string(), people })), interviews_missing: z.array(z.object({ column: z.string(), people })), touches_people: z.boolean(),
});
export type Impact = z.infer<typeof impactSchema>;
export type Move = { from: string; to: string };
export type ProcessBody = { version: string; definition: object; ids: Record<string, string>; step_ids: Record<string, Record<string, string>>; moves?: Move[]; confirm_impact?: boolean };

/** The definition with each column being the one it really is: its key is only a name, that a new column may use again. */
export const opened = ({ definition, ids }: Pick<VacancyProcess, "definition" | "ids">): Definition => ({ ...definition, columns: definition.columns.map(column => ({ ...column, id: ids[column.key] })) });

function withoutId(column: Column): Column {
  const rest = { ...column };
  delete rest.id;
  return rest;
}

/** What is sent. A step whose name changed in its place is the same step; one that was not there before is new. */
export function bodyOf(process: VacancyProcess, written: Definition): ProcessBody {
  const definition = tidy(written), ids: Record<string, string> = {}, step_ids: Record<string, Record<string, string>> = {};
  for (const column of definition.columns) {
    if (!column.id) continue;
    ids[column.key] = column.id;
    // The keys of two columns may have changed hands: what it was is found by what it is.
    const was = process.definition.columns.find(({ key }) => process.ids[key] === column.id), known = was ? process.step_ids[was.key] ?? {} : {}, before = was?.steps ?? [], now = column.steps ?? [], mine: Record<string, string> = {};
    for (const [index, step] of now.entries()) {
      const same = known[step] ? step : before[index] !== undefined && !now.includes(before[index]) ? before[index] : null;
      if (same !== null && known[same]) mine[step] = known[same];
    }
    if (Object.keys(mine).length) step_ids[column.key] = mine;
  }
  return { version: process.version, definition: toWire({ ...definition, columns: definition.columns.map(withoutId) }), ids, step_ids };
}

const FIELDS = ["name", "purpose", "checklist", "psychometric", "max_days", "advance", "notice", "approval", "interview", "steps", "space"] as const;
const idOf = (definition: Definition, key: ColumnKey | undefined) => definition.columns.find(column => column.key === key)?.id ?? key;

/** How many things are different, as somebody would count them: a column that comes, goes or moves, and each thing of one that stays. */
export function changesOf(before: Definition, now: Definition): number {
  const was = new Map(before.columns.map(column => [column.id, column])), kept = now.columns.filter(column => column.id && was.has(column.id)), stay = new Set(kept.map(column => column.id));
  let count = now.columns.length - kept.length + (before.columns.length - kept.length) + movedIn(before.columns.filter(column => stay.has(column.id)).map(column => column.id), kept.map(column => column.id));
  for (const column of kept) {
    const old = was.get(column.id)!;
    count += FIELDS.filter(field => !isSame(old[field], column[field])).length;
    if (idOf(before, old.on_no?.to) !== idOf(now, column.on_no?.to) || old.on_no?.step !== column.on_no?.step) count++;
  }
  // The one that counts as delivered may change only because its column went away: that is told with it.
  if (idOf(before, before.delivered_in) !== idOf(now, now.delivered_in) && stay.has(idOf(before, before.delivered_in))) count++;
  for (const field of ["client", "interview"] as const) if (!isSame(before[field], now[field])) count++;
  return count;
}

/** The fewest columns that have to be picked up and put somewhere else to go from one order to the other. */
function movedIn(before: readonly (string | undefined)[], now: readonly (string | undefined)[]): number {
  const places = now.map(one => before.indexOf(one)), longest: number[] = [];
  for (const [i, at] of places.entries()) longest[i] = 1 + Math.max(0, ...longest.filter((_, j) => places[j] < at));
  return now.length - Math.max(0, ...longest);
}
