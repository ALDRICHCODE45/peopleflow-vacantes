import "server-only";
import { areIds, call, invalid, noContent } from "@/features/clients/call";
import type { Result } from "@/features/clients/model";
import { calendarSchema, changeSchema, interviewSchema, MAX_CANCEL, MAX_SEARCH, newSchema, ofVacancySchema, OUTCOMES, peopleSchema, type Calendar, type Change, type Interview, type New, type Outcome, type Person } from "./model";

const desk = (vacancy: string) => `job-drafts/${vacancy}/interviews`;
/** Scheduling writes to several people: nobody retries by hand before the API has had time to answer. */
const TIMEOUT_MS = 30_000;

export async function getCalendar(token: string, from: string, to: string): Promise<Result<Calendar>> {
  if (Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) return invalid;
  return call(token, `interviews?${new URLSearchParams({ from, to })}`, [], calendarSchema, undefined, { list: "items" });
}
/** The ones of a vacancy that are to come, or that nobody has said how they went. */
export async function getOfVacancy(token: string, vacancy: string): Promise<Result<{ items: Interview[] }>> {
  return call(token, desk(vacancy), [vacancy], ofVacancySchema, undefined, { list: "items" });
}
export async function findPeople(token: string, search: string): Promise<Result<{ items: Person[] }>> {
  return call(token, `interviews/candidates?${new URLSearchParams({ q: search.trim().slice(0, MAX_SEARCH) })}`, [], peopleSchema, undefined, { list: "items" });
}
export async function schedule(token: string, vacancy: string, body: New): Promise<Result<Interview>> {
  const parsed = newSchema.safeParse(body);
  return parsed.success ? call(token, desk(vacancy), [vacancy], interviewSchema, { body: parsed.data, status: 201, timeoutMs: TIMEOUT_MS }) : invalid;
}
export async function change(token: string, vacancy: string, interview: string, body: Change): Promise<Result<Interview>> {
  const parsed = changeSchema.safeParse(body);
  return parsed.success ? call(token, `${desk(vacancy)}/${interview}`, [vacancy, interview], interviewSchema, { method: "PATCH", body: parsed.data, status: 200, timeoutMs: TIMEOUT_MS }) : invalid;
}
export async function cancel(token: string, vacancy: string, interview: string, version: number, message: string | null): Promise<Result<Interview>> {
  if (message !== null && message.length > MAX_CANCEL) return invalid;
  return call(token, `${desk(vacancy)}/${interview}/cancel`, [vacancy, interview], interviewSchema, { body: { version, message }, status: 200, timeoutMs: TIMEOUT_MS });
}
export async function record(token: string, vacancy: string, interview: string, version: number, outcome: Outcome | null): Promise<Result<Interview>> {
  if (outcome !== null && !OUTCOMES.includes(outcome)) return invalid;
  return call(token, `${desk(vacancy)}/${interview}/outcome`, [vacancy, interview], interviewSchema, { method: "PUT", body: { version, outcome }, status: 200 });
}
export async function takeBack(token: string, vacancy: string, interview: string): Promise<Result<null>> {
  return areIds([vacancy, interview]) ? noContent(token, `${desk(vacancy)}/${interview}`, "DELETE", undefined, ["interview_already_told", "interview_closed"]) : invalid;
}
export async function nudge(token: string, vacancy: string, interview: string, guest: string): Promise<Result<null>> {
  return areIds([vacancy, interview, guest]) ? noContent(token, `${desk(vacancy)}/${interview}/nudge`, "POST", { guest_id: guest }, ["already_reminded", "interview_closed", "guest_without_email"]) : invalid;
}
