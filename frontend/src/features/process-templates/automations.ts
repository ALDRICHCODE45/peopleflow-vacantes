import { NEEDS, type NeedKind } from "@/features/process-locks/model";
import { hasInterview, type Advance, type Approval, type Column, type ColumnKey, type Definition, type Notice, type When } from "./definition";

/** What a column does by itself (automations-v1): when somebody leaves it alone, and whom it tells when somebody arrives. */
export type Rule = { when: When | "client_approved" | "team_approved"; mode: Advance["mode"] };

type Words = { title: string; detail: string; /** Over the bolt, where there is little room. */ short: string; /** In the walk. */ told: string };
export const WHENS: Record<Rule["when"], Words> = {
  answers_wanted: { title: "Contesta lo que buscas", detail: "Sus respuestas son las que marcaste como deseadas", short: "Contesta lo que buscas", told: "Si contesta lo que buscas" },
  checklist_done: { title: "Palomeas todo lo obligatorio", detail: "En cuanto marcas lo último que faltaba de la checklist", short: "Checklist completa", told: "Al completar lo obligatorio" },
  test_finished: { title: "Termina la prueba", detail: "Al terminarla, sin importar el resultado: ese lo lees tú", short: "Termina la prueba", told: "Al terminar la prueba" },
  interview_done: { title: "La entrevista se hizo", detail: "Cuando contestas que sí se hizo", short: "Ya se entrevistó", told: "Cuando dices que se hizo" },
  client_approved: { title: "Tu cliente dice que sí", detail: "Diez minutos después, por si cambia de opinión", short: "Dice que sí", told: "" },
  team_approved: { title: "El encargado dice que sí", detail: "Diez segundos después, por si se equivocó", short: "Dice que sí", told: "Si dice que sí" },
};
export const MODES: Record<Advance["mode"], { title: string; detail: string }> = {
  auto: { title: "Pasa solo", detail: "Lo ves en su historial y lo puedes deshacer" },
  propose: { title: "Te lo propone", detail: "Aparece en tu bandeja y tú decides" },
};
export const RECIPIENTS: Record<Notice["to"], string> = { responsible: "Responsable de la vacante", team: "Todo su equipo" };
export const MAX_NOTICE = 120;

const at = (definition: Definition, key: ColumnKey) => definition.columns.findIndex(column => column.key === key);
export const nextOf = (definition: Definition, key: ColumnKey): Column | undefined => definition.columns[at(definition, key) + 1];
/** Nobody is hired by a rule: the last step is always somebody's. */
export const beforeHiring = (definition: Definition, key: ColumnKey) => nextOf(definition, key)?.key === "placement";

/** Whether somebody in charge is asked about each person of this column. */
export const asks = (column: Column): column is Column & { approval: Approval } => column.purpose === "internal_validation" && column.approval !== undefined;
const USUAL_APPROVAL: Approval = { mode: "auto", days: 2 };
/** What somebody chooses of it; the first time, with what is usual. */
export const setApproval = (definition: Definition, key: ColumnKey, next: Partial<Approval> = {}): Definition => change(definition, key, column => ({ ...column, approval: { ...USUAL_APPROVAL, ...column.approval, ...next } }));
/** Without it there is no no either. */
export const dropApproval = (definition: Definition, key: ColumnKey): Definition => drop(drop(definition, "approval", key), "on_no", key);

const WAITS: { when: When; has: (column: Column, definition: Definition) => boolean }[] = [
  { when: "answers_wanted", has: (column, { questions }) => column.key === "new" && questions.some(question => question.type === "single_choice_evaluated") },
  { when: "checklist_done", has: column => column.checklist },
  { when: "test_finished", has: column => column.psychometric },
  { when: "interview_done", has: (column, definition) => hasInterview(column, definition) !== null },
];

const HAS: Record<NeedKind, (column: Column, definition: Definition) => boolean> = {
  interview_done: (column, definition) => hasInterview(column, definition) !== null, checklist_answered: column => column.checklist, checklist_done: column => column.checklist,
  test_finished: column => column.psychometric, team_approved: column => asks(column), client_approved: column => column.purpose === "client_approval",
};
/** What may be asked of whoever leaves a column: only what it has. Hiring may ask for it too. */
export const lockable = (definition: Definition, column: Column): NeedKind[] => column.key === "placement" ? [] : NEEDS.filter(kind => HAS[kind](column, definition));
/** What it asks for while it applies. */
export const needsOf = (definition: Definition, column: Column): NeedKind[] => lockable(definition, column).filter(kind => column.needs?.includes(kind));
export function setNeed(definition: Definition, key: ColumnKey, kind: NeedKind, on: boolean): Definition {
  return change(definition, key, column => {
    const needs = NEEDS.filter(one => one === kind ? on : column.needs?.includes(one)), next = { ...column, needs };
    if (needs.length) return next;
    const { needs: none, ...rest } = next;
    void none;
    return rest;
  });
}

/** What a column may wait for, with what it has today. */
export function whensOf(definition: Definition, column: Column): Rule["when"][] {
  if (column.key === "placement" || beforeHiring(definition, column.key)) return [];
  if (column.purpose === "client_approval") return ["client_approved"];
  // What moves them is that answer: another rule would go before it.
  if (asks(column)) return ["team_approved"];
  return WAITS.filter(({ has }) => has(column, definition)).map(({ when }) => when);
}

