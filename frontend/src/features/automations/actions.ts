"use server";
import { getActionAccessToken } from "@/lib/auth/action-session";
import type { Result } from "@/features/clients/model";
import { answerRun, finishArrivals } from "./client";

async function signedIn<T>(call: (token: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const token = await getActionAccessToken();
    return token?.trim() ? await call(token) : { ok: false, code: "unauthenticated", reference: {} };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}

export async function acceptRunAction(vacancy: string, run: string, skipReason?: string): Promise<Result<null>> { return signedIn(token => answerRun(token, vacancy, run, "accept", skipReason)); }
export async function dismissRunAction(vacancy: string, run: string): Promise<Result<null>> { return signedIn(token => answerRun(token, vacancy, run, "dismiss")); }
export async function undoRunAction(vacancy: string, run: string): Promise<Result<null>> { return signedIn(token => answerRun(token, vacancy, run, "undo")); }
export async function finishArrivalsAction(vacancy: string, people: string[]): Promise<Result<null>> { return signedIn(token => finishArrivals(token, vacancy, people)); }
