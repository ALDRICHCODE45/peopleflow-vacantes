import "server-only";
import { areIds, invalid, noContent } from "@/features/clients/call";
import type { Result } from "@/features/clients/model";

const CONFLICTS = ["automation_already_solved", "automation_cannot_undo", "vacancy_not_published", "stage_needs_pending"];
export type Answer = "accept" | "dismiss" | "undo";

/** What somebody answers to a rule. The same request twice answers the same. */
export async function answerRun(token: string, vacancy: string, run: string, answer: Answer, /** Only in a yes: why they go on without what their column asks for. */ skipReason?: string): Promise<Result<null>> {
  return areIds([vacancy, run]) ? noContent(token, `job-drafts/${vacancy}/automation-runs/${run}/${answer}`, "POST", skipReason ? { skip_reason: skipReason } : undefined, CONFLICTS) : invalid;
}
/** They were seen to: it ends for everybody it told. */
export async function finishArrivals(token: string, vacancy: string, people: string[]): Promise<Result<null>> {
  return areIds([vacancy, ...people]) && people.length > 0 ? noContent(token, `job-drafts/${vacancy}/arrivals/done`, "POST", { participation_ids: people }) : invalid;
}
