import { normalizeStageName, STAGE_KIND_LABELS, stageNameError, stageNameKey } from "@/features/jobs/drafts/pipeline/editor-model";
import { rightAnswers, screeningQuestionsV2Schema, withRightAnswers, type ScreeningQuestionV2 } from "@/features/jobs/drafts/screening-v2/model";
import { criteriaSchema, criterionSchema, type Criterion } from "@/features/vacancy-checklist/model";
import { tidyRules } from "./automations";
import { OWN_KEYS, type Column, type ColumnKey, type Definition } from "./definition";

export const MAX_NAME = 40;

/** What has to be finished before saving. `column` is null for the name of the template; `piece` says in which panel it is, and `id` in which row. */
export type Problem = { column: ColumnKey | null; piece?: "questions" | "checklist" | "substates" | "notice"; id?: string; text: string };

const nameKey = (name: string) => stageNameKey(normalizeStageName(name));
const sameId = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * What somebody writes stays in the template even half written, so that nothing is lost by opening something else.
 * What was left empty is dropped here, before saving.
 */
export function tidy(definition: Definition): Definition {
  const questions = definition.questions.flatMap((question): ScreeningQuestionV2[] => {
    const prompt = question.prompt.trim();
    if (question.type === "open") return prompt ? [{ ...question, prompt }] : [];
    const options = question.options.flatMap(option => option.label.trim() ? [{ ...option, label: option.label.trim() }] : []);
    if (!prompt && options.length === 0) return [];
    return [withRightAnswers({ id: question.id, prompt, options }, rightAnswers(question))];
  });
  const text = (message: string | null) => message?.trim() || null;
  return {
    ...definition, questions,
    columns: tidyRules(definition).columns.map(tidySteps).map(column => ({ ...column, name: normalizeStageName(column.name) })),
    checklist: definition.checklist.flatMap(criterion => criterion.kind === "manual" && !criterion.label.trim() ? [] : [{ ...criterion, label: criterion.label.trim() }]),
    client: { ...definition.client, message: text(definition.client.message) }, interview: { ...definition.interview, message: text(definition.interview.message) },
  };
}

/** Steps as the API writes them, without those left empty. */
function tidySteps(column: Column): Column {
  const { steps, on_no, ...rest } = column, written = (steps ?? []).map(normalizeStageName).filter(Boolean), step = on_no?.step === undefined ? undefined : normalizeStageName(on_no.step);
  return { ...rest, ...(written.length ? { steps: written } : {}), ...(step === undefined ? on_no ? { on_no } : {} : written.includes(step) ? { on_no: { step } } : {}) };
}

export function problemsOf(name: string, written: Definition): Problem[] {
  const definition = tidy(written), out: Problem[] = [];
  if (!name.trim()) out.push({ column: null, text: "Ponle nombre a la plantilla." });
  const names = new Map<string, string>(), exit = nameKey(STAGE_KIND_LABELS.discarded);
  for (const column of definition.columns) {
    const wrong = stageNameError(column.name, { maxCustomStages: OWN_KEYS.length, nameMaxLength: MAX_NAME }), key = nameKey(column.name);
    const say = (text: string) => out.push({ column: column.key, text });
    if (wrong === "required") say("Ponle nombre a la columna.");
    else if (wrong === "too_long") say(`Usa ${MAX_NAME} letras como máximo.`);
    else if (wrong) say("Ese nombre tiene un carácter que no se puede usar.");
    else if (key === exit) say("«Descartados» ya lo usa tu tablero para quienes salen del proceso.");
    else if (names.has(key)) say(`Ya hay una columna que se llama «${names.get(key)}».`);
    else names.set(key, column.name);
    if (column.notice && !column.notice.text) out.push({ column: column.key, piece: "notice", text: "Escribe qué le toca hacer." });
  }
  return [...out, ...questionProblems(definition), ...checklistProblems(definition), ...stepProblems(definition)];
}

function questionProblems({ questions }: Definition): Problem[] {
  return questions.flatMap((question): Problem[] => {
    const say = (text: string): Problem[] => [{ column: "new", piece: "questions", id: question.id, text }];
    if (!question.prompt) return say("Escribe la pregunta.");
    if (question.type !== "open") {
      if (question.options.length < 2) return say("Escribe al menos dos respuestas.");
      if (new Set(question.options.map(option => option.label)).size < question.options.length) return say("Dos respuestas dicen lo mismo.");
    }
    return screeningQuestionsV2Schema.safeParse([question]).success ? [] : say("Revisa esta pregunta: hay algo demasiado largo o que no se puede usar.");
  });
}

const HALF: Partial<Record<Criterion["kind"], string>> = { language: "Elige el idioma.", skill: "Escribe la habilidad.", location: "Elige el país.", seniority: "Elige al menos un nivel.", min_years_experience: "Escribe cuántos años.", screening_answer: "Elige la pregunta y las respuestas que aceptas." };

function checklistProblems({ checklist, questions, columns }: Definition): Problem[] {
  const column = columns.find(one => one.checklist)?.key ?? "screening";
  const repeated = new Set((criteriaSchema.safeParse(checklist).error?.issues ?? []).flatMap(issue => issue.message === "duplicate" ? [issue.path[0]] : []));
  return checklist.flatMap((criterion, index): Problem[] => {
    const say = (text: string): Problem[] => [{ column, piece: "checklist", id: criterion.id, text }];
    if (!criterionSchema.safeParse(criterion).success) return say(!criterion.label ? "Escribe qué revisas." : HALF[criterion.kind] ?? "Revisa este requisito: le falta algo o es demasiado largo.");
    if (repeated.has(index)) return say("Ya está en la lista.");
    if (criterion.kind !== "screening_answer") return [];
    const question = questions.find(one => sameId(one.id, criterion.params.question_id));
    const options = question && question.type !== "open" ? question.options : [];
    return criterion.params.accepted_option_ids.every(id => options.some(option => sameId(option.id, id))) ? [] : say("La pregunta que usaba cambió. Elige otra o quítalo.");
  });
}

function stepProblems({ columns }: Definition): Problem[] {
  return columns.flatMap(({ key: column, steps = [] }) => {
    const seen = new Set<string>();
    return steps.flatMap((step): Problem[] => {
      const name = nameKey(step), wrong = stageNameError(step, { maxCustomStages: OWN_KEYS.length, nameMaxLength: MAX_NAME });
      const text = wrong ? "Ese nombre no se puede usar." : seen.has(name) ? `«${step}» está dos veces.` : null;
      seen.add(name);
      return text ? [{ column, piece: "substates", id: step, text }] : [];
    });
  });
}
