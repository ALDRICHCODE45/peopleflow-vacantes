import { normalizeStageName, stageNameKey } from "@/features/jobs/drafts/pipeline/editor-model";
import { asks, needsOf, ruleOf, setNotice, setRule, whensOf } from "./automations";
import { hasInterview, OWN_KEYS, type Column, type ColumnInterview, type ColumnKey, type Definition, type Purpose } from "./definition";

/** The rules for changing a template on the screen. Every function answers another definition; the API repeats them all. */
export { MAX_NAME, problemsOf, tidy, type Problem } from "./problems";
export const MAX_DAYS = 60, MAX_CANDIDATES = 999, MAX_STEPS = 50, MAX_SPACE = 400, MAX_CRITERIA = 50, MAX_QUESTIONS = 100;
export const MAX_CLIENT_MESSAGE = 2000, MAX_INTERVIEW_MESSAGE = 1000, MAX_TEMPLATE_NAME = 60;
const DEFAULT_MAX_DAYS = 3;

export const PURPOSE_NAMES: Record<Purpose, string> = { internal_validation: "Validación interna", client_approval: "Visto bueno del cliente", client_interview: "Entrevista con el cliente", other: "Otra cosa" };
/** The name a column is given with its purpose. One written by hand is never replaced. */
const GIVEN_NAMES: Record<Purpose, string> = { ...PURPOSE_NAMES, client_approval: "Visto bueno", client_interview: "Entrevista", other: "Columna nueva" };
const GIVEN = new RegExp(`^(${[...new Set([...Object.values(GIVEN_NAMES), ...Object.values(PURPOSE_NAMES)])].join("|")})( \\d)?$`);

export { hasInterview } from "./definition";
const USUAL_INTERVIEW: ColumnInterview = { with: "recruiter", minutes: 20, mode: "phone", message: null };

export const isOwn = (column: Column) => column.purpose !== null;
/** What happens there is with the client: they answer, or they interview. */
export const withClient = (column: Column) => column.purpose === "client_approval" || (column.interview ? column.interview.with !== "recruiter" : column.purpose === "client_interview");
const isEdge = (key: ColumnKey) => key === "new" || key === "placement";
export const indexOf = (definition: Definition, key: ColumnKey) => definition.columns.findIndex(column => column.key === key);
export const columnOf = (definition: Definition, key: ColumnKey) => definition.columns.find(column => column.key === key);
export const ownLeft = (definition: Definition) => OWN_KEYS.length - definition.columns.filter(isOwn).length;

const change = (definition: Definition, key: ColumnKey, next: Partial<Column>): Definition =>
  ({ ...definition, columns: definition.columns.map(column => column.key === key ? { ...column, ...next } : column) });
const nameKey = (name: string) => stageNameKey(normalizeStageName(name));

/** «Entrevista», «Entrevista 2»: two columns never share a name. */
function freeName(definition: Definition, name: string, except?: ColumnKey): string {
  const taken = new Set(definition.columns.filter(column => column.key !== except).map(column => nameKey(column.name)));
  for (let number = 1; ; number++) {
    const candidate = number === 1 ? name : `${name} ${number}`;
    if (!taken.has(nameKey(candidate))) return candidate;
  }
}

/** A new column in that place: never first, never last. Null when there are as many as there may be. */
export function insertColumn(definition: Definition, index: number, purpose: Purpose): { definition: Definition; key: ColumnKey } | null {
  const key = OWN_KEYS.find(own => !columnOf(definition, own));
  if (!key) return null;
  const at = Math.max(1, Math.min(definition.columns.length - 1, index));
  const column: Column = { key, name: freeName(definition, GIVEN_NAMES[purpose]), purpose, checklist: false, psychometric: false, max_days: null };
  // The key may have been of one that went away: whoever went back to that one does not go to this.
  const others = definition.columns.map(one => { if (one.on_no?.to !== key) return one; const rest = { ...one }; delete rest.on_no; return rest; });
  return { definition: { ...definition, columns: others.toSpliced(at, 0, column) }, key };
}