/** The rule of a column while it applies. The client's yes is said once, for every send. */
export function ruleOf(definition: Definition, column: Column): Rule | null {
  if (column.purpose === "client_approval") return beforeHiring(definition, column.key) ? null : { when: "client_approved", mode: definition.client.auto_advance ? "auto" : "propose" };
  if (asks(column)) return beforeHiring(definition, column.key) ? null : { when: "team_approved", mode: column.approval.mode };
  return column.advance && whensOf(definition, column).includes(column.advance.when) ? column.advance : null;
}

/** It was written, and what it waits for is not there any more. It sleeps while the template is changed, and saving drops it. */
export const sleeps = (definition: Definition, column: Column) => column.advance !== undefined && column.purpose !== "client_approval" && (asks(column) || ruleOf(definition, column) === null);

const change = (definition: Definition, key: ColumnKey, next: (column: Column) => Column): Definition => ({ ...definition, columns: definition.columns.map(column => column.key === key ? next(column) : column) });

/** Another moment or another mode, or a new one: it proposes until somebody says that it goes alone. */
export function setRule(definition: Definition, key: ColumnKey, next: Partial<Rule> = {}): Definition {
  const column = definition.columns[at(definition, key)], [first] = column ? whensOf(definition, column) : [];
  if (!first) return definition;
  if (first === "team_approved") return next.mode ? setApproval(definition, key, { mode: next.mode }) : definition;
  if (first === "client_approved") return { ...definition, client: { ...definition.client, auto_advance: (next.mode ?? "propose") === "auto" } };
  const now = ruleOf(definition, column) ?? { when: first, mode: "propose" }, { when, mode } = { ...now, ...next };
  return when === "client_approved" || when === "team_approved" ? definition : change(definition, key, one => ({ ...one, advance: { when, mode } }));
}
const DEFAULT_NOTICE: Notice = { to: "responsible", text: "Revisa su perfil" };
export const setNotice = (definition: Definition, key: ColumnKey, next: Partial<Notice> = {}): Definition => change(definition, key, column => ({ ...column, notice: { ...DEFAULT_NOTICE, ...column.notice, ...next } }));

/** Where somebody may go back to when they say no: any column before that one, and only from where the client or whoever is in charge answers. */
export const backsOf = (definition: Definition, column: Column): Column[] => column.purpose === "client_approval" || asks(column) ? definition.columns.slice(0, at(definition, column.key)) : [];
/** Where they go back to while it applies: the column may have been taken away, or be after now. */
export const backOf = (definition: Definition, column: Column): Column | null => backsOf(definition, column).find(({ key }) => key === column.on_no?.to) ?? null;
/** The step where they stay when the client says no, while it is one of that column. */
export const noStepOf = (column: Column): string | null => column.purpose === "client_approval" && column.on_no?.step !== undefined && column.steps?.includes(column.on_no.step) ? column.on_no.step : null;
const USUAL_STEP = "Lo quiere más adelante";
/** Without any, it is given one: it can be written another way. */
export function setNoStep(definition: Definition, key: ColumnKey, step?: string): Definition {
  return change(definition, key, column => {
    const steps = column.steps?.length ? column.steps : [USUAL_STEP];
    return column.purpose === "client_approval" ? { ...column, steps, on_no: { step: step !== undefined && steps.includes(step) ? step : steps.at(-1)! } } : column;
  });
}
/** The usual place to look for somebody else again, or the one right before. */
const usualBack = (definition: Definition, column: Column) => { const backs = backsOf(definition, column); return backs.find(({ key }) => key === "screening") ?? backs.at(-1); };
export function setBack(definition: Definition, key: ColumnKey, to?: ColumnKey): Definition {
  const column = definition.columns[at(definition, key)], goal = column && (backsOf(definition, column).find(one => one.key === to) ?? usualBack(definition, column));
  return goal ? change(definition, key, one => ({ ...one, on_no: { to: goal.key } })) : definition;
}

/** The panel that says what follows their answers. */
export const answersIn = (definition: Definition, column: Column) => asks(column) ? "approval" as const : ruleOf(definition, column) ? "advance" as const : "client" as const;

/** Without the key at all: a template without rules is the one it always was. */
export const drop = (definition: Definition, what: "advance" | "notice" | "on_no" | "approval", key: ColumnKey): Definition => change(definition, key, column => { const rest = { ...column }; delete rest[what]; return rest; });

/** What is saved: only what applies. */
export function tidyRules(definition: Definition): Definition {
  return definition.columns.reduce((every, column) => {
    const all = (column.needs ?? []).reduce((one, kind) => needsOf(definition, column).includes(kind) ? one : setNeed(one, column.key, kind, false), every);
    // Hiring is always confirmed: before Placement a yes only proposes it.
    const out = column.approval && !asks(column) ? drop(all, "approval", column.key) : asks(column) && column.approval.mode === "auto" && beforeHiring(definition, column.key) ? setApproval(all, column.key, { mode: "propose" }) : all;
    const awake = column.on_no && !backOf(definition, column) && noStepOf(column) === null ? drop(out, "on_no", column.key) : out;
    const rested = sleeps(definition, column) || column.purpose === "client_approval" && column.advance ? drop(awake, "advance", column.key) : awake;
    return column.notice ? column.key === "new" ? drop(rested, "notice", column.key) : setNotice(rested, column.key, { text: column.notice.text.trim() }) : rested;
  }, definition);
}
