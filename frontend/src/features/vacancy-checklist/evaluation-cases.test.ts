import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { evaluateCriterion, type EvaluationParticipation } from "./evaluate";
import { criterionSchema, type Mark } from "./model";

type Case = { name: string; kind: string; params: unknown; profile: Partial<EvaluationParticipation["profile"]>; answers?: EvaluationParticipation["screening_answers"]; mark?: Mark["verdict"]; result: string };
const id = "10000000-0000-4000-8000-000000000001";
const nothing = { location: null, skills: [], years_of_experience: null, seniority: null, education: { highest_completed: null, in_progress: null }, languages: [] };
/** The API runs these same cases, to know when somebody meets everything: whoever changes one side breaks the other. */
const cases: Case[] = JSON.parse(readFileSync(join(process.cwd(), "../docs/contracts/checklist-evaluation-cases.json"), "utf8"));

it.each(cases.map(one => [one.name, one] as const))("%s", (_, { kind, params, profile, answers = [], mark, result }) => {
  const criterion = criterionSchema.parse({ id, label: "a", importance: "required", kind, params });
  const person = { id, profile: { ...nothing, ...profile }, screening_answers: answers } as EvaluationParticipation;
  expect(evaluateCriterion(criterion, person, mark && { verdict: mark } as Mark).result).toBe(result);
});