/** The same definition when it cannot move there. */
export function moveColumn(definition: Definition, key: ColumnKey, to: number): Definition {
  const from = indexOf(definition, key), at = Math.max(1, Math.min(definition.columns.length - 2, to));
  if (from < 0 || isEdge(key) || from === at) return definition;
  return { ...definition, columns: definition.columns.toSpliced(from, 1).toSpliced(at, 0, definition.columns[from]) };
}
export const canMove = (definition: Definition, key: ColumnKey, by: 1 | -1) => moveColumn(definition, key, indexOf(definition, key) + by) !== definition;

/** Something always counts as delivered: it passes to the column that follows, or to the one before Placement. */
export function removeColumn(definition: Definition, key: ColumnKey): { definition: Definition; delivered: string | null } {
  const at = indexOf(definition, key), column = definition.columns[at];
  if (!column || !isOwn(column)) return { definition, delivered: null };
  const columns = definition.columns.toSpliced(at, 1);
  if (definition.delivered_in !== key) return { definition: { ...definition, columns }, delivered: null };
  // Never «Nuevos»: with Placement next and nothing in between, it is Placement.
  const next = columns[at].key === "placement" && at > 1 ? columns[at - 1] : columns[at];
  return { definition: { ...definition, columns, delivered_in: next.key }, delivered: next.name };
}

/** Brings back a column that was taken away, with what has changed since: only its place and what it had. */
export function restoreColumn(definition: Definition, was: Definition, key: ColumnKey): Definition {
  const column = columnOf(was, key);
  if (!column || columnOf(definition, key)) return definition;
  const at = Math.max(1, Math.min(definition.columns.length - 1, indexOf(was, key)));
  return { ...definition, columns: definition.columns.toSpliced(at, 0, column), delivered_in: was.delivered_in === key ? key : definition.delivered_in };
}

export const renameColumn = (definition: Definition, key: ColumnKey, name: string) => change(definition, key, { name });

export function setPurpose(definition: Definition, key: ColumnKey, purpose: Purpose): Definition {
  const column = columnOf(definition, key);
  if (!column || !isOwn(column)) return definition;
  return change(definition, key, { purpose, ...(GIVEN.test(column.name) ? { name: freeName(definition, GIVEN_NAMES[purpose], key) } : {}) });
}

/** What hangs from a column. */
export type Piece = "approval" | "questions" | "psychometric" | "interview" | "notice" | "checklist" | "max_days" | "substates" | "needs" | "delivered";
/** What is dragged to the path: a new column between two, or something for one of them. */
export type Tool = "column" | "client_approval" | "client_interview" | "interview" | "checklist" | "psychometric" | "max_days" | "substates" | "delivered" | "advance" | "notice";
export const goesBetween = (tool: Tool): tool is "column" | "client_approval" | "client_interview" => tool === "column" || tool === "client_approval" || tool === "client_interview";
/** It goes to the line that leaves a column. */
export const goesOnLine = (tool: Tool) => goesBetween(tool) || tool === "advance";

export function fits(definition: Definition, tool: Tool, column: Column): boolean {
  switch (tool) {
    case "checklist": return !isEdge(column.key) && !column.checklist;
    case "psychometric": return column.key !== "placement" && !column.psychometric;
    case "max_days": return column.key !== "placement" && column.max_days === null;
    case "substates": return column.key !== "placement";
    case "delivered": return column.key !== "new" && definition.delivered_in !== column.key;
    case "notice": return column.key !== "new" && !column.notice;
    case "advance": return whensOf(definition, column).length > 0;
    case "interview": return column.key !== "placement" && hasInterview(column, definition) === null;
    default: return false;
  }
}

