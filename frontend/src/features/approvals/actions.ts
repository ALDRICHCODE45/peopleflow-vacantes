"use server";
import { getActionAccessToken } from "@/lib/auth/action-session";
import type { Result } from "@/features/clients/model";
import { answerApproval, askApproval, chooseAnswerer, getAnswerer, getApproval, sendApprovalMessage, sendParticipationMessage, undoApproval } from "./client";
import type { Answer, Answerer, Reading } from "./model";

async function signedIn<T>(call: (token: string) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const token = await getActionAccessToken();
    return token?.trim() ? await call(token) : { ok: false, code: "unauthenticated", reference: {} };
  } catch {
    return { ok: false, code: "uncertain", reference: {} };
  }
}

export async function loadAnswererAction(vacancy: string): Promise<Result<Answerer>> { return signedIn(token => getAnswerer(token, vacancy)); }
export async function chooseAnswererAction(vacancy: string, version: number, user: string | null): Promise<Result<Answerer>> { return signedIn(token => chooseAnswerer(token, vacancy, version, user)); }
export async function loadApprovalAction(id: string): Promise<Result<Reading>> { return signedIn(token => getApproval(token, id)); }
export async function askApprovalAction(vacancy: string, participation: string, note: string | null): Promise<Result<{ id: string }>> { return signedIn(token => askApproval(token, vacancy, participation, note)); }
export async function answerApprovalAction(id: string, answer: Answer): Promise<Result<null>> { return signedIn(token => answerApproval(token, id, answer)); }
export async function undoApprovalAction(id: string): Promise<Result<{ asked_id: string | null }>> { return signedIn(token => undoApproval(token, id)); }
export async function sendApprovalMessageAction(approvalId: string, messageId: string, body: string): Promise<Result<null>> { return signedIn(token => sendApprovalMessage(token, approvalId, messageId, body)); }
export async function sendParticipationMessageAction(vacancy: string, participation: string, messageId: string, body: string): Promise<Result<null>> { return signedIn(token => sendParticipationMessage(token, vacancy, participation, messageId, body)); }
