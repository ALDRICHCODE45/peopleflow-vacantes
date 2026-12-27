"use server";
import { getActionAccessToken } from "@/lib/auth/action-session";
import type { Result } from "@/features/clients/model";
import { cancel, change, findPeople, getCalendar, getOfVacancy, nudge, record, schedule, takeBack } from "./client";
import type { Change, New, Outcome } from "./model";

async function signedIn<T>(call: (token: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const token = await getActionAccessToken();
    return token?.trim() ? await call(token) : { ok: false, code: "unauthenticated", reference: {} };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}

export async function loadCalendarAction(from: string, to: string) { return signedIn(token => getCalendar(token, from, to)); }
export async function loadOfVacancyAction(vacancy: string) { return signedIn(token => getOfVacancy(token, vacancy)); }
export async function findPeopleAction(search: string) { return signedIn(token => findPeople(token, search)); }
/** Safe to repeat with the same `id`: the API answers with the interview it already has. */
export async function scheduleAction(vacancy: string, body: New) { return signedIn(token => schedule(token, vacancy, body)); }
export async function changeAction(vacancy: string, interview: string, body: Change) { return signedIn(token => change(token, vacancy, interview, body)); }
export async function cancelAction(vacancy: string, interview: string, version: number, message: string | null) { return signedIn(token => cancel(token, vacancy, interview, version, message)); }
export async function recordAction(vacancy: string, interview: string, version: number, outcome: Outcome | null) { return signedIn(token => record(token, vacancy, interview, version, outcome)); }
export async function takeBackAction(vacancy: string, interview: string) { return signedIn(token => takeBack(token, vacancy, interview)); }
export async function nudgeAction(vacancy: string, interview: string, guest: string) { return signedIn(token => nudge(token, vacancy, interview, guest)); }