/** Puts something in a column. Steps have no switch: their panel opens and they are written there. */
export function give(definition: Definition, tool: Tool, key: ColumnKey): Definition {
  const column = columnOf(definition, key);
  if (!column || !fits(definition, tool, column)) return definition;
  if (tool === "delivered") return { ...definition, delivered_in: key };
  if (tool === "notice") return setNotice(definition, key);
  if (tool === "advance") return ruleOf(definition, column) ? definition : setRule(definition, key);
  if (tool === "max_days") return change(definition, key, { max_days: DEFAULT_MAX_DAYS });
  if (tool === "interview") return change(definition, key, { interview: USUAL_INTERVIEW });
  return tool === "checklist" || tool === "psychometric" ? change(definition, key, { [tool]: true }) : definition;
}
export const takeAway = (definition: Definition, piece: "checklist" | "psychometric" | "max_days", key: ColumnKey) =>
  change(definition, key, piece === "max_days" ? { max_days: null } : { [piece]: false });
export const setMaxDays = (definition: Definition, key: ColumnKey, days: number) => change(definition, key, { max_days: days });
export const setInterview = (definition: Definition, key: ColumnKey, next: Partial<ColumnInterview> = {}): Definition => {
  const column = columnOf(definition, key);
  if (!column) return definition;
  const current = hasInterview(column, definition) ?? USUAL_INTERVIEW;
  return change(definition, key, { interview: { ...current, ...next } });
};
/** Without it, a column that was only for that is one more of their own. */
export function dropInterview(definition: Definition, key: ColumnKey): Definition {
  const column = columnOf(definition, key);
  if (!column) return definition;
  const rest = { ...column };
  delete rest.interview;
  if (rest.purpose === "client_interview") rest.purpose = "other";
  return { ...definition, columns: definition.columns.with(indexOf(definition, key), rest) };
}

/** Above the path, what PeopleFlow does; below it, what the recruiter looks after. */
export function hanging(definition: Definition, column: Column): { above: Piece[]; below: Piece[] } {
  const only = (pieces: (Piece | false)[]) => pieces.filter((piece): piece is Piece => piece !== false);
  return {
    above: only([column.key === "new" && definition.questions.length > 0 && "questions", column.psychometric && "psychometric", asks(column) && "approval", hasInterview(column, definition) !== null && "interview", column.notice !== undefined && column.key !== "new" && "notice"]),
    below: only([column.checklist && "checklist", column.max_days !== null && "max_days", !!column.steps?.length && "substates", needsOf(definition, column).length > 0 && "needs", definition.delivered_in === column.key && "delivered"]),
  };
}

export const stepsOf = (column: Column): readonly string[] => column.steps ?? [];
export const stepCount = (definition: Definition) => definition.columns.reduce((sum, column) => sum + stepsOf(column).length, 0);
/** One that is written again in its place is the same one: the client's no goes on leaving people there. */
export function setSteps(definition: Definition, key: ColumnKey, steps: string[]): Definition {
  const column = columnOf(definition, key);
  if (!column) return definition;
  const next: Column = { ...column, steps }, kept = column.on_no?.step;
  if (!steps.length) delete next.steps;
  if (kept !== undefined && !steps.includes(kept)) {
    const now = steps.length === column.steps?.length ? steps[column.steps.indexOf(kept)] : undefined;
    if (now === undefined) delete next.on_no; else next.on_no = { step: now };
  }
  return { ...definition, columns: definition.columns.with(indexOf(definition, key), next) };
}

/** More room on the map before a column, in tens. None, without it: a template with the usual distances is the one it always was. */
export function setSpace(definition: Definition, key: ColumnKey, space: number): Definition {
  const column = columnOf(definition, key), room = Math.round(Math.min(MAX_SPACE, Math.max(0, space)) / 10) * 10;
  if (!column || key === "new" || (column.space ?? 0) === room) return definition;
  const next: Column = { ...column, space: room };
  if (!room) delete next.space;
  return { ...definition, columns: definition.columns.with(indexOf(definition, key), next) };
}

/** What a send and an interview start with matters in every vacancy, also when no column is about them. */
export const loose = (definition: Definition) => ({
  client: !definition.columns.some(column => column.purpose === "client_approval"),
  interview: !definition.columns.some(column => hasInterview(column, definition) !== null),
});

/** Two definitions that say the same, whatever the order of their keys. */
export function isSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>, keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => key in right && isSame(left[key], right[key]));
}
